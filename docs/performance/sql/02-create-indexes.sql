-- 02 — New indexes, built ONLINE with CREATE INDEX CONCURRENTLY (no table lock for reads or writes).
--
-- RULES
--  * Run on staging (a Neon branch of production) first, then production in a quiet hour (e.g. 02:00–05:00 IST).
--  * Take a Neon restore point / note the timestamp first (README §6, step 0).
--  * Run ONE statement at a time, NOT inside BEGIN/COMMIT. CONCURRENTLY cannot run in a transaction block, so do
--    not paste the whole file into a tool that wraps it in one transaction. psql (autocommit) or the Neon SQL Editor
--    one statement at a time is fine. `prisma migrate` is NOT used for these (see README §6, step 5).
--  * Use the DIRECT (non-pooler) connection string: index builds can take minutes, longer than pooler timeouts.
--
-- WHAT CAN STILL BLOCK
--  * CONCURRENTLY waits for transactions that are already running on the table to finish (twice). It never
--    blocks normal reads/writes, but it can wait behind a long transaction. lock_timeout stops it from waiting forever.
--  * It does about 2 table scans, so expect extra CPU/IO for the duration. Times measured locally (Dec 2026):
--    0.2–3.5 s per index on 0.5–0.9 M rows. Production may be slower; watch CPU in the Neon console.
--  * If a build fails or is cancelled, it leaves an INVALID index that costs writes but is never used.
--    Check with query (V) at the bottom and drop it with DROP INDEX CONCURRENTLY, then retry.
--
-- NAMES follow Prisma's default convention (<table>_<columns>_idx) so the indexes can later be declared in
-- schema.prisma without being created twice (README §6, step 5).

SET lock_timeout = '5s';          -- give up instead of queueing behind a long transaction; just retry later
SET statement_timeout = 0;        -- index builds may legitimately take minutes

-- ════════════════════════════════════ TIER 1 — measured large wins ═════════════════════════════════════

-- (1) Payments in a date range for one location.
-- Speeds up: Reports page summary (reports.service.ts: payment.findMany where locationId +
--   receivedAt range) + staff-performance report. Today there is NO index on payments by location or date, so every
--   one of these reads the whole payments table of ALL hotels.
-- Column order: locationId first (equality — narrows to one hotel), receivedAt second (range). A range column must
--   be last: columns after a range cannot narrow the scan. businessId is not needed (a location belongs to one business).
-- Measured: 313.7 ms -> 0.8 ms (0.9 M payments, 76 hotels).
CREATE INDEX CONCURRENTLY IF NOT EXISTS "payments_locationId_receivedAt_idx"
  ON payments ("locationId", "receivedAt");

-- (2) Booked rooms overlapping a period, for one location.
-- Speeds up: reports occupancy/room-nights (reservation_rooms where locationId, status, startDate < end, endDate > start).
--   The existing (roomId, startDate, endDate) index only helps when the room is known.
-- Column order: locationId (equality), endDate (range: "ends after the period starts" — for recent periods this
--   selects only recent and future rows), startDate third so the second half of the overlap test is checked inside
--   the index instead of fetching each row.
-- Measured: 383.0 ms -> 0.5 ms (0.49 M reservation rooms).
CREATE INDEX CONCURRENTLY IF NOT EXISTS "reservation_rooms_locationId_endDate_startDate_idx"
  ON reservation_rooms ("locationId", "endDate", "startDate");

-- (3) Guest list, newest first (the default sort of the Guests page).
-- Speeds up: guests.service.ts list() — ORDER BY createdAt DESC LIMIT 20. Today Postgres reads every guest of the
--   business and sorts them; with this index it reads only the first 20 entries.
-- Column order: businessId (equality) then createdAt DESC (matches the ORDER BY, so no sort is needed).
-- Measured: 262.4 ms -> 0.06 ms (150 k guests in one business).
CREATE INDEX CONCURRENTLY IF NOT EXISTS "guests_businessId_createdAt_idx"
  ON guests ("businessId", "createdAt" DESC);

