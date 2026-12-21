# CloudInn performance plan

Prepared 2026-12-19 for the system owner. Stack reviewed: Next.js web on Vercel → NestJS API on Railway → Prisma 7 (pg adapter) → Neon Postgres. 126 tables, 322 indexes/unique constraints.

**How this was produced (what is measured and what is not)**
- Schema, queries and request paths were read from the code.
- The index results were **measured** on the local test database (Postgres 18). It was loaded with synthetic data (0.9 M payments, 0.49 M reservations, 0.27 M guests, 76 hotels on top of about 100 k test locations) inside a transaction that was **rolled back**, so nothing was kept. The full plans are in [evidence/explain-before-after.txt](evidence/explain-before-after.txt). Timings are warm-cache on a laptop; on Neon, cold reads make the "before" numbers worse, not better.
- **Production was not touched.** Production numbers (region latency, real top queries, connection counts) must come from §1 before the rankings below are final.
- The load test was written but **not run**: there is no staging environment yet, and k6 is not installed on this machine.

---

## 1. Summary of the top problems found

Ranked by expected impact on what users feel. Items 1, 6 and 7 depend on production settings that need checking (§1.1).

| # | Problem | Evidence | Where |
|---|---|---|---|
| 1 | **Too many sequential database round trips per request.** Every signed-in request does 3–5 queries one after another before any real work: the session with every column of the user and business rows, the location assignment, the subscription, sometimes the demo end date, and a periodic last-seen write. The dashboard adds 9 more and the reports summary 9 more, each one waiting for the previous. Each round trip costs the Railway↔Neon network delay: about 1 ms in the same region, 30–200 ms across regions. | code | [business-auth.service.ts:163](../../apps/api/src/auth/business-auth.service.ts#L163), [business-session.guard.ts](../../apps/api/src/auth/business-session.guard.ts), [business-dashboard.service.ts:25](../../apps/api/src/dashboard/business-dashboard.service.ts#L25), [reports.service.ts:44](../../apps/api/src/reports/reports.service.ts#L44) |
| 2 | **Payments have no index by location or date.** The Reports page summary and the staff-performance report each read the **whole payments table of every hotel** to find one hotel's month. This gets slower as the platform grows, even for small hotels. | measured: **313.7 ms → 0.8 ms** | reports.service.ts:56, :212 |
| 3 | **Booked rooms overlapping a period have no location index.** Occupancy reports scan every hotel's reservation rooms. | measured: **383.0 ms → 0.5 ms** | reports.service.ts:47 |
| 4 | **Guest search uses `contains` (ILIKE '%text%'), which no normal index can serve.** Each search reads every guest in the business, four columns at a time. | measured: **352–823 ms → 0.5–2 ms** | [guests.service.ts:64](../../apps/api/src/guests/guests.service.ts#L64) |
| 5 | **The guest list's default "newest first" sort has no matching index.** Every page load sorts all of the business's guests. | measured: **262.4 ms → 0.06 ms** | guests.service.ts:75 |
| 6 | **Connection pool is not sized.** `new PrismaPg({ connectionString })` uses node-pg's default of 10 connections per API instance, with no timeouts set. Whether production uses Neon's pooler host (`-pooler`) is not recorded. More Railway replicas or background jobs can exhaust Neon's `max_connections`. | code | [prisma.service.ts:13](../../apps/api/src/prisma/prisma.service.ts#L13) |
| 7 | **Possible cold starts.** If Neon scale-to-zero is on for the production compute, the first request after an idle period waits for the database to start. | needs check | Neon console |
| 8 | **Sorting reservations by number loads every reservation of the hotel into Node on every page.** This grows with history: 10 k reservations means 10 k rows per click. | code | [reservations.service.ts:186](../../apps/api/src/reservations/reservations.service.ts#L186) |
| 9 | **Hot paths read whole rows (the Prisma equivalent of `SELECT *`).** Session checks load every column of the user and business rows on every request, and list pages use `include` without `select`. | code | business-auth.service.ts:164, guests.service.ts:78 |
| 10 | **Tables that only ever grow, with no retention:** `audit_logs` (append-only), the session tables, `channel_events`, `channel_sync_logs`, `google_business_sync_logs`, `inventory_changes`. They are fine now, but they become the biggest tables and slow vacuum, backups and restores. | schema | §3.4 |

Smaller items: room locks are taken with one query per room ([room-availability.service.ts:306](../../apps/api/src/availability/room-availability.service.ts#L306)), and offset pagination runs a full `count(*)` on every page.

**Good news:** the schema is already well indexed for tenant scoping. There are composite `(locationId, …)` indexes on most tables, and no duplicate plain indexes were found. The four overlapping unique pairs are single-column business rules next to the composite keys that the foreign keys need, so keep them.

### 1.1 Metrics and logs to collect first (all read-only)

Collect these before changing anything, keep them dated, and compare after every step.

| What | How | Look for |
|---|---|---|
| Top queries by total and mean time | `CREATE EXTENSION pg_stat_statements;` then [sql/01-baseline-diagnostics.sql](sql/01-baseline-diagnostics.sql) §1–3 after 24 h–7 days | Anything in the top 10 that matches items 2–5 above. Mean > 50 ms. |
| Sequential scans on big tables | 01 §4 | `seq_tup_read` in the millions on payments, reservation_rooms, guests |
| Table sizes, dead rows, autovacuum | 01 §5, §13 | dead_pct > 20% |
| Unused / duplicate / bloated indexes | 01 §6–8 (wait for 30 days of stats before dropping anything) | idx_scan = 0 on large non-unique indexes |
| Connections | 01 §9 + Neon console → Monitoring → Connections | peak vs `max_connections`; many `idle in transaction` |
| Long transactions, lock waits | 01 §10–11 during the busiest hour | anything > 5 s |
| Cache hit, deadlocks, temp files | 01 §12 | cache hit < 99%, temp_files growing |
| **Region latency (item 1)** | Neon console → Project settings → Region, and Railway → API service → Settings → Region. Measure from the Railway shell: `node -e "const{Client}=require('pg');const c=new Client({connectionString:process.env.DATABASE_URL});(async()=>{await c.connect();for(let i=0;i<5;i++){const t=Date.now();await c.query('select 1');console.log(Date.now()-t,'ms')}await c.end()})()"` (prints timings only, never the URL) | > 5 ms per `select 1` means they are in different regions |
| Neon CPU, RAM, local-file-cache hit rate | Neon console → Monitoring | CPU > 70% sustained, LFC hit < 99% |
| Railway CPU, memory | Railway → service → Metrics | memory that keeps rising (leak) |
| API latency per route | Railway logs / APM (§6) | p95 per endpoint |
| Scale-to-zero setting (item 7) | Neon console → Compute → Edit | "Suspend compute after" should be off for production |

---

## 2. Prioritized action plan

Impact is the expected improvement on the affected requests. "Measured" means taken from the local experiment; everything else is an estimate.

### Quick wins (this week)

| # | Action | Impact | Effort | Risk |
|---|---|---|---|---|
| Q1 | Collect the baseline (§1.1). Turn on pg_stat_statements. | Makes everything else measurable | 1 h | None (read-only) |
| Q2 | Put Railway API and Neon in the **same region** if they aren't | 3–5× faster on every request if they are currently cross-region (e.g. 9 round trips × 80 ms ≈ 0.7 s saved on the dashboard) | 1–2 h | Low. Moving Railway is a redeploy; moving Neon means creating a project in the new region and migrating, which is a planned job. |
| Q3 | Turn off Neon scale-to-zero for the production compute | Removes cold-start pauses after idle periods | 5 min | None (costs compute-hours) |
| Q4 | Create index tier 1: payments, reservation rooms, guest list, guest search ([sql/02](sql/02-create-indexes.sql)) | Measured 100–4000× on those queries; the Reports and Guests pages get **200–800 ms faster** at today's synthetic scale, and the gap grows with data | 1 h | Low. `CONCURRENTLY` takes no lock; slightly slower guest inserts (GIN indexes); about 60 MB of disk at the test scale |
| Q5 | Role settings: `statement_timeout`, `idle_in_transaction_session_timeout`, `lock_timeout` ([sql/04](sql/04-database-settings.sql)) | Stops one runaway query from tying up the pool | 15 min | Low–medium. A legitimate long export could hit 60 s (watch logs) |

### Medium term (2–6 weeks; code changes, each in its own PR with tests)

| # | Action | Impact | Effort | Risk |
|---|---|---|---|---|
| M1 | Size the connection pool explicitly and use Neon's pooled host (§5.2) | Prevents connection exhaustion at peak and when scaling out | 2 h | Low |
| M2 | Session check: `select` only the needed columns, plus an optional 30 s in-process cache of the auth context (§3.2 A) | Removes 2–4 round trips from **every** request | 1 day | Medium. With the cache, a deactivated user or logout on another instance takes effect after up to 30 s |
| M3 | Dashboard: 9 queries → 2 (one SQL with `FILTER` for the room counts, one for reservations) (§3.2 B) | Dashboard −7 round trips | 0.5 day | Low |
| M4 | Reservations "sort by number": page in SQL instead of loading everything (§3.2 C) | O(page) instead of O(all reservations) | 0.5 day | Low |
| M5 | Index tier 2: reservations newest, stays by date, outstanding bills (sql/02 §5–8) | Sub-ms today; prevents linear slowdown as history grows | 30 min | Low |
| M6 | Reports: group by day in SQL instead of loading every row into Node (§3.2 D) | Year-long reports ~10× less data transferred | 1–2 days | Medium (time-zone bucketing must match) |
| M7 | Room locks: one query instead of one per room (§3.2 E) | Multi-room bookings −(rooms−1) round trips | 1 h | Low (keep sorted order) |
| M8 | Monitoring + alerts (§6) | Find regressions before users do | 1–2 days | None |
| M9 | Codify the new indexes in `schema.prisma` and migrations (rollout step 5) | Dev, test and new environments match production | 2 h | Low |

### Long term (1–6 months, as data grows)

| # | Action | When | Impact | Risk |
|---|---|---|---|---|
| L1 | Retention and purge jobs for expired sessions, OAuth states, sync logs, channel events (§3.4) | Now-ish (owner decision: it deletes rows) | Keeps the fastest-growing tables small | Medium: deletes data. Batched, staged first. |
| L2 | `audit_logs` archiving, or monthly partitioning (§3.4) | When audit_logs > ~50 M rows or ~30 GB | Faster vacuum and backups, cheap retention | Medium–high: table rewrite, needs a planned window |
| L3 | Neon read replica for reports, Excel exports and Super Admin stats (§5.3) | When reports take > 20% of DB CPU | Isolates heavy reads from the front desk | Low |
| L4 | Redis for a shared cache and the login rate limiter (§5.3) | **Before running more than one API replica** | Correct rate limits across replicas; shared session cache | Low–medium |
| L5 | Keyset pagination for long, ever-growing lists (audit log, payments history) (§3.3) | When deep pages exceed 200 ms | Constant-time deep pages | Low |
| L6 | Sharding by business | Not needed. Revisit only past one Neon compute's limits (much larger than today) | — | High |

---

## 3. Indexing and query details

### 3.1 New indexes (exact SQL: [sql/02-create-indexes.sql](sql/02-create-indexes.sql); rollback: [sql/03-rollback-indexes.sql](sql/03-rollback-indexes.sql))

| Index | Speeds up | Column-order reason | Before → after (measured) |
|---|---|---|---|
| `payments ("locationId","receivedAt")` | Reports summary, staff-performance report | Equality column first, range column last: one hotel, then a contiguous date slice | 313.7 → 0.8 ms |
| `reservation_rooms ("locationId","endDate","startDate")` | Occupancy / room-night reports | `endDate > start` selects recent and future rows; `startDate` third so the other half of the overlap test is checked inside the index | 383.0 → 0.5 ms |
| `guests ("businessId","createdAt" DESC)` | Guest list default sort | Matches `WHERE businessId ORDER BY createdAt DESC LIMIT 20`: it reads 20 entries and needs no sort | 262.4 → 0.06 ms |
| `guests` GIN trigram on fullName, email, phone, idDocumentNumber | Guest search (3+ characters) | Trigram indexes serve `ILIKE '%x%'`; Postgres combines the four with a BitmapOr | 352.5 → 2.0 ms (rare term), 822.9 → 0.5 ms (common) |
| `reservations ("locationId","createdAt" DESC) WHERE "deletedAt" IS NULL` | Reservations list default sort | Partial: deleted rows are never queried, so they are left out | 1.2 → 0.04 ms |
| `stays ("locationId","checkedOutAt") WHERE "checkedOutAt" IS NOT NULL` | Reports daily check-out figures | Same pattern | 0.72 → 0.09 ms |
| `stays ("locationId","checkedInAt")` | Staff-performance report | Same pattern | not measured separately |
| `bills ("locationId") INCLUDE ("balanceDue") WHERE status='FINALIZED' AND "balanceDue">0` | Outstanding total | Partial and covering: holds only bills still owing money, and the SUM is read from the index | 1.19 → 0.20 ms |

Example (Q1, payments in a month, one hotel):

```text
BEFORE  Parallel Seq Scan on payments p  (rows=66 loops=3)
          Filter: ("receivedAt" >= … AND "receivedAt" < … AND "businessId" = … AND "locationId" = …)
          Rows Removed by Filter: 304706
        Execution Time: 313.661 ms
AFTER   Index Scan using payments_location_received_idx on payments p  (rows=198 loops=1)
          Index Cond: (("locationId" = …) AND ("receivedAt" >= …) AND ("receivedAt" < …))
        Execution Time: 0.801 ms
```

Guest search (Q7) after the change:
```text
Bitmap Heap Scan on guests
  -> BitmapOr
       -> Bitmap Index Scan on guests_full_name_trgm_idx      Index Cond: ("fullName" ~~* '%kumar 1499%')
       -> Bitmap Index Scan on guests_email_trgm_idx          …
       -> Bitmap Index Scan on guests_phone_trgm_idx          …
       -> Bitmap Index Scan on guests_id_document_trgm_idx    …
Execution Time: 1.984 ms        (was 352.539 ms, Parallel Seq Scan, 88 522 rows removed)
```
(In the experiment the indexes had short names; the SQL file uses Prisma-style names. Same definitions.)

**Indexes to remove:** none can be identified from the code. The duplicate check found no redundant plain indexes. After 30 days of production statistics, run 01 §6. Likely candidates are non-unique indexes with `idx_scan = 0`, for example `reservations ("locationId","deletedAt")` once the partial index above exists. Drop them with `DROP INDEX CONCURRENTLY`, one at a time, after checking the query plans on staging. Never drop unique, primary-key or exclusion indexes: the double-booking protection on `reservation_rooms` is an exclusion constraint.

**Rejected:** `bills ("locationId","finalizedAt") INCLUDE ("grandTotal")`. It gave 0.97 → 0.45 ms for 20 MB of disk, which is not worth it.

### 3.2 Code fixes (proposed; not applied)

**A. Session check reads less (every request).** In `authenticate()`, replace `include: { user: { include: { business: true } } }` with a `select` of only the fields the guard uses (user: id, businessId, role, status, loginEnabled and the permission fields; business: status, demoExpiresAt, disabledFeatures, enabledFeatures). Optional: cache the resulting context for 30 s in an in-process LRU keyed by `tokenHash`, and drop the entry on logout, password change and user or business status change in the same instance. Risk: other instances keep the old context for up to 30 s. Without the cache it is a pure read reduction with no behaviour change.

**B. Dashboard in 2 queries instead of 9** (`business-dashboard.service.ts`): one `$queryRaw` for the five room counts.
```sql
SELECT count(*) FILTER (WHERE r."operationalStatus" <> 'INACTIVE')                                         AS total,
       count(*) FILTER (WHERE r."operationalStatus" = 'ACTIVE' AND r."occupancyStatus" = 'VACANT'
                          AND r."housekeepingStatus" = 'CLEAN'
                          AND NOT EXISTS (SELECT 1 FROM reservation_rooms rr WHERE rr."roomId" = r.id
                                AND rr.status IN ('RESERVED','CHECKED_IN') AND rr."startDate" <= $3 AND rr."endDate" > $3)) AS available,
       count(*) FILTER (WHERE r."operationalStatus" = 'ACTIVE' AND r."occupancyStatus" = 'OCCUPIED')        AS occupied,
       count(*) FILTER (WHERE r."operationalStatus" = 'ACTIVE' AND r."occupancyStatus" = 'VACANT'
                          AND r."housekeepingStatus" IN ('DIRTY','CLEANING'))                                AS needs_cleaning,
       count(*) FILTER (WHERE r."operationalStatus" = 'OUT_OF_SERVICE')                                     AS out_of_service
FROM rooms r WHERE r."businessId" = $1 AND r."locationId" = $2;
```
Then a second query with the same `FILTER` pattern for arrivals, departures and current reservations, plus the housekeeping count. Keep the existing e2e dashboard tests as the guard; they must pass unchanged.

**C. Reservations "sort by number"** ([reservations.service.ts:186](../../apps/api/src/reservations/reservations.service.ts#L186)). Numbers have no leading zeros (per the code comment), so within one prefix `ORDER BY length("reservationNumber") DESC, "reservationNumber" DESC` gives the same order as the numeric collator. Fetch only the page of ids with `$queryRaw` (`… ORDER BY … LIMIT $take OFFSET $skip`) plus a `count(*)`, then load those ids with `LIST_INCLUDE` as today. If prefixes ever differ, add an integer `reservationSeq` column (additive migration) and sort on it.

**D. Reports aggregate in SQL.** Instead of loading every payment and bill of the period and bucketing in Node, group in Postgres:
`SELECT (("receivedAt" AT TIME ZONE $tz)::date) AS day, method, sum(amount) … GROUP BY 1, 2`. The new payments index makes this an index range scan. Verify with the existing report tests that day boundaries match `todayInTimeZone`.

**E. Room locks in one round trip** ([room-availability.service.ts:306](../../apps/api/src/availability/room-availability.service.ts#L306)):
```ts
const ids = [...new Set(roomIds)].sort();
if (ids.length) await tx.$queryRaw`SELECT count(pg_advisory_xact_lock(hashtextextended('room:' || id, 0)))::int AS locked FROM unnest(${ids}::text[]) AS t(id)`;
```
`unnest` returns the array in order, so locks are still taken in sorted order (which prevents deadlocks). Run the booking e2e tests before merging.

**F. Read less on list pages.** Replace `include` with `select` on the guests and reservations lists so only the columns the list shows are read. Small gain per row, but it applies to every list request.

### 3.3 Pagination
Offset pagination plus `count(*)` is fine for lists of up to a few thousand rows per hotel, which covers most lists here. For lists that grow forever (audit log, payment history, Super Admin lists), switch to keyset pagination:
`WHERE ("createdAt", id) < ($lastCreatedAt, $lastId) ORDER BY "createdAt" DESC, id DESC LIMIT 20`. In Prisma that is `cursor` + `skip: 1` with `orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]`. Show "Load more" instead of an exact total where the count is expensive.

To find unbounded queries on growing tables, run `grep -rn "findMany(" apps/api/src | grep -v "take"`. The ones that matter read time-growing tables (payments, charges, stays, audit_logs, inventory_movements, attendance_records) without a `take` or a date range.

### 3.4 Partitioning and archiving
- **Not needed yet** for payments, reservations and stays. With the tenant indexes above, Postgres handles hundreds of millions of rows; partitioning would add complexity Prisma does not manage.
- **`audit_logs`** is the first candidate (append-only, largest growth). At ~50 M rows or ~30 GB, either:
  (a) **archive**: copy rows older than N months to `audit_logs_archive` (or to object storage as compressed files), then delete them in batches of 5 000; or
  (b) **partition** by month on `createdAt`. This needs a primary key of `(id, "createdAt")`, a planned table swap in a maintenance window, and pg_partman (if your Neon plan offers it) or a monthly job to create next month's partition. Dropping an old partition is instant and leaves no bloat.
  Retention is a legal decision: GST rules generally require keeping accounting records for about 6 years (confirm with your accountant). Bills, payments and credit notes must never be purged.
- **Expired operational rows** (sessions, OAuth states, sync logs, channel events, processed inventory changes): purge in small batches on a schedule. Patterns are in [sql/05-maintenance.sql](sql/05-maintenance.sql), and they need the owner's approval because they delete rows.

---

## 4. Load testing

Script: [load-test/hotel-load.js](load-test/hotel-load.js) (k6). It is read-only and **refuses the production hosts**.

**Staging with production-like data.** Create a Neon **branch** from production. It is an instant copy-on-write snapshot with its own compute, so load on it never touches production. Point a Railway **staging environment** of the API at the branch. The branch holds real guest data (names, phones, ID numbers): limit who can reach it, and consider anonymising it on the branch only, e.g. `UPDATE guests SET phone = NULL, email = NULL, "idDocumentNumber" = NULL;`. Never run that on production. Create staging-only test accounts (one per location you want to load) and list them in `users.staging.json`, which must stay out of git.

**User behaviour simulated** (weights): dashboard 30%, room status board 20%, reservations list and detail 15%, guest search 10%, availability check 10%, arrivals 10%, monthly report 5%, with 2–8 s of think time between screens like real front-desk staff.

| Scenario | Shape | Purpose |
|---|---|---|
| `normal` | ramp to `VUS` (default 50) over 5 min, hold 20 min | Typical day; this sets the baseline numbers |
| `peak` | 3× normal for 15 min | Morning check-out and noon check-in rush |
| `stress` | arrival rate 5 → 800 iterations/s in 3-min steps; stops automatically when errors > 1% or p95 > 800 ms | The **breaking point**: the last healthy step is your capacity |
| `spike` | jump to 6× in 30 s, hold 3 min, drop back, watch 5 min | Sudden surge and recovery |
| `soak` | 60% of peak for 4 h (`SOAK_DURATION`) | Memory and connection leaks, bloat, slow drift |

Run each scenario before and after every rollout step, on the same branch and data:
`k6 run -e SCENARIO=normal -e BASE_URL=https://<staging-api> -e USERS_FILE=./users.staging.json docs/performance/load-test/hotel-load.js`

**What to watch, and how to read it**

| Metric | Healthy | What a bad value means |
|---|---|---|
| p50 / p95 / p99 latency (k6 summary, per `name` tag) | p95 < 800 ms, p99 < 2 s, dashboard p95 < 500 ms | p99 far above p95 means queueing: pool waits, locks or cold cache |
| Error rate (`http_req_failed`) | < 1% | 5xx with "timeout exceeded when trying to connect" means the pool is exhausted (§5.2); 429 means the login rate limit (raise `LOGIN_DELAY_MS`) |
| Throughput (`http_reqs`/s) vs latency | Throughput rises with VUs while latency stays flat | The point where latency climbs but throughput stops rising is the capacity limit |
| DB connections (Neon console) | < 70% of max | Near max: lower the pool or use the pooler |
| Neon CPU | < 70% at peak | Pinned at 100% before Railway CPU is: the database is the bottleneck (check §1 top queries, scale compute) |
| Railway CPU / memory | CPU < 70%; memory flat over the soak | Memory rising for 4 h means a leak; CPU pinned with low DB CPU means the API is the bottleneck (add a replica, but read L4 first) |
| `page_load_ms` | Close to the sum of a screen's calls | |

Rule of thumb: plan for normal load to be at most 50% of the stress breaking point.

---

## 5. Data server management

### 5.1 Database configuration on Neon
Neon is managed. It sizes `shared_buffers`, its local file cache, `max_connections`, checkpoints and WAL from the compute size, and these **cannot be set by you**. WAL goes to Neon's safekeepers, so traditional checkpoint and WAL tuning does not apply. What you control:

| Setting | Recommendation | Reason |
|---|---|---|
| Compute size / autoscaling | Min CU large enough that the cache hit stays ≥ 99% at peak; max CU about 2× that | Memory (cache) is what keeps queries in RAM |
| Scale to zero | **Off** for production | No cold starts |
| `statement_timeout` (role) | 60 s, then 30 s | Stops runaway queries |
| `idle_in_transaction_session_timeout` (role) | 60 s | Frees locks held by crashed requests |
| `lock_timeout` (role) | 10 s | Fail fast instead of queueing |
| `work_mem` | Leave the default unless temp_files grow | Multiplies per connection |
| `random_page_cost` | Optionally 1.1, after a plan comparison on a branch | Hot pages come from the cache |

SQL: [sql/04-database-settings.sql](sql/04-database-settings.sql).

**Self-hosted reference** (only if staging or a future move runs your own Postgres; example: 8 vCPU / 32 GB / SSD):
```ini
shared_buffers = 8GB                 # ~25% of RAM: Postgres's own page cache
effective_cache_size = 24GB          # ~75% of RAM: tells the planner how much the OS caches too
work_mem = 16MB                      # per sort/hash operation, per connection: keep modest with many connections
maintenance_work_mem = 1GB           # faster index builds and vacuum
max_connections = 200                # with PgBouncer in front; real concurrency ~ 2–4 × vCPU
wal_buffers = -1                     # auto (1/32 of shared_buffers, max 16MB)
max_wal_size = 8GB                   # fewer forced checkpoints during write bursts
min_wal_size = 1GB
checkpoint_timeout = 15min           # spread checkpoint IO
checkpoint_completion_target = 0.9   # smooth writes across the interval
random_page_cost = 1.1               # SSD: random reads are almost as cheap as sequential
effective_io_concurrency = 200       # SSD can serve many parallel reads
autovacuum_max_workers = 4
autovacuum_naptime = 30s
shared_preload_libraries = 'pg_stat_statements'
track_io_timing = on                 # IO time per query in pg_stat_statements
log_min_duration_statement = 500ms   # slow query log
log_lock_waits = on
idle_in_transaction_session_timeout = 60s
```

### 5.2 Connection pooling
- **Runtime (API):** use Neon's **pooled** connection string (host contains `-pooler`; PgBouncer in transaction mode). That is safe for this code: there are no session-level advisory locks (only `pg_advisory_xact_lock`), `SET` commands or `LISTEN`.
- **Migrations, index builds, bootstrap:** the **direct** string (already enforced for bootstrap in [production-bootstrap.md](../production-bootstrap.md)).
- **Pool size per API instance** (proposed change to [prisma.service.ts](../../apps/api/src/prisma/prisma.service.ts)):
  ```ts
  super({ adapter: new PrismaPg({
    connectionString: config.get('DATABASE_URL', { infer: true }),
    max: 10,                        // per instance; instances × max must stay well under the pooler's pool size
    connectionTimeoutMillis: 5_000, // fail fast instead of hanging when the pool is exhausted
    idleTimeoutMillis: 30_000,
  }) });
  ```
  Sizing: Postgres throughput peaks at about 2–4 active connections per vCPU. More connections add queueing, not speed. With the pooler, 10 per instance across 2–4 instances is plenty.

### 5.3 Scaling
1. **Vertical first:** Neon autoscaling. It is the cheapest and needs no code changes.
2. **Read replica** (Neon read replicas share storage, so no copy is needed): send reports, Excel exports and Super Admin statistics to a second `DATABASE_READ_URL` client. Replica lag is small but not zero, so never read your own write from it.
3. **Redis** (e.g. on Railway), when you run more than one API replica. The login rate limiter (`@nestjs/throttler`) keeps its counters in memory, so with 3 replicas a client gets 3× the login attempts. It needs Redis storage before you scale out. Redis also holds the optional shared session cache (§3.2 A). Do not cache bookings or availability: they must be read live.
4. **Sharding:** not needed. If ever, shard by business (all tables are already scoped by `businessId`).

### 5.4 Backup and recovery
| Layer | Schedule | Retention | Notes |
|---|---|---|---|
| Neon point-in-time restore | continuous (WAL) | Set history retention to the maximum your plan allows, at least 7 days | Restore = create a branch at a timestamp, verify it, then repoint `DATABASE_URL` or restore over the main branch. RPO ≈ seconds. |
| Independent logical backup | nightly, 02:30 IST | 7 daily, 4 weekly, 12 monthly | Protects against losing the Neon account or project. `pg_dump "$BACKUP_DATABASE_URL" -Fc --no-owner -f cloudinn-$(date +%F).dump`, run from a scheduled job. Encrypt and store with a **different provider**: it contains guest PII and ID numbers. The pg_dump version must be ≥ the server version. |
| Uploaded files (ID proofs, logos, documents) | nightly sync | same as above | They live in file storage, **not** in the database, so the database backup does not cover them. |
| **Restore test** | monthly | — | Restore the latest dump into a scratch Neon branch, compare row counts of key tables, start the API against it and open the dashboard. Record the time taken (your real RTO; target ≤ 1 h). |

### 5.5 Routine maintenance
| Task | Frequency | How | Locks |
|---|---|---|---|
| Autovacuum and analyze | automatic | Tune large tables per [sql/05](sql/05-maintenance.sql) | none blocking |
| `ANALYZE` | weekly, and after bulk imports | sql/05 | none blocking |
| Check dead rows, bloat, unused indexes | monthly | sql/01 §5–8, §13 | read-only |
| `REINDEX INDEX CONCURRENTLY` | only when bloat is confirmed | sql/05 | none blocking; needs disk for a copy |
| Purge expired operational rows | weekly job (after approval) | sql/05 | short row locks (batches) |
| Restore test | monthly | §5.4 | — |
| Never | `VACUUM FULL`, `CLUSTER`, `REINDEX` without `CONCURRENTLY` on production | | `ACCESS EXCLUSIVE`: blocks everything |

---

## 6. Monitoring and alerts
- **Database:** the Neon console (CPU, RAM, connections, cache) for day-to-day checks. For dashboards and alerts, either Neon's Datadog/OpenTelemetry integration (on plans that include it) or **postgres_exporter → Prometheus → Grafana** (Grafana Cloud's free tier is enough). Use a read-only monitoring role. Rules: [monitoring/prometheus-alerts.yml](monitoring/prometheus-alerts.yml).
- **API:** a request-duration histogram per route (prom-client, or an APM such as Sentry Performance or Datadog APM) plus Railway's CPU and memory metrics.
- **Weekly:** export pg_stat_statements' top 25 (sql/01 §1) and compare it with last week.

**Dashboards:** (1) API golden signals: requests/s, p50/p95/p99 per route, 5xx rate. (2) Database: connections vs max, CPU, cache hit, longest transaction, deadlocks, rollbacks, size growth. (3) Top queries: total and mean time. (4) Business: bookings, check-ins and payments per hour. A sudden drop means something is broken even when the technical metrics look fine.

| Alert | Warning | Critical |
|---|---|---|
| API p95 latency | > 800 ms for 10 min | p99 > 2 s for 5 min |
| API 5xx rate | — | > 1% for 5 min |
| DB connections / max | > 80% for 5 min | > 95% for 2 min |
| Longest open transaction | > 5 min | — |
| Deadlocks | any in 10 min | — |
| Cache hit ratio | < 97% for 15 min | — |
| Rollback ratio | > 5% for 10 min | — |
| DB size | projected to double in 30 days | — |
| Neon CPU | > 70% for 15 min | > 90% for 5 min |
| Railway memory | > 80% | > 95% |

---

## 7. Step-by-step rollout with rollback

Every step follows this order: **backup point → staging → production in a quiet hour → watch 24–48 h → next step.** Only one change at a time, so any regression has a single cause.

| Step | Do | Verify | Rollback | Locks / downtime |
|---|---|---|---|---|
| **0. Safety** | Confirm the Neon history-retention window. Note the exact time (your restore point). Take a `pg_dump` (§5.4). Create the staging Neon branch and Railway staging environment. | The dump file restores locally | — | none |
| **1. Baseline** | `CREATE EXTENSION pg_stat_statements`; collect §1.1 for 1–7 days; check regions and scale-to-zero | Numbers saved | `DROP EXTENSION pg_stat_statements` | none |
| **2. Quick configuration** | Turn scale-to-zero off. Co-locate regions if needed (separate plan). | `select 1` < 5 ms from Railway | Turn it back on, or redeploy to the old region | Region move = redeploy (Railway) or planned migration (Neon) |
| **3. Indexes, staging** | Run sql/02 on the branch; run the `normal` and `peak` load tests before and after | Plans show the new indexes; p95 falls | sql/03 | none |
| **4. Indexes, production** | Run sql/02 **one statement at a time** on the direct connection, in a quiet hour | 02 (V) returns no invalid indexes; the queries are gone from the top of pg_stat_statements; insert latency on guests is unchanged | `DROP INDEX CONCURRENTLY` for the specific index (sql/03) | No lock. Each build may **wait** for long-running transactions first (`lock_timeout` 5 s, then retry). Extra CPU/IO while building. |
| **5. Codify indexes** | Add `@@index([locationId, receivedAt])` etc. to `schema.prisma`. In the generated migration, change each `CREATE INDEX` to `CREATE INDEX IF NOT EXISTS` and start the file with `SET lock_timeout = '5s';`. Put the partial and trigram indexes in raw SQL in the migration, the same way the existing exclusion constraints are handled. Apply to dev and test, then production through the usual approval. | `prisma migrate deploy` is a no-op on production (the indexes already exist) | Revert the migration file before it is deployed | A brief `SHARE` lock even when the index already exists. `lock_timeout` keeps it from queueing writes. |
| **6. Role settings** | sql/04 on staging, then production; restart the API so new connections pick them up | No new timeout errors for 7 days | `ALTER ROLE … RESET …` | API restart: Railway rolling deploy, no downtime |
| **7. Code changes M1–M7** | One PR each, with existing e2e tests plus new ones, a staging load test before and after, then deploy | Lower p95 on the affected routes | Railway → Deployments → redeploy the previous one (instant) | none |
| **8. Monitoring** | Exporter, dashboards, alerts (§6) | Test alert fires | Remove the exporter | none |
| **9. Long term** | Retention jobs (approval), audit_logs archive or partitioning (planned window), replica, Redis | Per item | Per item. Partitioning keeps the old table until verified. | Partitioning needs a **maintenance window** |
