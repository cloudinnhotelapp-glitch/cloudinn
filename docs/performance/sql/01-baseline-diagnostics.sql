-- 01 — Baseline and diagnosis. READ-ONLY: every statement here only reads statistics.
-- Run on production (Neon) with a read-only role or the owner role, from the Neon SQL Editor or psql.
-- Save each result (CSV or screenshot) with the date so you can compare after every change.
--
-- One-time setup (not read-only, but harmless and reversible: DROP EXTENSION pg_stat_statements):
--   CREATE EXTENSION IF NOT EXISTS pg_stat_statements;
-- Neon keeps pg_stat_statements in memory: it is reset when the compute restarts or scales to zero.
-- Collect after at least 24 h of normal traffic (ideally 7 days, including a busy weekend).

-- ── 1. Top queries by TOTAL time (what costs the database the most overall) ─────────────────────
SELECT round(total_exec_time::numeric)                    AS total_ms,
       calls,
       round(mean_exec_time::numeric, 2)                  AS mean_ms,
       round((stddev_exec_time)::numeric, 2)              AS stddev_ms,
       rows,
       round(100.0 * shared_blks_hit / nullif(shared_blks_hit + shared_blks_read, 0), 1) AS cache_hit_pct,
       left(regexp_replace(query, '\s+', ' ', 'g'), 300)  AS query
FROM pg_stat_statements
WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
ORDER BY total_exec_time DESC
LIMIT 25;

-- ── 2. Slowest queries per call (what users wait for) ──────────────────────────────────────────
SELECT round(mean_exec_time::numeric, 2) AS mean_ms, round(max_exec_time::numeric) AS max_ms, calls,
       left(regexp_replace(query, '\s+', ' ', 'g'), 300) AS query
FROM pg_stat_statements
WHERE calls >= 20
ORDER BY mean_exec_time DESC
LIMIT 25;

-- ── 3. Queries that read the most from disk (cache misses) ──────────────────────────────────────
SELECT shared_blks_read, shared_blks_hit, calls, left(regexp_replace(query, '\s+', ' ', 'g'), 300) AS query
FROM pg_stat_statements
ORDER BY shared_blks_read DESC
LIMIT 15;

-- ── 4. Tables scanned sequentially a lot (missing index candidates) ─────────────────────────────
-- Large n_live_tup + high seq_tup_read = Postgres reads whole tables. Compare with docs/performance/README.md §2.
SELECT relname, n_live_tup, seq_scan, seq_tup_read, idx_scan,
       round(seq_tup_read::numeric / nullif(seq_scan, 0)) AS avg_rows_per_seq_scan,
       pg_size_pretty(pg_total_relation_size(relid)) AS total_size
FROM pg_stat_user_tables
ORDER BY seq_tup_read DESC
LIMIT 20;

-- ── 5. Largest tables and their index share ─────────────────────────────────────────────────────
SELECT relname,
       pg_size_pretty(pg_relation_size(relid))                          AS table_size,
       pg_size_pretty(pg_indexes_size(relid))                           AS indexes_size,
       pg_size_pretty(pg_total_relation_size(relid))                    AS total_size,
       n_live_tup, n_dead_tup,
       round(100.0 * n_dead_tup / nullif(n_live_tup + n_dead_tup, 0), 1) AS dead_pct,
       last_autovacuum, last_autoanalyze
FROM pg_stat_user_tables
ORDER BY pg_total_relation_size(relid) DESC
LIMIT 25;

-- ── 6. Unused indexes (candidates to DROP — only after 30+ days of stats, never unique/PK/exclusion) ─
SELECT s.relname AS table_name, s.indexrelname AS index_name, s.idx_scan,
       pg_size_pretty(pg_relation_size(s.indexrelid)) AS index_size
FROM pg_stat_user_indexes s
JOIN pg_index i ON i.indexrelid = s.indexrelid
WHERE s.idx_scan = 0
  AND NOT i.indisunique AND NOT i.indisprimary
  AND NOT EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conindid = s.indexrelid)
ORDER BY pg_relation_size(s.indexrelid) DESC;
-- How long have these stats been collecting? (unused-index decisions need a long window)
SELECT stats_reset FROM pg_stat_database WHERE datname = current_database();

