-- 04 — Database settings that CAN be changed on Neon (per role / per database).
-- Neon sets shared_buffers, max_connections, checkpoints and WAL itself, based on compute size. You cannot set them;
-- you change them by changing the compute size (Neon console → Branch → Compute → Edit). See README §5.
--
-- Settings below apply to NEW sessions only (existing pooled connections keep the old value until they reconnect;
-- restart the Railway API service to pick them up immediately).
-- Replace <app_role> with the role in the API's DATABASE_URL (Neon console → Roles). Never paste the URL itself.
-- Rollback for every line: ALTER ROLE <app_role> RESET <setting>;

-- Kill runaway queries instead of letting one slow export starve the pool.
-- 60 s first; the slowest legitimate request today is the Excel export (detailed reports). Lower to 30 s once
-- pg_stat_statements shows max_exec_time well under that.
-- Risk: a legitimate long query fails with "canceling statement due to statement timeout". Watch the API error log
-- for a week after enabling.
ALTER ROLE <app_role> SET statement_timeout = '60s';

-- Close sessions that opened a transaction and then went silent (a crashed request holding row locks).
-- Prisma interactive transactions time out at 5 s by default, so 60 s never cuts off healthy work.
ALTER ROLE <app_role> SET idle_in_transaction_session_timeout = '60s';

-- Fail fast instead of queuing forever behind a lock. Applies to row locks AND pg_advisory_xact_lock (used to
-- serialise bookings per room). 10 s is far above a normal booking transaction.
ALTER ROLE <app_role> SET lock_timeout = '10s';

-- Log autovacuum / slow statements where Neon exposes logs (log export integration). Harmless if not exported.
-- ALTER ROLE <app_role> SET log_min_duration_statement = '500ms';   -- may be refused on Neon; then skip

-- OPTIONAL — test on a staging branch first, compare EXPLAIN plans before adopting:
-- Planner cost of random reads. Neon serves hot pages from its local file cache, so random reads are cheap.
-- ALTER DATABASE <db_name> SET random_page_cost = 1.1;
--
-- Sort/hash memory per operation. Raise ONLY if 01-baseline-diagnostics.sql §12 shows temp_files growing.
-- Each connection can use several multiples of this at once: pool size × work_mem × 2–3 must fit in RAM.
-- ALTER ROLE <app_role> SET work_mem = '16MB';

-- Check what is set:
SELECT r.rolname, unnest(s.setconfig) AS setting
FROM pg_db_role_setting s LEFT JOIN pg_roles r ON r.oid = s.setrole;
