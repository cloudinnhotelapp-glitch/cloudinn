-- 05 — Routine maintenance. Nothing here deletes data. Lock notes on every statement.
-- Autovacuum is ON in Neon and handles normal tables; these are for the tables it falls behind on.

-- ── Weekly (or after any bulk import): refresh planner statistics ──────────────────────────────────
-- Lock: SHARE UPDATE EXCLUSIVE — does NOT block reads or writes. Cheap (samples rows).
ANALYZE;

-- ── Per-table autovacuum tuning for large, fast-growing tables ─────────────────────────────────────
-- Default: vacuum after 20% of rows change, analyze after 10%. On a 10 M-row table that is 2 M dead rows before
-- cleanup. These make it run after ~1–2% instead. Lock: SHARE UPDATE EXCLUSIVE (no read/write blocking).
-- Rollback: ALTER TABLE <t> RESET (autovacuum_vacuum_scale_factor, autovacuum_analyze_scale_factor);
ALTER TABLE audit_logs        SET (autovacuum_vacuum_scale_factor = 0.02, autovacuum_analyze_scale_factor = 0.01);
ALTER TABLE payments          SET (autovacuum_vacuum_scale_factor = 0.02, autovacuum_analyze_scale_factor = 0.01);
ALTER TABLE reservation_rooms SET (autovacuum_vacuum_scale_factor = 0.02, autovacuum_analyze_scale_factor = 0.01);
ALTER TABLE reservations      SET (autovacuum_vacuum_scale_factor = 0.02, autovacuum_analyze_scale_factor = 0.01);
ALTER TABLE business_user_sessions SET (autovacuum_vacuum_scale_factor = 0.02);  -- lastSeenAt updates create dead rows

-- ── Manual VACUUM when a table shows high dead_pct (01-baseline §5/§13) ─────────────────────────────
-- Plain VACUUM: no read/write blocking. NEVER use VACUUM FULL in production: it takes an ACCESS EXCLUSIVE lock
-- (blocks everything) and rewrites the table. If a table must shrink, use pg_repack (online) on staging first.
-- VACUUM (ANALYZE, VERBOSE) business_user_sessions;

-- ── Index rebuild when an index is bloated (01-baseline §8) ─────────────────────────────────────────
-- REINDEX CONCURRENTLY builds a fresh copy then swaps it in; no read/write blocking (PG 12+). Needs free disk
-- equal to the index size. Run outside a transaction, one index at a time, in a quiet hour.
-- REINDEX INDEX CONCURRENTLY "audit_logs_businessId_createdAt_idx";
-- If it fails it leaves an index named *_ccnew (INVALID): DROP INDEX CONCURRENTLY "<name>_ccnew"; then retry.

-- ── Expired-row cleanup candidates (owner decision needed — this DELETES rows, so it is only listed) ───
-- These tables only grow and are never read after a short time. Purging them in small batches keeps them small:
--   business_user_sessions / super_admin_sessions / reseller_sessions where expired or revoked > 30 days ago
--   google_oauth_states where expiresAt < now() - interval '1 day'
--   channel_events, channel_sync_logs, google_business_sync_logs older than 90 days
--   inventory_changes where processedAt < now() - interval '30 days'
-- Pattern (batch of 5 000 so locks stay short; repeat until 0 rows):
--   DELETE FROM google_oauth_states WHERE id IN (
--     SELECT id FROM google_oauth_states WHERE "expiresAt" < now() - interval '1 day' LIMIT 5000);
-- audit_logs is append-only by design and must NOT be purged without an explicit retention decision (README §3.4).