-- (4) Guest search "contains" (ILIKE '%text%') on name, email, phone, ID number.
-- Speeds up: guests.service.ts list(search), and the guest search inside reservations/check-in/check-out.
--   A normal btree index can never serve '%text%'; a trigram GIN index can (for search text of 3+ characters).
-- pg_trgm is a standard extension supported by Neon. CREATE EXTENSION takes a brief catalog lock only.
-- Measured: 352.5 ms -> 2.0 ms (rare term), 822.9 ms -> 0.5 ms (common term).
-- Cost: GIN indexes slow inserts/updates of guests slightly (guests are written far less than read) and use
--   ~5–11 MB per 265 k rows each.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX CONCURRENTLY IF NOT EXISTS "guests_fullName_trgm_idx"         ON guests USING gin ("fullName" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "guests_email_trgm_idx"            ON guests USING gin (email gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "guests_phone_trgm_idx"            ON guests USING gin (phone gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "guests_idDocumentNumber_trgm_idx" ON guests USING gin ("idDocumentNumber" gin_trgm_ops);

-- ════════════════════════════ TIER 2 — small today, grow with each hotel's history ═════════════════════════

-- (5) Reservations list, newest first, excluding deleted ones.
-- Speeds up: reservations.service.ts list() default sort. Partial index (WHERE deletedAt IS NULL) because every
--   query filters deleted rows out; deleted rows are never stored in it.
-- Measured: 1.2 ms -> 0.04 ms (6.4 k reservations per hotel); grows linearly with history.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "reservations_locationId_createdAt_live_idx"
  ON reservations ("locationId", "createdAt" DESC) WHERE "deletedAt" IS NULL;

-- (6) Stays checked out in a period (Reports page daily figures).
-- Partial: only checked-out stays have checkedOutAt.
-- Measured: 0.72 ms -> 0.09 ms; grows linearly with history.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "stays_locationId_checkedOutAt_idx"
  ON stays ("locationId", "checkedOutAt") WHERE "checkedOutAt" IS NOT NULL;

-- (7) Stays checked in during a period (staff-performance report). Same pattern as (6); not measured separately.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "stays_locationId_checkedInAt_idx"
  ON stays ("locationId", "checkedInAt");

-- (8) Outstanding finalized bills (reports "outstanding" figure).
-- Partial index that contains only bills still owing money — tiny (816 kB on 410 k bills) and stays tiny.
-- INCLUDE (balanceDue) lets the SUM run from the index alone.
-- Measured: 1.19 ms -> 0.20 ms.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "bills_locationId_outstanding_idx"
  ON bills ("locationId") INCLUDE ("balanceDue") WHERE status = 'FINALIZED' AND "balanceDue" > 0;

-- Refresh planner statistics for the tables touched (cheap, takes no blocking lock).
ANALYZE payments; ANALYZE reservation_rooms; ANALYZE guests; ANALYZE reservations; ANALYZE stays; ANALYZE bills;

-- ════════════════════════════════════════════ VERIFY ═════════════════════════════════════════════════════
-- (V) Any INVALID index left by a failed/cancelled build? Must return 0 rows.
SELECT c.relname AS invalid_index FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE NOT i.indisvalid;

-- Sizes of the new indexes.
SELECT indexrelname, pg_size_pretty(pg_relation_size(indexrelid)) AS size, idx_scan
FROM pg_stat_user_indexes
WHERE indexrelname IN ('payments_locationId_receivedAt_idx','reservation_rooms_locationId_endDate_startDate_idx',
  'guests_businessId_createdAt_idx','guests_fullName_trgm_idx','guests_email_trgm_idx','guests_phone_trgm_idx',
  'guests_idDocumentNumber_trgm_idx','reservations_locationId_createdAt_live_idx','stays_locationId_checkedOutAt_idx',
  'stays_locationId_checkedInAt_idx','bills_locationId_outstanding_idx');

-- Plan check (replace the UUID with a real location id). Expect "Index Scan using payments_locationId_receivedAt_idx".
-- EXPLAIN (ANALYZE, BUFFERS) SELECT amount, "receivedAt" FROM payments
--   WHERE "locationId" = '00000000-0000-0000-0000-000000000000' AND "receivedAt" >= now() - interval '30 days';

-- ═══════════════════════════════════ NOT RECOMMENDED (measured, too little gain) ═════════════════════════
-- bills ("locationId","finalizedAt") INCLUDE ("grandTotal") WHERE status='FINALIZED': 0.97 ms -> 0.45 ms but 20 MB.
-- Revisit only if pg_stat_statements shows the "bills finalized in period" query near the top.
