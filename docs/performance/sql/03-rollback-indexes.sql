-- 03 — Rollback for 02-create-indexes.sql. Online: DROP INDEX CONCURRENTLY never blocks reads or writes.
-- Dropping an index cannot lose data; queries just go back to their previous (slower) plans.
-- Run one statement at a time, outside a transaction, on the DIRECT connection.
-- Drop only the index that causes a problem (e.g. write latency on guests after the GIN indexes), not all of them.

SET lock_timeout = '5s';

DROP INDEX CONCURRENTLY IF EXISTS "payments_locationId_receivedAt_idx";
DROP INDEX CONCURRENTLY IF EXISTS "reservation_rooms_locationId_endDate_startDate_idx";
DROP INDEX CONCURRENTLY IF EXISTS "guests_businessId_createdAt_idx";
DROP INDEX CONCURRENTLY IF EXISTS "guests_fullName_trgm_idx";
DROP INDEX CONCURRENTLY IF EXISTS "guests_email_trgm_idx";
DROP INDEX CONCURRENTLY IF EXISTS "guests_phone_trgm_idx";
DROP INDEX CONCURRENTLY IF EXISTS "guests_idDocumentNumber_trgm_idx";
DROP INDEX CONCURRENTLY IF EXISTS "reservations_locationId_createdAt_live_idx";
DROP INDEX CONCURRENTLY IF EXISTS "stays_locationId_checkedOutAt_idx";
DROP INDEX CONCURRENTLY IF EXISTS "stays_locationId_checkedInAt_idx";
DROP INDEX CONCURRENTLY IF EXISTS "bills_locationId_outstanding_idx";

-- Leave the pg_trgm extension installed (harmless). To remove it after all trigram indexes are gone:
-- DROP EXTENSION IF EXISTS pg_trgm;   -- fails safely if anything still uses it