-- ── 7. Duplicate / prefix-redundant indexes ─────────────────────────────────────────────────────
-- (Run locally on 2026-12-19 against the same schema: none found among non-unique indexes.)
WITH i AS (
  SELECT x.indrelid::regclass AS t, x.indexrelid::regclass AS n, x.indkey::text AS k, x.indisunique AS u,
         am.amname AS m, x.indpred IS NOT NULL AS partial
  FROM pg_index x JOIN pg_class c ON c.oid = x.indexrelid JOIN pg_am am ON am.oid = c.relam
  JOIN pg_namespace ns ON ns.oid = c.relnamespace WHERE ns.nspname = 'public')
SELECT a.t AS table_name, a.n AS redundant_index, b.n AS covered_by
FROM i a JOIN i b ON a.t = b.t AND a.n <> b.n AND a.m = b.m AND NOT a.partial AND NOT b.partial
WHERE NOT a.u AND (b.k = a.k OR b.k LIKE a.k || ' %');

-- ── 8. Index bloat estimate (btree) — rebuild candidates ────────────────────────────────────────
-- Simple heuristic: index much larger than its table, or growing while rows do not. For an exact
-- figure use `CREATE EXTENSION pgstattuple; SELECT * FROM pgstatindex('index_name');` (reads the whole index).
SELECT s.relname, s.indexrelname, pg_size_pretty(pg_relation_size(s.indexrelid)) AS index_size,
       pg_size_pretty(pg_relation_size(s.relid)) AS table_size, s.idx_scan
FROM pg_stat_user_indexes s
ORDER BY pg_relation_size(s.indexrelid) DESC
LIMIT 20;

-- ── 9. Connections: how many, in which state, from where ────────────────────────────────────────
SELECT state, usename, application_name, count(*) AS connections,
       max(now() - state_change) AS longest_in_state
FROM pg_stat_activity
WHERE datname = current_database()
GROUP BY 1, 2, 3
ORDER BY connections DESC;
SELECT current_setting('max_connections') AS max_connections;

-- ── 10. Long-running queries and transactions right now (> 5 s) ─────────────────────────────────
SELECT pid, now() - xact_start AS xact_age, now() - query_start AS query_age, state, wait_event_type, wait_event,
       left(regexp_replace(query, '\s+', ' ', 'g'), 200) AS query
FROM pg_stat_activity
WHERE datname = current_database() AND state <> 'idle' AND now() - coalesce(xact_start, query_start) > interval '5 seconds'
ORDER BY xact_age DESC NULLS LAST;

-- ── 11. Lock waits right now ────────────────────────────────────────────────────────────────────
SELECT blocked.pid AS blocked_pid, left(blocked.query, 120) AS blocked_query,
       blocking.pid AS blocking_pid, left(blocking.query, 120) AS blocking_query,
       now() - blocked.query_start AS waiting_for
FROM pg_stat_activity blocked
JOIN pg_stat_activity blocking ON blocking.pid = ANY (pg_blocking_pids(blocked.pid));

-- ── 12. Database-wide health: cache hit ratio, rollbacks, deadlocks, temp files ─────────────────
SELECT numbackends, xact_commit, xact_rollback,
       round(100.0 * blks_hit / nullif(blks_hit + blks_read, 0), 2) AS cache_hit_pct,
       deadlocks, temp_files, pg_size_pretty(temp_bytes) AS temp_bytes, stats_reset
FROM pg_stat_database WHERE datname = current_database();

-- ── 13. Tables autovacuum is falling behind on ──────────────────────────────────────────────────
SELECT relname, n_dead_tup, n_live_tup, last_autovacuum, autovacuum_count, last_autoanalyze
FROM pg_stat_user_tables
WHERE n_dead_tup > 10000
ORDER BY n_dead_tup DESC
LIMIT 20;

-- ── 14. Settings the app depends on (Neon sets most of these by compute size) ───────────────────
SELECT name, setting, unit, source FROM pg_settings
WHERE name IN ('max_connections','shared_buffers','work_mem','maintenance_work_mem','effective_cache_size',
               'random_page_cost','statement_timeout','idle_in_transaction_session_timeout','lock_timeout',
               'default_statistics_target','autovacuum','log_min_duration_statement','server_version')
ORDER BY name;
