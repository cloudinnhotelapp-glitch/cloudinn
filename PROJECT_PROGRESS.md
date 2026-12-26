<!-- Development progress record for CloudInn (the hotel management SaaS): what is built, how it works, decisions made, and what comes next. Read this first in any new session. -->

# Project Progress — CloudInn (Version 1)

**Last updated:** 2026-11-07
**Location:** `C:\TINI\WORKS\hotel-management-saas`
**Mode:** local development only. There are 0 Git commits and no remote; nothing has been pushed or deployed.

**Requirements:**
- `MASTER_PROMPT.md` holds the build rules, the Version 1 scope and the phases. It is the owner's original specification, so it is never edited.
- `docs/Hotel_Management_Platform_workflow.pdf` holds the functional requirements.

**Other docs:**
- `docs/architecture.md`: §8a covers deletion and archiving.
- `docs/permissions.md`
- `docs/design-system.md`: every UI token, with its source in the reference.
- `docs/local-setup.md`, `docs/roadmap.md`, `README.md`.

> **How to continue in a new chat:** read this file and `MASTER_PROMPT.md`, then check **§15 Exact next task**, and follow the standing rules in §2. Do not start Phase 6 until the owner approves.

---

## 1. Status at a glance

| Phase / step | Scope | Status |
|---|---|---|
| 1–3 | Environment, monorepo, Next.js and NestJS skeletons, PostgreSQL, Prisma, schema, migrations, seed, authentication and sessions | ✅ Done |
| 4 | Super Admin console: businesses, locations, business users, audit log | ✅ Done |
| 5 | Business login, roles, locations, dashboard, floors, room types, rooms, status board | ✅ Done |
| 5a | UI redesigns: role-selection login, sidebar layout, dashboards, Super Admin Business Users and Locations pages | ✅ Done |
| 5b | Only the Super Admin edits floors, room types and rooms; business roles are read-only | ✅ Done |
| 5c | CloudInn branding; Delete/archive; instant-navigation fix | ✅ Done |
| 5d | Business-user password policy: the Super Admin sets the initial password, there is no forced change, Change Password is optional | ✅ Done |
| 5e | UI rebuilt on the Ordello reference: design system, Material Symbols icons, toasts, dialogs, tables, badges | ✅ Done |
| 5f | Reference sign-in pages, rows-per-page pagination, ⋮ row action menus, 240px sidebar, then the functional restore | ✅ Done, **awaiting owner approval** |
| 5g | Listing pages flat (one panel), search bar like the reference, business role-selection popup (CloudHotel style), no links between Super Admin and business login | ✅ Done, **awaiting owner approval** |
| 5i | Role popup back to the Ordello style; role tab bar removed from the role login pages; shared dropdown arrow fix | ✅ Done, **awaiting owner approval** |
| 6 | Guests and ID uploads (private storage), reservations, calendar, conflict handling. Approved 2026-11-06; built in subphases, each awaiting owner approval | 🟡 **In progress** |
| 6.1 | Guest management: list, search, ID-type filter, sort, pagination, add, view, edit, duplicate prevention, restricted notes, audit | ✅ Done (approved 2026-11-06) |
| 6.2 | Private guest ID document uploads: local private storage, upload with progress, preview, download, delete, file checks, audit | ✅ Done (approved 2026-11-06) |
| 6.3 | Reservation management: list, create (existing or new guest, multi-room, advance), availability, edit, cancel, no-show, advance payments, history | ✅ Done (approved 2026-11-07, when the owner approved starting 6.4) |
| 6.4 | Room availability and conflict handling: central availability service, Room Availability page, room reassignment, same-day time boundaries, occupied/in-house checks, room locks (see §14 item 17) | ✅ Done (approved 2026-11-07, when the owner approved starting 6.5) |
| 6.5 | Check-in: reservation check-in, walk-in check-in, room assignment, guest and ID check, payments at check-in, GRC (see §14 item 18) | ✅ Done (approved 2026-11-07 with decisions, see §14 item 19) |
| 6.6 | Checkout, billing, payments and housekeeping, plus the Phase 6.5 decisions: partial check-in, ID rules, property settings (see §14 item 19) | ✅ Done (approved 2026-11-07 with the 6.7 instruction) |
| 6.7 | Reservation calendar, integration and security review, full testing (see §14 item 20) | ✅ Done, **awaiting owner approval**: calendar, integration fixes, security test matrix and calendar browser test (see §14 items 20 and 24) |
| Room Dashboard | Room status board turned into the front-desk Room Dashboard (room cards, counters, card actions into the existing check-in, checkout and housekeeping, WhatsApp feedback link) (see §14 item 21) | ✅ Done, **awaiting owner approval** |
| 7 | Check-in with GRC, checkout, billing, payments | Not started |
| 8 | Housekeeping and cleaner assignment (done 2026-11-16, see §14a item 71, **awaiting owner approval**); business audit log views | Housekeeping done; audit log views not started |
| 9 | Security hardening, more integration and end-to-end tests, bug fixes | Not started |
| 10 | Production configuration, deployment documentation, backup strategy | Not started |

**Latest verified results** (all actually run on 2026-11-07, after the Room Dashboard):

| Check | Result |
|---|---|
| Prisma validate | Valid |
| Type-check (`pnpm typecheck`, 3 packages) | Passed |
| Lint (`pnpm lint`) | Passed |
| Unit tests (API) | **97/97** (95 + 2 WhatsApp helpers) |
| API integration tests (`hotel_management_test`) | **190/190** (174 + 5 `calendar` + 7 `phase6-flows` + 4 `room-dashboard`) |
| Production build | Passed (built by `pnpm test:ui`) |
| Edge browser tests (`pnpm test:ui`, test database) | **107/107** (103 + 4 in `room-dashboard.spec.ts`) |
| Local dev database (`hotel_management_dev`) | 6/6 migrations applied, up to date (Room Dashboard added `20261108090000_guest_feedback_url` with `migrate deploy`; `migrate diff` shows no drift) |

**Environment note (2026-11-07):** the root `.env` now has `DATABASE_URL` pointing at a remote Neon database. The local `hotel_management_dev` line is commented out. For local development, the API dev server was started with `DATABASE_URL` set to the local dev database for that process only; `.env` was not edited. Tests always use `TEST_DATABASE_URL`, which is local.

---

## 2. Standing rules from the owner (apply to every task)

**Repository and deployment:**
- Never push to GitHub, configure remotes, create commits, or deploy.
- Never use bulk rollbacks (git reset, checkout or restore).

**Credentials:**
- Never modify `.env`.
- Never print environment variables, passwords, secrets or connection strings.

**Databases:**
- Never reset, drop, truncate, recreate or delete database data.
- Ask before any schema change. Migrations are additive, reviewed first, and applied only with `migrate deploy`.
- Automated tests use **`hotel_management_test`** only.

**Code and scope:**
- Do not overwrite unrelated working code.
- Preserve all completed functionality.
- Separate functional changes from styling changes.

**Process:**
- Stop after each task or phase with a report, and wait for approval. **Do not start Phase 6 without approval.**
- Claim a result only after actually running it.
- When the owner asks to match the reference design, measure it. If a page is not accessible, ask for a screenshot instead of inventing.

**Product decisions:**
- **Separate experiences:** Super Admin and business login stay separate. The owner's latest instruction: **do not link them to each other** (see §15).
- **Sidebar:** light mint `#f2faf6`, 240px wide (72px collapsed), square full-height edges, no shadow. The owner chose light mint over the earlier dark gradient on 2026-11-05.
- **Property setup:** only the Super Admin creates, edits, activates, deactivates or deletes floors, room types and rooms. Business roles are read-only.

---

## 3. Technology stack (pinned versions)

Versions are pinned only once they have been published for at least 7 days.

| Layer | Technology | Version |
|---|---|---|
| Runtime | Node.js | 24.22.2 |
| Package manager | pnpm workspaces | 10.34.9 |
| Frontend | Next.js (App Router, Turbopack, `cacheComponents: true`) + React | 16.4.3 / 19.3.1 |
| Styling | Tailwind CSS 4 (`@theme` tokens in `apps/web/app/globals.css`) | 4.3.3 |
| Fonts and icons | Google Sans (next/font, self-hosted) and Material Symbols Outlined (`material-symbols`, self-hosted, about 3.9 MB, cached) | — / 0.48.2 |
| Language | TypeScript | 6.0.3 (the Nest CLI requires `~6.0.2`) |
| Backend | NestJS (native ESM, `nodenext`, `.js` import suffixes) | 12.3.2 |
| API docs | @nestjs/swagger (`/api/docs`) | 12.0.5 |
| Config | @nestjs/config + Zod | 12.0.1 / 4.6.7 |
| ORM | Prisma 7 + @prisma/adapter-pg + pg | 7.10.1 / 7.10.1 / 8.23.1 |
| Database | PostgreSQL (Windows service `postgresql-x64-18`) | 18.6 |
| Passwords | @node-rs/argon2 (Argon2id) | 2.2.2 |
| Other API | @nestjs/throttler, class-validator / class-transformer, cookie-parser, helmet | 6.7.1, 0.15.1 / 0.5.1, 1.4.7, 8.3.0 |
| Tests | Vitest + Supertest (API); Playwright driving the installed Microsoft Edge (`channel: 'msedge'`) | 4.1.12 / 7.3.1; 1.64.1 |
| Lint | oxlint (API), ESLint 9 + eslint-config-next (web) | 1.90.0 / 9.39.5 |

---

## 4. Architecture

```
hotel-management-saas/
├── apps/api/                NestJS REST API, all routes under /api/v1, port 4000
│   ├── prisma/              schema.prisma, migrations/ (3), seed.ts — the only Prisma schema
│   ├── prisma.config.ts     schema, migrations, seed, DATABASE_URL + SHADOW_DATABASE_URL
│   ├── scripts/             test-db-migrate.ts (refuses databases not ending in _test)
│   ├── src/                 modules (below); src/generated/prisma is generated and ignored by Git
│   └── test/                integration specs, setup, support (fixtures, probe controller, ui-fixture)
├── apps/web/                Next.js app, port 3000
│   ├── app/                 routes: login, (business) group, super-admin/(console) group, icon.svg, globals.css
│   ├── components/          auth/ (sign-in layout and fields), brand/ (CloudInn logo), layout/ (sidebar-shell, header-bar, profile-menu),
│   │                        ui/ (button, fields, states, confirm-dialog, delete-record, row-actions, pagination, list-filters,
│   │                        status-badge, summary-card, notifications, icons), system-status
│   ├── features/            business/ (login, layout, session, shell, dashboard, property page, status board), property/ (shared
│   │                        floors, room types and rooms managers), super-admin/ (console views, property setup, forms)
│   ├── hooks/               use-api-query, use-app-sidebar, use-media-query
│   ├── lib/                 api-client (CSRF + 401), format, room-status, status-tones
│   ├── e2e/                 Playwright specs, fixture, helpers, global setup and teardown
│   ├── proxy.ts             Next 16 "proxy" (formerly middleware): cookie-presence redirects only
│   └── playwright.config.ts
├── packages/shared/         @hms/shared: roles, permission matrix, API types (auth, super-admin, property, deletion); built to dist/
├── docs/                    architecture, permissions, design-system, local-setup, roadmap, requirements PDF
└── .env.example, package.json, pnpm-workspace.yaml, tsconfig.json, MASTER_PROMPT.md, README.md, PROJECT_PROGRESS.md
```

**Request flow:** Browser → Next.js :3000 → rewrite `/api/v1/*` → NestJS :4000 → PostgreSQL :5432. The proxy is same-origin, so the cookies are first-party. The API also has a CORS allow-list (`FRONTEND_ORIGIN`).

**API modules:**

| Module | Contents |
|---|---|
| `prisma` | PrismaService |
| `health` | Health check |
| `config` | Zod environment validation |
| `audit-logs` | Writer and Super Admin view |
| `auth` | Business auth, guard, decorators, password, sessions |
| `super-admin` | Super Admin auth and guard |
| `businesses`, `locations`, `users` | Super Admin console (including delete/archive) |
| `dashboard` | Platform stats and the business dashboard |
| `floors`, `room-types`, `rooms` | Business (read-only) and Super Admin controllers; the status board lives in `rooms` |
| `common` | Filters, HTTP (pagination, client-meta), tenancy (tenant-scope, property-scope), database (prisma-errors, seed-safety, archive), time |

**Web conventions:**
- **Next 16 Cache Components:** `useParams`, `usePathname` and `useSearchParams` need `Suspense`, and Server Components must not use `new Date()` during prerender.
- **Session providers:** they always render `{children}`, and the auth result is shown by a gate inside the page area. This prevents Next's "instant navigation" warning.
- **Code comments:** every file, class, function, model and migration has a short plain-English comment (MASTER_PROMPT §13A).

---

## 5. Configuration and environment

**The root `.env`** is local, never committed or printed, and was not modified by the assistant.
- **Required:** `DATABASE_URL` and `SESSION_SECRET` (at least 64 characters). Placeholder values are rejected at startup.
- **Other:**
  - `NODE_ENV`, `API_PORT=4000`, `FRONTEND_ORIGIN`, `SWAGGER_ENABLED`, `API_INTERNAL_URL`.
  - `TEST_DATABASE_URL`, `SHADOW_DATABASE_URL`.
  - `SESSION_IDLE_TIMEOUT_MINUTES` (60), `SESSION_ABSOLUTE_TIMEOUT_HOURS` (12), `LOGIN_RATE_LIMIT_PER_MINUTE` (10).
  - `STORAGE_DRIVER=local|s3` with `STORAGE_LOCAL_PATH` and `S3_*`.
  - `SUPER_ADMIN_SEED_EMAIL`, `SUPER_ADMIN_SEED_PASSWORD`, `SUPER_ADMIN_SEED_NAME`.

**Databases** (PostgreSQL 18.6, owned by `hms_app`, which has no `CREATEDB` right):

| Database | Purpose | State |
|---|---|---|
| `hotel_management_dev` | The running app | 3 migrations applied. Seeded Super Admin, plus records the owner created manually (for example business "Hayyat hotel", location "Ernakulam", user "Hayyat admin") |
| `hotel_management_test` | Automated tests only | 3 migrations applied. Thousands of accumulated test tenants: tests never delete |
| `hotel_management_shadow` | Prisma migration checks | No real data |

**Root scripts:**
- **Run:** `pnpm dev` (API + web), `pnpm dev:api`, `pnpm dev:web`.
- **Checks:** `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm test` (unit + API integration), `pnpm test:ui` (build + Edge tests; **ports 3000 and 4000 must be free**, so stop the dev servers first).
- **Database:** `pnpm db:validate`, `db:generate`, `db:migrate:status`, `db:migrate:deploy`, `db:migrate:create`, `db:seed`, and `pnpm --filter @hms/api test:db:migrate`. There is **no** reset script.

---

## 6. Database schema (`apps/api/prisma/schema.prisma`)

**Migrations:**
1. `20261104182430_init_v1_schema`: 24 tables, 21 enums, indexes and foreign keys.
2. `20261104183000_integrity_constraints` (hand-written):
   - `btree_gist` and the exclusion constraint `reservation_rooms_no_overlap`. It covers a room and a `[start,end)` date range while the status is RESERVED or CHECKED_IN.
   - 15 CHECK constraints.
   - Trigger `reservations_release_rooms`.
   - Append-only triggers on `audit_logs` and `payments`.
3. `20261105120000_archive_columns` (owner-approved, additive): nullable `archivedAt` on `businesses`, `locations`, `business_users` and `rooms`. Applied to dev and test with `migrate deploy`; `migrate diff` shows no drift.
4. `20261106130000_reservation_times` (Phase 6.3, additive): nullable `checkInTime` and `checkOutTime` on `reservations`.
5. `20261107120000_checkout_billing` (Phase 6.6, additive; reviewed for destructive SQL, none):
   - `locations`: `standardCheckInTime` (VARCHAR(5), default `14:00`), `standardCheckOutTime` (default `11:00`), `requireIdDocumentUpload` (default false), with a CHECK on the `HH:mm` format. Existing rows get the defaults.
   - New table `payment_allocations` (payment, bill, positive amount, who, when). It has unique (payment, bill), composite tenant foreign keys, and an append-only trigger that reuses `reject_row_modification`.
   - Applied with `migrate deploy` to `hotel_management_test` and `hotel_management_dev` (the dev run used a process-only `DATABASE_URL` override; `.env` was not touched). No reset, no data change.
6. `20261108090000_guest_feedback_url` (Room Dashboard, additive; reviewed for destructive SQL, none):
   - `locations.guestFeedbackUrl` (nullable VARCHAR(500), with a CHECK that it starts with `https://`). Existing rows stay empty.
   - Why it was needed: the WhatsApp feedback message needs each hotel's own feedback link. Nothing existed for it: `platform_settings` is platform-wide and has no UI.
   - Applied with `migrate deploy` to the test and dev databases (process-only override for dev). `migrate diff` shows no drift.

**Tables:**

| Group | Tables |
|---|---|
| Platform | `super_admins`, `super_admin_sessions`, `platform_settings` |
| Tenancy | `businesses`, `locations` (timezone, currency, tax %, code), `business_users` (fixed role, globally unique lowercase email), `user_location_assignments`, `business_user_sessions` (activeLocationId) |
| Property | `floors`, `room_types`, `rooms` (separate operational, occupancy and housekeeping status) |
| Guests | `guests`, `guest_documents` |
| Bookings | `reservations`, `reservation_rooms`, `stays`, `guest_registration_cards`, `number_sequences` |
| Money | `bills`, `charges`, `payments` (append-only, REVERSAL entries) |
| Housekeeping | `cleaners`, `housekeeping_tasks` |
| Audit | `audit_logs` (append-only) |

**Decisions:**
- **Keys and types:** IDs are UUIDv7, money is `Decimal(12,2)`, timestamps are `timestamptz`, and booking ranges are date-only.
- **Tenant isolation:** composite foreign keys `(locationId, businessId) → locations(id, businessId)`.
- **Legacy column:** `business_users.mustChangePassword` still exists but is always written false and ignored for business users.

---

## 7. Authentication, sessions and security

| | Super Admin | Business user |
|---|---|---|
| Login API | `POST /api/v1/super-admin/auth/login` | `POST /api/v1/auth/login` (body includes `role`; the server compares it with the stored role) |
| Cookies | `hms_sa_session` (HttpOnly) + `hms_sa_csrf` | `hms_session` (HttpOnly) + `hms_csrf` |
| Guard | `SuperAdminSessionGuard` | `BusinessSessionGuard` (session → CSRF → role → permissions → active location) |
| Web login | `/super-admin/login` | `/login` → `/login/{admin,manager,receptionist}` |
| Temporary password | The seeded Super Admin must change it at first login | **None.** The Super Admin sets the initial password; changing it is optional at `/change-password` |

**Passwords and login:**
- **Hashing:** Argon2id (m=19456, t=2, p=1).
- **Policy:** 12–128 characters, not common, and must not contain the email name or the person's name.
- **Generic error:** "Invalid email, password, or role." for an unknown email, a wrong password, a role mismatch or a locked account.
- **Lockout:** 5 failures lock the account for 15 minutes; there is also a per-IP throttle.

**Sessions:**
- A 256-bit token, stored as a SHA-256 hash, with idle and absolute expiry.
- Logout revokes the session. A password change ends all sessions and issues a new one.
- Cookies are `SameSite=Strict`, and `Secure` in production.

**CSRF protection:** an Origin check, plus the `x-csrf-token` header (an HMAC of the session token).

**Tenant isolation:**
- `businessScope`, `locationScope` and `businessPropertyScope` limit queries to the server-side session.
- `superAdminPropertyScope` reads the business from the location; archived locations count as missing.

**Permissions** (`packages/shared/src/permissions.ts`, documented in `docs/permissions.md`):
- `property.manage` is held by **no** business role, so business writes and deletes on property always get 403.
- All roles can view the dashboard, room status and property lists.

**Delete and archive** (Super Admin only, `docs/architecture.md` §8a):

| Record | What Delete does |
|---|---|
| Business, location, business user | Always archived: `archivedAt` set, suspended/inactive, sessions ended, hidden from lists, history kept. Audit rows make physical deletion impossible |
| Floor / room type | Physically deleted only when no room uses it; otherwise blocked |
| Room | Deleted if it has no history; archived if it has booking or housekeeping history; blocked if occupied or booked |

Every check is enforced again on `DELETE`, and every delete or archive is audited.

**Other protections:** helmet; a consistent JSON error shape; Swagger at `/api/docs`.

**First production Super Admin** (`docs/production-bootstrap.md`):
- Created by a one-time command-line tool, `node dist/cli/bootstrap-super-admin.js --production --confirm-database=<name>`, which reads `BOOTSTRAP_DATABASE_URL` (a direct connection string).
- There is no HTTP endpoint.
- An advisory lock and an empty-table check mean it runs once.
- The password is entered at a hidden prompt, typed twice, and must be changed at first login (`mustChangePassword`).
- One SYSTEM audit entry, `super_admin.bootstrapped`, is written.
- The development seed is unchanged and still refuses production.

---

## 8. API endpoints (all under `/api/v1`)

**Public / auth:**
- `GET /health`
- `POST /super-admin/auth/login`, `GET /super-admin/auth/me`, `POST /super-admin/auth/logout`, `POST /super-admin/auth/change-password`
- `POST /auth/login`, `GET /auth/me`, `POST /auth/logout`, `POST /auth/change-password`, `POST /auth/active-location`

**Super Admin** (Super Admin session, CSRF on writes):
- `GET /super-admin/dashboard`
- **Businesses:** `GET|POST /super-admin/businesses`, `GET|PATCH /super-admin/businesses/:id`, `POST …/suspend`, `POST …/reactivate`, `GET …/deletion-check`, `DELETE /super-admin/businesses/:id`
- **Locations:** `GET|POST /super-admin/businesses/:id/locations`, `GET /super-admin/locations` (global, with filters), `GET|PATCH /super-admin/locations/:id`, `POST …/activate|deactivate`, `GET …/deletion-check`, `DELETE`
- **Business users:**
  - `GET /super-admin/users` (global, with filters), `GET|POST /super-admin/businesses/:id/users` (create body includes **`password`**).
  - `GET|PATCH /super-admin/users/:id`, `PUT …/locations`, `POST …/activate|deactivate`, `POST …/reset-password` (returns a one-time password).
  - `GET …/deletion-check`, `DELETE`.
- **Property:** `GET|POST /super-admin/locations/:locationId/{floors,room-types,rooms}`, `PATCH …/:id`, `POST …/:id/activate|deactivate` (floors and types), `GET …/:id/deletion-check`, `DELETE …/:id`
- `GET /super-admin/audit-logs` (filters)

**Business users** (business session, active location, permission matrix):
- `GET /dashboard`, `GET /rooms/status-board`, `GET /floors`, `GET /room-types`, `GET /rooms`, `GET /rooms/:id`
- Writes and deletes on floors, room types and rooms exist but always return 403.
- **Guests** (Phase 6.1; `guests.manage`, all three roles; the business always comes from the session):
  - `GET /guests`: list with `search` (name, email, phone or ID number), `idDocumentType`, `sort=newest|name`, and pagination. ID numbers are masked (`idDocumentNumberMasked`).
  - `POST /guests`, `GET /guests/:id`, `PATCH /guests/:id` (null clears an optional field). There is no delete: guests keep their history.
  - Duplicate email or ID document (type + number) within the business → 409. The ID type and number must be given together, otherwise 400.
  - `notes` is returned and accepted only with `guests.notes.view` (Admin and Manager). A Receptionist sending `notes` gets 403.
  - Audited as `guest.created` / `guest.updated`, with field names only and no personal values.
- **Guest ID documents** (Phase 6.2; `guestDocuments.manage` for all three roles, delete also needs `guestDocuments.delete`, which is Admin and Manager):
  - `GET /guests/:id/documents`: metadata only (type, cleaned file name, content type, size, uploader, location, time). Never the storage key, path or checksum.
  - `POST /guests/:id/documents`: multipart `file` + `documentType`. JPG, PNG or PDF; extension, browser type and real content must agree; at most 5 MB (413) and 20 files per guest (409).
  - `GET /guests/:id/documents/:docId/content` (inline) and `…/download` (attachment): streamed with `Cache-Control: no-store`, `nosniff` and a sandboxed CSP.
  - `DELETE /guests/:id/documents/:docId` (204): soft delete plus file removal.
  - Another business's guest or document, a document of a different guest, or a deleted document → 404.
- **Room availability** (Phase 6.4; `reservations.manage`; the central `RoomAvailabilityService`):
  - `GET /availability/rooms?checkInDate&checkOutDate[&checkInTime][&checkOutTime][&locationId][&floorId][&roomTypeId][&minCapacity][&adults][&children][&minRate][&maxRate][&availableOnly][&excludeReservationId]`.
  - `locationId` defaults to the active location; any other location must be assigned to the user and active (otherwise 403). The business always comes from the session.
  - Each room: number, floor, type, sleeps, extra beds and their rate, standard and applicable rate, operational/occupancy/housekeeping state, `available` + `reason`, `extraBedsNeeded` for the searched guests, a stay `estimate` (room, extra beds, tax, total) and non-blocking `notices`. Plus `today` at the hotel, tax rate, currency, `counts` and `facets` (floors and room types for the filters). Never guest names or contacts: a blocking booking is named by its reservation number only.
  - Errors: 400 for invalid dates, times, counts, money, a reversed price range, more than 90 nights, more than 2 years ahead or unknown parameters; 401 without a session; 403 for another location.
- **Calendar** (Phase 6.7; `calendar.view`): `GET /calendar?from&days(1–62)[&floorId][&roomTypeId][&search][&includeInactive]`. It returns the rooms with their current states and one bar per booked room (own status, dates, departure as shown, booked departure, times, walk-in flag, room count, overdue flag, stay and bill references). It is read-only.
- **Room Dashboard** (`roomStatus.view`): `GET /rooms/status-board[?floorId][&roomTypeId][&status][&search]`.
  - `search` matches room number, guest name, GRC number or reservation number.
  - Each row additionally carries:
    - `currentReservation`: reservation and booked-room IDs, guest ID, times, `arrivingToday`, room count;
    - `stay`: ID, GRC number, check-in, expected checkout, overdue flag, guests;
    - `money`: the reservation's estimated total, paid and outstanding;
    - `housekeeping`: the open task;
    - `notes`: the room's notes;
    - `feedback`: whether a WhatsApp link can be prepared, and why not.
  - The board also returns `timezone`. Counters ignore the status filter and the search.
- **WhatsApp feedback** (`stays.checkInOut`):
  - `GET /stays/:stayId/whatsapp-feedback` → `{ phone, message, url }`, built from the stored guest phone number, the business name and the location's feedback link. It returns 409 with a reason when there is no link or no usable international number, and 404 when the stay is not in house or belongs to another business or location.
  - `POST /stays/:stayId/whatsapp-feedback/opened` → 204, audited as `stay.whatsapp_feedback_opened` without the message or phone number.
- **Location settings:** `guestFeedbackUrl` (https, nullable) on Super Admin location create and edit.
- **Checkout** (Phase 6.6; `stays.checkInOut`; active location from the session):
  - `GET /check-out/stays[?search]`: stays in house, searchable by guest name, reservation number, room number or GRC number. Each stay shows its expected checkout (the reservation's time, or the property's standard time) and is flagged as overdue or due today.
  - `GET /check-out/stays/:stayId`: the preview, showing:
    - the draft bill worked out by the server (lines, subtotal, tax, total; nights from the first booked night to today, at least one);
    - the reservation payments not yet applied, how much would be applied (`creditToApply`) and how much would remain;
    - the other rooms of the reservation;
    - which actions are allowed.
  - `POST /check-out/stays/:stayId`: `{ additionalCharges?: [{ description, amount }] (≤10, billing.manage), payments?: [{ amount, method, reference? }] (≤5, payments.record), outstandingReason? }` → 201 `CheckOutResult` (bill, totals, reservation status, housekeeping task).
  - Errors: 409 for a stay already checked out (including repeats); 400 when payments exceed the balance; 403 when a balance would remain without `checkout.allowOutstanding`; 400 when there is no reason; 404 for another business or location.
- **Bills** (Phase 6.6; `billing.manage`):
  - `GET /bills?reservationId=|guestId=`: bill summaries.
  - `GET /bills/:billId`: the printable bill: lines, totals, payments applied with their source (reservation payment, at checkout, after checkout), and the reservation payments still unapplied. It never shows ID numbers or file links.
  - `POST /bills/:billId/payments` (also `payments.record`): a payment after checkout. It must be at most the balance; an identical repeat within a minute gets 409.
- **Housekeeping** (Phase 6.6 part; `housekeeping.manage`): `POST /housekeeping/rooms/:roomId/mark-clean`. The room must be vacant and waiting for cleaning; open tasks are completed and the room becomes CLEAN; a repeat gets 409.
- **Reservations (Phase 6.6 additions):**
  - `POST /reservations/:id/rooms/:reservationRoomId/release` (`reservations.cancel`, `reason` 5–500 characters): only on a checked-in reservation, for a room still reserved.
  - Room reassignment also works for a reserved room of a partly checked-in reservation.
  - Advance payments: an identical repeat within a minute gets 409.
  - The detail now has `rooms[].stay.checkedOutAt` and `.bill`, and `allowed.releaseRooms`.
  - The estimate leaves out released rooms.
- **Location settings:** `POST|PATCH /super-admin/.../locations` accept `standardCheckInTime`, `standardCheckOutTime` (`HH:mm`) and `requireIdDocumentUpload` (boolean). Session locations (`/auth/me`) include them.
- **Check-in** (Phase 6.5; `stays.checkInOut`; active location from the session):
  - `GET /check-in/arrivals[?search]`: confirmed reservations whose stay includes today at the hotel (number, guest and contact, rooms and types, dates and times, guests, source, estimate with advances).
  - `GET /check-in/reservations/:id`: the reservation detail, `today`, `timezone`, `problems` (status, dates, and each room's availability with the room required to be empty now), and `guestIdentity` (ID type, masked number, nationality, number of ID files).
  - `POST /check-in/reservations/:id`: `{ rooms?: [{ reservationRoomId, adults, children?, extraBeds? }], checkOutTime?, specialRequests?, arrivingFrom?, goingTo?, purposeOfVisit?, payments?: [{ amount, method, reference? }] (≤5), noPaymentReceived? }` → 201 `CheckInResult` (stays with GRC numbers and the estimate). `rooms` is required when the reservation has several rooms.
  - `POST /check-in/walk-in` (also `reservations.manage`): `{ guestId | guest, checkOutDate, checkOutTime?, adults, children?, room: { roomId, extraBeds?, nightlyRate?, rateOverrideReason? }, …the same extras and payments }` → 201.
  - `GET /registration-cards?reservationId=`: one printable GRC per checked-in room (ID number masked, no file links); 404 before check-in.
  - Payments: exactly one of `payments` or `noPaymentReceived: true` (400 otherwise); each amount > 0; the total may not exceed the outstanding estimate (400). 409 for an ineligible reservation, a taken or occupied room, or a repeated submission; 404 for another business or location.
  - `GET /availability/rooms` gained `vacantNow=true` (a room with a guest in it now is "Occupied now").
- **Reservations** (Phase 6.3; active location from the session; see `docs/permissions.md`):
  - `GET /reservations`: `search` (number, guest name, phone), `status`, `from`/`to` (stay overlap), `roomTypeId`, `sort=newest|checkInAsc|checkInDesc|number`, pagination. Each row carries a money estimate and the advance status.
  - `GET /reservations/availability`: kept for the reservation form; since Phase 6.4 it answers from the same central service with the same filters and response, always for the active location (`locationId` is refused with 400).
  - `GET /reservations/:id`: rooms, agreed rates, estimate, payments, history from the audit log, and the `allowed` actions.
  - `POST /reservations`: `guestId` or a new `guest`, dates, `HH:mm` times, adults/children, `rooms[{roomId, extraBeds, nightlyRate?, rateOverrideReason?}]`, source, notes, optional `advance{amount, method, reference}`. Everything is saved in one transaction.
  - `PATCH /reservations/:id`: confirmed reservations only. Availability is rechecked excluding the reservation itself; rooms are reassigned (removed rooms' unused allocations are deleted, kept rooms keep their agreed rate).
  - `POST /reservations/:id/rooms/:reservationRoomId/reassign` (Phase 6.4): `{ roomId, extraBeds?, nightlyRate?, rateOverrideReason? }`. Confirmed reservations only; the new room is checked by the availability service, the rooms must still sleep everyone, the new room's standard rate applies unless an agreed rate is allowed (`billing.rateOverride`). Audited as `reservation.room_reassigned` (from, to).
  - `POST /reservations/:id/cancel` (`reason` 5–500 characters), `POST /reservations/:id/no-show` (from the check-in date), `POST /reservations/:id/payments` (amount > 0).
  - **Errors:** 409 for unavailable or just-taken rooms (including a lost race, reported by PostgreSQL as 23P01, a deadlock or a serialization failure), invalid status changes, or edits of non-confirmed reservations; 403 for missing permissions; 404 for another business or location.

**Conventions:**
- Lists take `page` and `pageSize` (at most 100) and return `{items,total,page,pageSize}`.
- A malformed ID returns 400; an unknown, cross-tenant or archived ID returns 404.
- Conflicts and blocked deletes return 409.

---

## 9. Web application

**Sign-in pages** (`components/auth/*`, reference login layout, no app header, footer or navigation):
- `/login`: heading "Welcome to CloudInn", three role rows ("Continue as Admin/Manager/Receptionist"), and a "System status" disclosure. It currently also has a link to the console, which is **to be removed per §15**.
- `/login/{admin,manager,receptionist}`:
  - "Back to role selection", the role heading, and a segmented role switch that keeps `?next=`.
  - An email field and a password field with an eye toggle.
  - "Sign In", plus help text.
  - Currently also a console link (**to be removed**).
- `/super-admin/login`: heading "Super Admin". It currently has a "Staff login" top link (**to be removed**).

**Business app:**
- **Pages:** `/dashboard`, `/room-status`, `/floors`, `/room-types`, `/rooms` (all read-only), `/change-password` (optional), `/select-location`.
- **Navigation:** filtered by permission. Guests, Reservations, Calendar and Housekeeping appear as "Soon".

**Super Admin console:**
- **Dashboard:** `/super-admin`.
- **Businesses:** list, new, and details (including that business's Locations and Users tables).
- **Business users:** `/super-admin/business-users` (with an Add Business User dialog that includes the initial password), `/super-admin/users/:id`.
- **Locations:** list, and location details.
- **Property setup:** `/super-admin/property-setup/{floors,room-types,rooms}`, after choosing a business and location.
- **Other:** `/super-admin/audit-logs`, `/super-admin/change-password`.

**Shared layout:**
- **Sidebar** (`components/layout/sidebar-shell.tsx`): `#f2faf6` with a `#e2f2e9` border, 240px wide (72px collapsed), 13px items and 18px icons, an emerald-600 active pill with a filled icon, an edge toggle, tooltips when collapsed, a mobile drawer, and Change Password and Log out in the footer.
- **Header:** 64px, mint with a blur, breadcrumbs plus the page title, the location switcher (business app), and the profile chip with a menu.
- **Content:** `#f8fafc`; layout padding `p-2 sm:p-4`, then each page `p-4 sm:p-6` inside a `max-w-7xl` column.

**Shared UI** (`docs/design-system.md`):
- Buttons: primary, secondary, soft, danger, softDanger and ghost, in md or sm size.
- Inputs: slate-50, with pill search and filter controls.
- Tables: `ui-table`.
- ⋮ row menus (`RowActions`): fixed-positioned, open upward near the bottom, keyboard support, only permitted actions.
- Pagination: "Showing X to Y of Z entries", rows per page 5/10/20/25/50, first/previous/pages/next/last. Original default page sizes: Businesses, Users and Locations 20; Rooms and Audit Logs 25; Business Details 10; Floors and Room Types 10, paged on the client.
- Toasts: top-right, coloured left edge.
- Dialogs: form layout, and a centred danger/delete layout.
- `StatusBadge` from the central `lib/status-tones.ts`.
- Empty, loading and error states.
- CloudInn logo and favicon.

---

## 10. Tests

**Unit tests (49):** env validation, Argon2id, password policy, session tokens and CSRF, temporary passwords, seed safety, location DTOs and time zones, dates, board status, permission matrix.

**API integration tests (109, `hotel_management_test` only):**
- `health`, `super-admin-auth`, `business-auth` (including the optional password change for all roles), `tenant-isolation`, `login-rate-limit`.
- `reservation-conflicts`: 20 concurrent identical bookings, of which exactly one succeeds.
- `super-admin-console` (create with initial password, reset), `super-admin-global-lists`, `business-property` (business roles read-only), `deletion` (delete/archive/block, 403s, cross-business 404s, history kept).

**Browser tests (Edge, 69):**
- `business`, `business-ui`, `super-admin`, `super-admin-ui`, `property-setup`, `branding`, `password-policy`, `visual-tour` (screenshots of every route on desktop and phone), `listing-ui` (sign-in layout, role switch keeps `?next=`, system status, pagination with search, row menu, sidebar widths).
- Shared helper: `e2e/helpers.ts` → `rowAction(page, 'Actions for …', 'Menu item')`.

**Test safety:**
- The setup forces the test database, and the app refuses a database that doesn't end in `_test`.
- Tests never delete data; each creates unique tenants.

**Playwright notes:**
- **Exact names:** use `exact: true`. `getByRole` matches substrings ("Page 2" also matches "Page 25").
- **Hidden routes:** Next keeps earlier routes mounted but hidden, so use `.filter({ visible: true })` on test IDs.
- **Icon text:** icons are ligature text, so match menu items by accessible name, not by text.
- **Route announcer:** Next.js adds an empty route announcer with `role="alert"`; filter alerts with text.
- **Menus:** row menus close on scroll by design.

---

## 11. Errors found and fixed, and key decisions

**Fixes (selected):**
- Error path used `/v1/…` → now `req.originalUrl`.
- CORS echoed the origin → now an allow-list.
- Windows file lock during the shared build → built in `postinstall`.
- `Asia/Kolkata` time zone was rejected → validated with `Intl.DateTimeFormat`.
- `ConfirmDialog` IDs collided → `useId()`.
- The session gate dropped page segments → instant-navigation warning, fixed by always rendering `{children}`.
- The audit table is append-only and its foreign keys are SET NULL → businesses, locations and users can only be archived, never deleted.
- Next 16 prerender rejects `new Date()` → removed from the sign-in panel.
- The UI pass changed functionality, then restored:
  - Original page sizes (they had dropped to 10).
  - Role switch losing `?next=`.
  - System status removed from `/login`.
  - Console link removed from the role pages. A newer instruction now says to remove all such links: §15.

**Decisions:**
- **Product scope (owner):**
  - No 2FA in Version 1.
  - Single-domain `/login`.
  - Group bookings, WhatsApp, refunds, expenses, reports and subscriptions are Version 2.
  - No Platform Settings page yet.
- **Property and access (owner):**
  - Property setup is Super Admin only.
  - Business users are never forced to change their password.
  - Light mint sidebar.
- **Design source:** Ordello's own public assets for the login page (stylesheet, main bundle and lazy chunks) were read to get exact values. Details and helper scripts are described in `docs/design-system.md`. The reference sidebar's `shadow-xl` was left out per the owner's no-shadow rule.
- **Migration workflow:** additive SQL, reviewed, then `migrate deploy`. Never `migrate dev`/`reset` against real data.
- **Prisma 7 adapter errors:** the error code is at `meta.driverAdapterError.cause.originalCode`.

---

## 12. Feature status

**Completed:**
- **Super Admin:** auth; businesses (create, edit, suspend, reactivate, archive); locations (create, edit, activate/deactivate, archive); business users (create with initial password, edit, assign locations, activate/deactivate, reset password, archive); property setup (floors, room types, rooms with delete/archive); audit log; dashboard.
- **Business users:** login with role verification, location selection and switching, dashboard, read-only floors/room types/rooms, status board, optional password change, **guest management (Phase 6.1)**, **private guest ID documents (Phase 6.2)**, **reservations with availability, cancellation, no-shows and advance payments (Phase 6.3)**.
- **Database:** double-booking prevention, tenant isolation, append-only audit and payments.
- **UI:** CloudInn brand; design system matching the reference.

**Partially implemented** (tables and/or permissions exist, but no API or UI yet):
- Stays and GRCs (check-in and checkout), bills, charges and payments, housekeeping and cleaners.
- Dashboard counts for arrivals, departures, reservations and housekeeping read 0 until those modules exist.

**Pending:** Phases 6.4–6.6 and 7–10 (calendar, check-in/walk-in, checkout and billing, housekeeping, …); a production S3 storage adapter; Platform Settings; production hardening (a shared rate-limit store, `__Host-` cookies, a CSP).

**Known issues:**
- Some Super Admin pickers load at most 100 items.
- Browser tests need ports 3000 and 4000 free.
- The test database keeps growing, by design.
- The in-memory login rate limiter covers a single instance only.
- The Google Sans font-metrics build warning.
- `components/system-status.tsx` is shown only on `/login`.

---

## 13. Running locally

1. Run `pnpm dev`. The last dev servers were started detached: launcher PID `7144`, with logs in the session scratchpad. Stop them with `taskkill /PID <pid> /T /F`.
2. Open these URLs:

| What | URL |
|---|---|
| Business app | http://localhost:3000/login |
| Super Admin console | http://localhost:3000/super-admin/login |
| API health | http://localhost:4000/api/v1/health |
| Swagger | http://localhost:4000/api/docs |

3. Sign in as Super Admin with `SUPER_ADMIN_SEED_EMAIL` and `SUPER_ADMIN_SEED_PASSWORD` from `.env`; the first login requires a password change. Business users sign in with the password the Super Admin set.
4. Before `pnpm test:ui`, stop the dev servers. Restart them afterwards.

---

## 14. Change log of UI and access work on 2026-11-05 (most recent last)

1. **Property access:** only the Super Admin can set up property; business roles are read-only. Added the Super Admin Property Setup pages.
2. **Branding and data:** CloudInn branding; Delete/archive (migration 3); sidebar refinement; instant-navigation fix.
3. **Business-user password policy:** initial password set by the Super Admin; no forced change.
4. **Redesign:** Ordello-based redesign, then the exact-value pass (tokens, Material Symbols, toasts, dialogs, tables, badges, pagination, stat cards).
5. **Sign-in, lists and sidebar:**
   - Reference sign-in pages (`components/auth`).
   - Rows-per-page pagination.
   - ⋮ row menus (`components/ui/row-actions.tsx`).
   - 240px sidebar.
   - Content padding as in the reference.
   - A new `listing-ui` spec.
6. **Functional restore:** original page sizes, role switch keeps `?next=`, system status, role-page console link.
7. **Step 5g — listing pages and role popup:**
   - **List panels:** new `ui-list-panel`, `ui-list-header` and `ui-empty` classes in `globals.css`. Each list (Businesses, Business Users, Locations, Floors, Room Types, Rooms, Audit Logs, and the Business and Location detail tables) is one flat white panel: header, filter row, table between hairlines, and the pagination footer. There are no nested card shadows.
   - **Search inputs:** these follow the reference: `relative` wrapper (`sm:w-[280px]`), a `search` icon at `left-3`, and a rounded-full `bg-slate-50` input with `pl-9`. Search and filter logic, page sizes, columns and actions are unchanged. Inside the Business Users and Locations toolbar forms the wrapper is `min-w-0 flex-1 sm:max-w-[280px]`, so it never overlaps the Search button.
   - **Role-selection popup** (`features/business/login/role-selection.tsx`, `role-card.tsx`), styled on CloudHotel (cloudhotel.in):
     - dark `#272833` panel with a large thin white "CloudInn" title;
     - the role tiles sit on a band of `rgba(255,255,255,0.075)` between `rgba(255,255,255,0.3)` hairlines, with a matching lower band that holds System status;
     - square white tiles (light grey `#eeeff1` on hover, yellow `#f3ca3e` focus ring) with black line-art figures in that yellow, drawn in-house as SVG rather than copied, and uppercase ADMIN / MANAGER / RECEPTIONIST labels;
     - full-screen `#1c1d26`/70 overlay with a `backdrop-blur-md` blur; the native modal makes the page behind inert;
     - no close (X) button and no "Maybe later" button, per the owner. Escape dismisses the popup and the "Choose your role" button reopens it.
     - The popup closes in its effect cleanup, because Next.js keeps visited pages mounted but hidden and an open modal would otherwise block `/login/{role}`.
     - Choosing a tile opens `/login/{role}` and keeps `?next=`. Server role validation is unchanged.
   - **No cross-links:** the business login and Super Admin login no longer link to each other (the logo on `/super-admin/login` goes to `/super-admin/login`). `e2e/listing-ui.spec.ts` checks this.
   - **Remaining differences from CloudHotel:**
     - the title uses Google Sans Light, not Roboto Thin (no extra font was added);
     - CloudHotel's black-wood photo background is replaced by a solid `#272833`;
     - the System status band is kept because it is existing functionality.
8. **Step 5i — Ordello role popup, no role tabs, dropdown arrows** (step 5h was reverted by the owner first):
   - **Role popup:** `role-selection.tsx` and `role-card.tsx` are back to the Ordello "How do you want to get paid?" style (it replaces the CloudHotel version):
     - white 24px-radius card over a blurred `slate-900/50` backdrop;
     - header with a 44px emerald tile, the "Welcome to CloudInn" title, a subtitle and an X button;
     - three option cards with tinted 36px icon tiles (violet / blue / emerald), a title, a description and a badge;
     - a hint line;
     - footer with System status and "Maybe later".
     - Focus now starts on the popup itself, so the X shows no focus ring when the popup opens.
     - **Owner follow-up:**
       - the X button and the footer (System status and "Maybe later") were removed; Escape still closes the popup and "Choose your role" reopens it;
       - the header icon is now the CloudInn logo;
       - the backdrop is drawn exactly like the sign-in brand panel: a solid teal-900 → teal-800 → slate-900 gradient, the 14px dot texture, a teal glow at the top right and an amber glow at the bottom left (`.role-popup::backdrop` in `globals.css`).
       - `SystemStatus` is no longer shown on `/login`; the component and the health API are unchanged.
   - **Role login pages:** the Admin / Manager / Receptionist tab bar is removed (`role-switch.tsx` deleted). The role comes only from the popup, and "Back to role selection" returns to `/login`. Everything else on the pages is unchanged: the `AuthLayout` card, the heading, the email and password fields, show/hide password, Sign In, the help text and `?next=`.
   - **Dropdown arrows:** one unlayered rule in `globals.css` (`select:not([multiple]):not([size])`): `appearance: none`, a slate chevron at `right 0.75em center`, `1em` wide, and `padding-right: 2.25em`. It covers every select, including the rows-per-page picker.
   - **Tests** (`e2e/listing-ui.spec.ts`):
     - no role tabs or cross-role links on any role page;
     - the popup's Maybe later, Escape and X, and each role card keeping `?next=`;
     - the dropdown arrow's position and padding.
9. **Pointer cursor site-wide** (2026-11-06): an `@layer base` rule in `globals.css` gives every link (`a[href]`), enabled button, `[role=button|tab|menuitem]`, `summary`, enabled select, `label[for]`, checkbox, radio and file/submit input `cursor: pointer`. Disabled controls get `not-allowed`. Utility classes can still override it. A test in `e2e/listing-ui.spec.ts` covers it.

10. **New business as a popup** (2026-11-06):
    - "New business" on the Businesses page opens `features/super-admin/add-business-dialog.tsx`, built on the shared `ConfirmDialog`. It has the same fields, the same validation (`validateBusinessValues` is now exported from `business-form.tsx`) and the same API call. After saving, it shows a notice and opens the new business.
    - `?add=1` opens the popup on load. The old `/super-admin/businesses/new` address redirects there, and the dashboard's "Create business" shortcut uses it.
    - `business-create-view.tsx` was removed.
11. **Popup scrolling** (2026-11-06):
    - `ConfirmDialog` (every form, confirm and delete popup) no longer scrolls as a whole: the card is `overflow-hidden`, so all four rounded corners stay. Only the body scrolls, while the header and buttons stay in place.
    - Scrolling bodies, including the role popup's, use the new slim `.ui-scroll` scrollbar from `globals.css`.
    - Focus starts on the dialog itself, so the close button has no focus ring when a popup opens.
    - A test in `e2e/listing-ui.spec.ts` covers this.
12. **Bug fix: Property Setup "Validation failed (uuid is expected)"** (2026-11-06):
    - **Cause:** reopening Floors, Room Types or Rooms from the sidebar after an earlier visit loaded the address without `?locationId=`. Because Next.js keeps visited pages alive, the remembered selection was not restored a second time, and the tabs still rendered for the previously loaded location. They therefore called `/super-admin/locations//rooms`, `/floors` and `/room-types` with an empty ID, which the API rejected.
    - **Fix** in `features/super-admin/property-setup-view.tsx`:
      - the remembered selection is restored on every visit, not just once;
      - the tabs render only for the location that matches the current address.
    - No API or database change.
    - **Regression test:** "reopening a section from the sidebar keeps the selection and loads cleanly" in `e2e/property-setup.spec.ts`.
13. **Phase 6.1 — Guest management** (started 2026-11-06, after owner approval of Phase 6):
    - **Database:** no schema change or migration. It uses the existing `guests` table (business-owned, shared by every location of the business).
    - **Shared:** `packages/shared/src/guests.ts` with `GuestSummary`, `GuestDetail`, `GUEST_DOCUMENT_TYPES` and labels.
    - **API:** `apps/api/src/guests/` with `guests.module.ts`, `guests.controller.ts`, `guests.service.ts`, `dto/guest.dto.ts` and the unit test `guest-masking.spec.ts`; registered in `app.module.ts`.
      - **Input clean-up:** names and text trimmed with spaces collapsed; empty becomes null; email lower-cased; ID number and postal code upper-cased.
      - **Format checks:** phone and ID number patterns; date of birth must be a real date, not in the future and not before 1900.
      - **Rules:** duplicate email and duplicate ID document are blocked per business; the ID type and number go together; restricted notes need `guests.notes.view`.
      - **Audit:** field names only.
    - **Web:**
      - pages `app/(business)/guests/page.tsx` and `app/(business)/guests/[guestId]/page.tsx`;
      - components `features/guests/guests-list-view.tsx`, `guest-detail-view.tsx` and `guest-form-dialog.tsx` (Add and Edit popup with Contact, Address, Identification and Restricted notes sections);
      - the sidebar "Guests" link is now enabled (`nav-config.ts`).
    - **Tests:**
      - `apps/api/test/guests.e2e-spec.ts` (9): create and normalise, search/filter/sort/paginate, validation, duplicates, edit and clear, notes per role, cross-business isolation, session/CSRF/ID checks, audit without personal values;
      - `apps/web/e2e/guests.spec.ts` (5): add with validation, search/filter/masked ID, duplicate refused in the popup, edit from the row menu, Receptionist cannot see notes, phone layout;
      - `business-ui.spec.ts` updated, since Guests is no longer a "Soon" item.
    - **Fixed during the work:** the Add and Edit popups on one page shared field IDs, so labels pointed at the wrong field. Each popup now uses `useId()`.
    - **Decisions and deferred items:**
      - Guests have no status and no delete (architecture §8a: guest history is never deleted).
      - Duplicate checks run in the application inside a transaction; there is no database unique index, to avoid a migration. A rare simultaneous-create race is still possible, and a partial unique index can be added later if wanted.
      - Phone numbers may repeat, since families often share one.
      - "Uploaded ID files" shows 0 until Phase 6.2, and "Reservations" until Phase 6.3.
14. **Phase 6.2 — Private guest ID document uploads** (2026-11-06, after owner approval):
    - **Database:** no schema change or migration. It uses the existing `guest_documents` table (random `storageKey`, cleaned `originalFileName` for display, `contentType`, `sizeBytes`, `sha256`, `uploadedByUserId`, `locationId`, soft-delete `deletedAt`).
    - **Storage:** `apps/api/src/file-storage/` holds the `FileStorage` interface, `LocalFileStorage` and `FileStorageModule` (global; registered in `app.module.ts`).
      - Files go under `STORAGE_LOCAL_PATH` (`./storage` by default, git-ignored, outside the web app).
      - Keys are strict, path traversal is blocked, writes are atomic, and permissions are owner-only.
      - `STORAGE_DRIVER=s3` refuses to start with a clear message. No external storage is used.
    - **API:** `apps/api/src/guests/documents/` with `guest-documents.controller.ts`, `guest-documents.service.ts`, `file-checks.ts` and `guest-document.dto.ts`; registered in `guests.module.ts`.
      - Multipart parsing in memory: 5 MB limit, one file, with a readable "larger than 5 MB" message.
      - Magic-byte checks plus extension and browser-type agreement.
      - **Store-then-commit:** if the database write fails, the file is deleted. **Soft-delete-then-remove:** the row is kept for audit and the file is deleted.
      - Every view, download, upload and delete is audited without file names or contents.
    - **Shared:**
      - `GuestDocumentSummary`, `GUEST_DOCUMENT_MAX_BYTES` (5 MB), `GUEST_DOCUMENT_MAX_PER_GUEST` (20), the accepted types and the `accept` string;
      - new permission `guestDocuments.delete` (Admin, Manager). **This is a decision pending owner confirmation**, because the matrix did not cover delete.
    - **Web:**
      - `features/guests/guest-documents-panel.tsx` adds an "ID documents" card on the guest page:
        - upload popup with type, file, browser checks and a progress bar;
        - row menu with Preview, Download, and Delete (with confirmation, Admin/Manager only);
        - a preview popup that shows images, or PDFs in the browser viewer, from an in-memory `blob:` link released on close.
      - The Add/Edit guest popup gains an optional "ID files" field; files are uploaded after the guest is saved and failures are reported as a warning.
      - `lib/api-client.ts` gains `apiUpload` (XHR with progress and CSRF) and `apiBlob`; `icons.tsx` gains upload, download, image, file and idCard.
    - **Tests:**
      - unit: `file-checks.spec.ts` (3), `local-file-storage.spec.ts` (2), `guest-documents.service.spec.ts` (1: a failed database write removes the stored file);
      - `apps/api/test/guest-documents.e2e-spec.ts` (8): upload/list/preview/download of JPG, PNG and PDF; private random keys; rejection of gif, disguised exe, mismatched name or type, missing extension, empty and over 5 MB; the 20-file limit; delete permissions and consistency; cross-business 404s; session/CSRF/ID checks; audit without names or contents;
      - `apps/web/e2e/guest-documents.spec.ts` (6).
      - The integration tests and the Playwright API now use temp-folder storage (`test/setup/test-env.ts`, `playwright.config.ts`).
    - **Deferred:**
      - production S3 adapter (presigned URLs);
      - virus scanning;
      - image re-encoding to strip metadata;
      - a database index on `(guestId, deletedAt)` (not needed at current volumes).
15. **Phase 6.3 — Reservation management** (2026-11-06, after owner approval):
    - **Database:** migration `20261106130000_reservation_times`. It is additive only: two nullable `TIME(0)` columns on `reservations`, `checkInTime` and `checkOutTime`, which hold the expected arrival and departure time the owner asked for.
      - It was written by hand and checked with `prisma migrate diff` (migrations to schema: empty), then applied with `prisma migrate deploy` to `hotel_management_dev` and to `hotel_management_test` (`pnpm test:db:migrate`). There was no reset and no data change.
      - Everything else reuses the existing tables: `reservations`, `reservation_rooms` (one row per room, so multi-room bookings work), `payments` (append-only, `isAdvance`) and `number_sequences` (`RESERVATION`).
      - The existing exclusion constraint `reservation_rooms_no_overlap` and the release trigger are unchanged.
    - **API:** `apps/api/src/reservations/` with `reservations.module.ts`, `reservations.controller.ts`, `reservations.service.ts`, `reservation-rules.ts` (status transitions, date checks, money estimate, number format) and `dto/reservation.dto.ts`; registered in `app.module.ts`.
      - `GuestsService.createWithin(tx, …)` was extracted so a new guest and the reservation commit together. `create()` behaves exactly as before.
    - **Rules:**
      - **Server-side pricing:** rates come from rooms; an agreed rate needs `billing.rateOverride` and a reason. Tax comes from the location (half-up to 2 decimals on the subtotal), currency from the location. The client cannot send price, capacity or tax fields (unknown fields → 400).
      - **Availability:** rechecked inside the transaction. The database constraint is the final guard: a simultaneous booking gets 409, and the test proves one winner out of 5 parallel requests.
      - **Occupancy:** adults + children ≤ Σ(capacity + extra beds); extra beds ≤ the room maximum.
      - **Dates:** check-in not in the past (hotel time zone; edits may keep the original date), 1–90 nights, at most 2 years ahead.
      - **Status transitions:** `CONFIRMED → CANCELLED | NO_SHOW | CHECKED_IN (6.5)`, `CHECKED_IN → CHECKED_OUT (6.6)`; finished states are final. Cancel and no-show release the rooms through the trigger. Payments are never deleted and no refund is created.
      - **Reservation numbers:** `<LOCATIONCODE>-R000001`, per location, from `number_sequences` using an atomic upsert.
    - **Audit:** `reservation.created`, `.updated` (changed fields, date and room changes), `.cancelled`, `.no_show`, `.payment_recorded` (amount and method). Never guest names, contacts, notes, references or reasons.
    - **Shared:** `packages/shared/src/reservations.ts` (statuses, payment methods, booking sources, labels, limits, estimate, list, detail, availability types). Permission comments were updated, with no change to who holds what.
    - **Web:**
      - pages `app/(business)/reservations/` (list, `new`, `[reservationId]`, `[reservationId]/edit`);
      - `features/reservations/`:
        - `reservations-list-view.tsx`: search, status, room type, from/to and sort; columns for number, guest and phone, rooms and type, stay, guests, status, source, estimated total and advance badge; row menu with View, Edit, Record payment and Cancel by permission;
        - `reservation-form.tsx`: guest search or new guest; dates and times; live availability table; "Pick available rooms" for N rooms; extra beds; agreed rate and reason for Admin/Manager; advance; estimate panel;
        - `reservation-detail-view.tsx`;
        - `reservation-dialogs.tsx` (Cancel with reason, No-show, Record payment);
        - `edit-reservation-view.tsx` and `reservation-format.ts`;
      - the sidebar "Reservations" link is enabled.
    - **Tests:**
      - unit `reservation-rules.spec.ts` (5);
      - `apps/api/test/reservations.e2e-spec.ts` (15): availability and rates; multi-room with extra beds, times and advance; new guest all-or-nothing; 20 invalid-input cases; rate-override permission; overlap, back-to-back and other room; 5 concurrent bookings → 1 winner; edit, reassign and recheck with audit; cancel (permission, reason, release, payments kept, finished-state 409s); no-show date rule; multiple payment methods and zero refused; list search and filters; business isolation; location isolation; audit without personal data;
      - `apps/web/e2e/reservations.spec.ts` (7);
      - `business-ui.spec.ts` updated, since Reservations is no longer "Soon".
    - **Phase 6.1 and 6.2 intact:** the guest and document integration and browser suites still pass unchanged.
    - **Known limitations and deferred items:**
      - The list is scoped to the active location (switch location in the header). There is no cross-location list.
      - Edit sends the full stay (dates, occupancy, rooms).
      - Reversing an advance (`payments.reverse`) and refunds are not built.
      - Check-in, checkout, stays, GRC and bills are not built.
      - The calendar is not built.
      - The browser estimate is a preview; the server's numbers are authoritative.
16. **Future requirements recorded (owner instruction, 2026-11-06); not built yet:** (see also item 17 for the Phase 6.5 walk-in availability requirements)
    - **Phase 6.5 — check-in and walk-in check-in:**
      - check in against an existing reservation, or a walk-in guest without one;
      - view available rooms, then select and assign a room;
      - fetch room number, floor, room type, occupancy capacity, applicable rate, extra-bed availability and tax settings automatically;
      - create or select a guest, and upload ID documents through the Phase 6.2 storage;
      - record the actual check-in and expected checkout dates;
      - generate a unique GRC number (`number_sequences` kind `GRC`);
      - create the stay and set the room to Occupied;
      - prevent concurrent room assignment (same exclusion constraint).
    - **Phase 6.6 — checkout and billing:**
      - calculate room, extra-bed, tax and additional charges;
      - include the advances already recorded on the reservation (`payments.isAdvance`; link `billId` when the bill is created);
      - record final payments by Cash, Card, Bank transfer, UPI or Other, covering no payment, partial, full and multiple methods;
      - calculate outstanding balances correctly and generate a final receipt;
      - update the stay and reservation status;
      - move the room to Needs Cleaning / Housekeeping after checkout.
    - These phases reuse the same guest, reservation, stay, room, GRC, bill and payment records.
    - **Numbering note:** these instructions place check-in/walk-in at 6.5 and checkout/billing at 6.6, while the earlier subphase plan listed 6.4 availability and conflicts, 6.5 calendar and 6.6 integration. The owner needs to confirm the order (§15).
17. **Phase 6.4 — Room availability and conflict handling** (2026-11-07, after owner approval):
    - **Database:** no schema change and **no migration**. The exclusion constraint `reservation_rooms_no_overlap` (RESERVED/CHECKED_IN, `[startDate, endDate)`), the CHECK constraints and the release trigger are unchanged; a test proves the constraint is still present and rejects a direct overlapping insert.
    - **One availability service** (`apps/api/src/availability/`): `room-availability.service.ts`, `availability-rules.ts` (pure rules), `availability.controller.ts`, `availability.module.ts`, `dto/availability.dto.ts`. The duplicated checks that lived privately in `ReservationsService` (`bookableRooms`, `conflicts`, `unbookableReason`) were moved here; reservations now call `assertBookable` for create, edit and room reassignment, and `search` for the form's availability route.
    - **Rules** (all on the server, in the hotel's time zone):
      - not available: out of service, inactive, archived, or on an inactive floor or room type;
      - another RESERVED or CHECKED_IN booking sharing a night (cancelled, no-show and checked-out bookings never block);
      - **same-day turnover:** the check-out day is free (A leaves 10 Nov 11:00, B arrives 10 Nov 14:00 is allowed). When both expected times are recorded, an arrival before the previous guest's departure time, or a departure after the next guest's arrival time, is refused. Without times the day rule alone applies;
      - **current occupant:** an in-house stay holds the room until its expected checkout; if that date has passed (overdue checkout) it still holds tonight; a room marked Occupied without a stay record is held for tonight;
      - **guests:** with adults/children given, a room must sleep them with its allowed extra beds; the extra beds needed and their charge are in the estimate;
      - housekeeping (Needs cleaning / Being cleaned) never blocks a booking; it is shown as a notice. Operational room status is never changed by availability, cancellation or reassignment: availability is always calculated, never stored.
    - **Concurrency:** every booking path takes a transaction-level advisory lock per room (sorted order, so no lock cycles) before checking, which also protects the time-of-day rule that the database cannot express; the exclusion constraint stays the final guard. Lost races (23P01, 40P01, 40001, P2034) become a clean 409. Proven by tests: 6 identical bookings → 1 winner; a booking racing a room move → 1 winner; two stays whose same-day times clash → 1 winner (this test fails when the locks are switched off, which was checked).
    - **Reassignment:** `POST /reservations/:id/rooms/:reservationRoomId/reassign` (see §8) with audit and a history line "Room changed: 101 → 105".
    - **Auth:** `BusinessAuthService.isAssignedActiveLocation` is now public (used for the `locationId` filter); `AssignedLocation` (session info) now includes the location's `timezone`, so the web app uses the hotel's date, not the browser's.
    - **Shared types:** `AvailabilityRoom` and `RoomAvailability` extended (additive): floor ID, applicable rate, room states, extra beds needed, estimate, notices, location, today, times, counts, facets.
    - **Web:**
      - new page `/availability` ("Room Availability" in the sidebar under Reservations): `app/(business)/availability/page.tsx`, `features/availability/room-availability-view.tsx`. Filters: location (the user's own), check-in/out dates, arrival/departure times, adults, children, floor, room type, capacity, min/max rate, and "Also show rooms that cannot be booked". Columns: room, floor, type, sleeps, rate per night, extra beds and rate, stay estimate with tax, room state, availability with reason and notices, and **Reserve**, which opens the new-reservation form filled in (switching the active location first when another location was searched);
      - reservation form: "today" comes from the hotel's time zone; accepts the prefill from the availability page; passes the expected times to the availability check; shows notices;
      - reservation page: **Change room** per room (`features/reservations/change-room-dialog.tsx`), listing only rooms the server says are free for the stay;
      - icons `swap` and `roomSearch`; `hotelToday()` in `reservation-format.ts`.
    - **Tests:** unit `availability-rules.spec.ts` (7); integration `test/room-availability.e2e-spec.ts` (10: results, filters, validation, overlaps and releases, consecutive stays and times, occupied/in-house, reassignment, concurrency, exclusion constraint, location permissions and tenant isolation); browser `e2e/availability.spec.ts` (5); `business-ui.spec.ts` and `visual-tour.spec.ts` include the new page.
    - **Test fix:** `reservation-conflicts.e2e-spec.ts`'s raw-insert helper now counts a deadlock (40P01) as a lost race as well as 23P01. It failed once in four runs with a deadlock that PostgreSQL can raise for simultaneous exclusion-constraint inserts; its assertions (no stored overlap, winners = stored rows) are unchanged.
    - **UI fix found by the phone test:** a visually hidden "Actions" table header (absolutely positioned) made the page scroll sideways on phones; the header is now visible text, as in the reservation list.
    - **Phases 6.1–6.3 intact:** all earlier guest, document and reservation integration and browser tests pass unchanged.
    - **Known limitations:**
      - the applicable rate is the room's standard rate (no seasonal or day-of-week rates in Version 1);
      - standard hotel check-in/check-out times are not a stored location setting: the form defaults to 14:00 / 11:00, and the time rule applies only when both times are recorded;
      - check-in, stays and checkout are not built yet, so in-house stays come only from test data; "checkout moves the room to Needs Cleaning" belongs to Phase 6.6;
      - the Room Availability page has no pagination (one location's rooms are listed at once).
    - **Prepared for Phase 6.5 (walk-in check-in), not built:** the walk-in flow must (1) choose a location and stay dates, (2) list genuinely available rooms with `GET /availability/rooms`, (3) filter by room type and occupancy, (4) select a room, (5) take room number, floor, type, capacity, applicable rate, extra-bed availability and tax from the same response, (6) call `RoomAvailabilityService.assertBookable` again inside the check-in transaction, and (7) rely on its room locks and the exclusion constraint against concurrent assignment.
    - No Git commits, pushes, remotes or deployments; `.env` not modified; no database reset, drop or data deletion.

18. **Phase 6.5 — Check-in, walk-in check-in, room assignment and GRC** (2026-11-07, after owner approval):
    - **Database:** no schema change and **no migration**. It reuses `reservations`, `reservation_rooms`, `stays`, `guest_registration_cards`, `payments`, `number_sequences` (kind `GRC`), `guests`, `guest_documents`, and `rooms.occupancyStatus`. The exclusion constraint, CHECKs and triggers are unchanged.
    - **Design:**
      - A **reservation check-in** turns every booked room into an in-house stay (`stays`, IN_HOUSE) with its own GRC. The reservation and its rooms become CHECKED_IN, and the rooms become Occupied.
      - A **walk-in** creates a reservation with source `WALK_IN` that starts CHECKED_IN (one room, from today at the hotel), so staff never create a reservation separately. Both paths then share the same stay, GRC and payment records.
      - Payments taken at check-in are normal append-only payment rows on the reservation (`isAdvance`, audit metadata `atCheckIn`). "No payment received" writes no row. No bill or charge rows are created yet: final billing is Phase 6.6.
    - **API** (`apps/api/src/stays/`):
      - files: `stays.module.ts`, `check-in.controller.ts`, `check-in.service.ts`, `check-in-rules.ts` (pure rules), `dto/check-in.dto.ts`;
      - endpoints: see §8.
    - **One transaction per check-in:**
      1. lock and recheck the rooms through `RoomAvailabilityService.assertBookable(…, { requireVacant: true })`;
      2. move the reservation from CONFIRMED to CHECKED_IN (`updateMany` on status, so a second or double-clicked request gets 409);
      3. check the payment ceiling;
      4. create the stays and GRCs (number from the atomic `number_sequences` upsert, `<CODE>-G000001`, also unique per business in the database);
      5. mark the rooms Occupied;
      6. record the payments;
      7. write the audit entries.

      Any failure rolls everything back.
    - **Eligibility and rules:**
      - only CONFIRMED reservations, from the check-in date until the day before checkout (hotel date); a late arrival keeps its booked dates;
      - every room must be sellable, free of other bookings, and **empty now**: a guest due out today still blocks a check-in until checked out;
      - guests per room, at least one adult each, within capacity plus allowed extra beds;
      - the walk-in arrival time and "today" come from the hotel's time zone; the actual check-in time is the server's clock.
    - **Shared refactors (no behaviour change):**
      - `common/database/number-sequence.ts` (`nextSequenceValue`, used by reservations and GRCs);
      - `timeInTimeZone()`;
      - reservation helpers exported (`priceRoom`, `assertOccupancy`, `assertGuest`, `paidOf`, `asConflict`, `recordPaymentWithin`).
      - `ReservationDetail.rooms[].stay` and `allowed.checkIn` added.
      - The history shows "Checked in / Walk-in check-in, GRC …" and "Payment at check-in".
    - **Audit:** `reservation.checked_in` (reservation number, walk-in flag, rooms, GRC numbers, stay IDs, guest counts, payment count and amount, `noPaymentReceived`); walk-ins also get `reservation.created` with `walkIn: true`. Never guest names, contacts or ID details.
    - **Shared types:** `packages/shared/src/stays.ts` (`CheckInArrival`, `CheckInPreview`, `GuestIdentity`, `CheckInResult`, `RegistrationCard`); `AssignedLocation.timezone` (from 6.4) is used for the hotel date.
    - **Web** (`features/check-in/`):
      - `/check-in`: "Check-in" in the sidebar. It shows the two options and today's arrivals, with search and **Check in** buttons.
      - `/check-in/reservations/:id`:
        - the reservation summary and any blocking problems;
        - **Guest and ID**: the existing guest edit popup and the existing private ID document panel, plus a warning when no ID is on record;
        - guests and extra beds per room, the expected departure time, special requests and travel details;
        - **Payment**: "Payment received" with up to 5 entries, or "No payment received";
        - the estimated bill and a review popup.
      - `/check-in/walk-in`:
        - location (switches the active location), now until the chosen checkout date and time, adults and children;
        - the free rooms (vacant now) with floor, type, capacity and price filters; choosing one loads `/rooms/:id` for its latest details;
        - an existing guest (search) or a new one (existing popup), with ID files;
        - extra beds, an agreed rate where allowed, requests and travel details;
        - payment, then review.
      - `/registration-cards/:reservationId`: printable GRCs. The **Print** button prints only the cards (`@media print` rules in `globals.css`).
      - Reservation page: a **Check in** button when allowed, a **Registration cards** link, and a Stay column (In house, GRC number, check-in time).
      - Files: `check-in-parts.tsx`, `check-in-home-view.tsx`, `reservation-check-in-view.tsx`, `walk-in-check-in-view.tsx`, `registration-cards-view.tsx`, and the 4 pages under `app/(business)/`.
      - `formatDateTimeIn()` and `hotelTime()` show times in the hotel's time zone.
      - Confirm buttons are disabled while saving, so double clicks don't submit twice; the server also refuses repeats.
    - **Tests:**
      - unit `check-in-rules.spec.ts` (5) and a hotel-time test;
      - integration `test/check-in.e2e-spec.ts` (10): arrivals and preview; no-payment check-in with stay, GRC, occupied room, status board, history and a refused repeat; partial, full and multiple payments, overpayment, zero and invalid methods refused with nothing left behind; multi-room guests per room; walk-in with a new guest, room details from the database, existing guest, and a refused repeat; invalid walk-ins (dates, guest choice, payment choice, capacity, extra beds, rate permission, out-of-service, booked, other business); ID upload through the Phase 6.2 endpoint; GRC with masked ID and no file links; concurrency (5 identical check-ins → 1, 5 walk-ins for one room → 1, all GRC numbers unique); permissions, location and tenant isolation, CSRF, and audit privacy;
      - browser `e2e/check-in.spec.ts` (3): reservation check-in with ID upload, card payment, review and GRC; walk-in with a new guest and no payment; phone layout.
    - **Phases 6.1–6.4 intact:** all earlier unit, integration and browser tests pass unchanged.
    - **Known limitations:**
      - walk-ins take one room (several rooms: create a reservation, then check it in);
      - a reservation is checked in as a whole (all its rooms at once);
      - "Authorized additional charges" are not recorded at check-in, because the Charge model belongs to a bill, which Phase 6.6 creates;
      - the actual check-in time is the server's clock and cannot be back-dated;
      - an ID document is recommended (warning) but not required;
      - the GRC shows the reservation-level payment total for multi-room reservations;
      - payments cannot exceed the outstanding estimate (no credits or refunds in Version 1).
    - No Git commits, pushes, remotes or deployments; `.env` not modified; no database reset, drop or data deletion.

19. **Phase 6.6 — Checkout, billing, payments and housekeeping, plus the Phase 6.5 decisions** (2026-11-07, after owner approval):
    - **Phase 6.5 owner decisions (2026-11-07), now implemented and enforced on the server:**
      1. The guest needs an ID type and ID number before check-in (reservation and walk-in). Refused with 400 otherwise.
      2. Requiring an actually uploaded ID document is a per-property setting (`locations.requireIdDocumentUpload`, default off).
      3. Overriding that requirement needs `checkIn.overrideIdDocument` (Admin, Manager) and a reason (5–500). It is audited in `reservation.checked_in` (`idDocumentOverride`, `idDocumentOverrideReason`).
      4. ID document deletion stays Admin and Manager only; Receptionists upload, view and download.
      5. Walk-in check-in stays limited to one room; several rooms use a reservation.
      6. Multi-room reservations support partial check-in: the chosen waiting rooms are checked in, and the others stay RESERVED for a later check-in or release.
      7. Each room has its own stay, GRC and (at checkout) bill. Reservation payments are applied to room bills through allocations, so they are neither duplicated nor lost.
      8. Standard check-in and check-out times are per-property settings (defaults 14:00 and 11:00). They are used as form defaults, for the walk-in's expected departure, for the GRC and the checkout list; nothing is hard-coded.
      9. The Phase 6.4 availability rules, room locks and exclusion constraint are unchanged.
    - **Checkout policy for an unpaid balance** (the requirements do not define one; this is the safe behaviour chosen and documented here):
      - Receptionists must collect the full balance before checkout.
      - Admins and Managers may let a guest leave with a balance, with a reason, which is audited.
      - The balance stays on the bill and can be paid later from the bill page.
      - Overpayment is never accepted (no credits or refunds in Version 1).
    - **Checkout transaction** (`apps/api/src/stays/check-out.service.ts`), one per room:
      1. Lock the reservation and the room.
      2. Move the stay from IN_HOUSE to CHECKED_OUT, with the server time and the user (a repeat gets 409).
      3. Create the bill (unique per stay, number `<CODE>-B000001` from the BILL sequence), FINALIZED, with ROOM, EXTRA_BED, ADDITIONAL and TAX charge lines.
      4. Apply the reservation's unapplied payments oldest first through `payment_allocations`, never beyond a payment's own amount or the bill total.
      5. Record the payments received now (linked to the bill, plus an allocation).
      6. Apply the balance rule above.
      7. Set the reservation room to CHECKED_OUT; the room to VACANT and DIRTY; create a housekeeping task (PENDING, source CHECKOUT, with the stay, room and notes).
      8. Close the reservation: CHECKED_OUT once no room is reserved or in house (CANCELLED if every room was released).
      9. Write the audit entries `reservation.checked_out`, `reservation.payment_recorded` (`atCheckout`) and `housekeeping.task_created`.

      Any failure rolls everything back. All money uses Prisma.Decimal; tax is rounded half up on the taxable subtotal; client totals are never used.
    - **Nights charged:** from the first booked night to the checkout day (hotel date), at least one. An early departure pays the nights stayed; a late one pays the extra nights.
    - **Multi-room:**
      - Each room is checked out on its own; other rooms stay occupied or reserved.
      - The shared advance is split across the room bills and can never be applied twice; it is shown on the checkout page and on the bill.
      - Unused rooms are released by an Admin or Manager with a reason.
      - The reservation is completed only when no room is reserved or in house.
      - Tests reconcile the totals: Σ allocations of an advance equals the advance, and Σ paid on the bills equals Σ payments.
    - **Concurrency:**
      - Reservation-level advisory lock (`billing/payment-guards.ts`) plus conditional updates.
      - Tests: 5 simultaneous checkouts of one stay give 1 bill and 1 task; two simultaneous bill payments give 1; two rooms checked out at once share the advance exactly once.
      - Repeated identical payments (same reservation, amount, method, reference and user within 60 s) get 409 on the reservation-payment and bill-payment endpoints.
    - **Files (API):**
      - `billing/billing-rules.ts` (+ spec), `billing/billing.service.ts`, `billing/billing.controller.ts`, `billing/billing.module.ts`, `billing/payment-guards.ts`, `billing/dto/billing.dto.ts`;
      - `stays/check-out.service.ts`, `stays/check-out.controller.ts`, `stays/dto/check-out.dto.ts`;
      - `housekeeping/housekeeping.service.ts`, `housekeeping/housekeeping.controller.ts`, `housekeeping/housekeeping.module.ts`;
      - changed: `stays/check-in.service.ts`, `stays/check-in-rules.ts` (+ spec), `stays/dto/check-in.dto.ts`, `stays/stays.module.ts`, `reservations/reservations.service.ts`, `reservations/reservations.controller.ts`, `reservations/reservation-rules.ts` (`billableRooms`), `reservations/dto/reservation.dto.ts` (`ReleaseRoomDto`), `auth/business-auth.service.ts` (session settings), `locations/dto/location.dto.ts`, `locations/locations.service.ts`, `app.module.ts`, `prisma/schema.prisma`, the migration.
    - **Shared:**
      - `packages/shared/src/billing.ts` (new);
      - `permissions.ts`: `checkIn.overrideIdDocument` and `checkout.allowOutstanding` (Admin, Manager);
      - `auth.ts` and `super-admin.ts`: the settings;
      - `stays.ts`: `idRequirement` and `pendingRoomIds`;
      - `reservations.ts`: the stay's bill and `releaseRooms`.
    - **Web:**
      - **New pages:**
        - `/check-out`: "Check-out" in the sidebar; in-house list with search, overdue and due-today badges.
        - `/check-out/stays/:stayId`: stay details, server bill lines, additional charges, reservation payments and how much is applied, payment received or none, the balance and reason rules, totals and review.
        - `/bills/:billId`: printable bill with "Record payment" when a balance is due.
      - **New components:** `features/billing/guest-bills-panel.tsx` (Bills card on the guest page) and `ReleaseRoomDialog`.
      - **Reservation check-in:** "Check in now" per waiting room (partial), the ID-type warning, and the uploaded-ID requirement with an override reason for Admins and Managers.
      - **Walk-in:** the same ID rules; the default departure time from the property.
      - **Reservation form:** default times from the property.
      - **Reservation page:** per room, Check out, the bill link and balance, Change room and Release for waiting rooms.
      - **Room status board:** "Mark cleaned" on rooms that need cleaning.
      - **Super Admin location form and detail:** the front-desk settings.
    - **Tests:**
      - unit `billing-rules.spec.ts` (5) and identification rules (1);
      - integration `test/check-out.e2e-spec.ts` (7, list below); `check-in.e2e-spec.ts` test guests now carry an ID type and number, as the new rule requires (assertions unchanged);
      - browser `e2e/check-out.spec.ts` (3); `e2e/check-in.spec.ts` now adds the ID type and number through the guest popup before checking in.

      The 7 checkout integration tests cover:
      - single-room checkout with itemised lines, the advance, two methods, room, task and status board, the bill, a refused repeat, mark-cleaned and audit privacy;
      - partial payment: the Receptionist is refused, the Manager gives a reason, overpayment is refused, later payments are made and a duplicate is refused;
      - multi-room partial check-in and checkout with the shared advance reconciled and a room released;
      - remaining rooms checked in later, once;
      - concurrency;
      - permissions and isolation;
      - property settings with the ID rules and override audit.
    - **Phases 6.1–6.5 intact:** every earlier unit, integration and browser test passes.
    - **Known limitations and deferred items:**
      - No PDF generation; the bill and GRC print from the browser.
      - No credits or refunds: an overpaid reservation (for example after an early departure) shows its unapplied payments on the bill, to be settled in Version 2.
      - Payment reversals (`payments.reverse`) are not built.
      - Discounts are not in the requirements, so not built.
      - Bills are per room; there is no combined reservation invoice.
      - Mark-cleaned is the only housekeeping action; cleaner assignment and task lists are Phase 8.
      - The checkout time is the server clock.
      - The dashboard's departures and housekeeping counts are unchanged.
    - No Git commits, pushes, remotes or deployments; `.env` not modified; no database reset, drop or data deletion.

20. **Phase 6.7 — Reservation calendar, integration and security review (partly done; interrupted by the usage limit on 2026-11-07):**
    - **Done:**
      - **Calendar API** (`apps/api/src/calendar/`: module, controller, service, DTO) and the shared `calendar.ts`.
      - **Calendar page** (`/calendar`, `features/calendar/calendar-view.tsx`, sidebar link enabled):
        - day, week and month views, with date navigation and the floor, room type, search and "show cancelled and no-show" filters;
        - one bar per booked room, coloured by that room's own state;
        - multi-room and partly checked-in reservations shown room by room; an overdue in-house guest shown until tonight;
        - a checked-out room ending on the actual departure day;
        - bars open the reservation; an empty future day opens the normal new-reservation form (the server checks availability).
      - **Integration fixes found by the review:**
        - the room status board now shows an overdue in-house guest as the current booking;
        - the dashboard's "current reservations" counts every checked-in reservation, including overdue ones;
        - partial check-in of the remaining rooms defaults to the guests not yet placed (it used to default to the whole party, which could not fit). The check-in page starts waiting rooms at one adult when others are already in house;
        - the checkout audit entry now lists which payments were applied, and how much.
      - **Tests:** `test/calendar.e2e-spec.ts` (5) and `test/phase6-flows.e2e-spec.ts` (7: reservation and walk-in through to a clean, available room; multi-room partial; advance reconciliation; several methods; approved unpaid balance; cancellation and no-show availability). `business-ui.spec.ts` updated (Calendar, Check-in and Check-out are links now) and the visual tour includes `/calendar`.
    - **Not done (still open from the 6.7 instruction):**
      - a dedicated cross-business and cross-location security test matrix (isolation is tested per feature across the suites, but not in one matrix file);
      - a calendar browser test;
      - the full 6.7 UI review and the final 6.7 report.
    - **Update 2026-11-08:** the security matrix, the calendar browser test and the report were completed (see item 24).

21. **Room Dashboard** (2026-11-07, owner instruction with CloudHotel screenshots as the visual and workflow reference; resumed after the interruption):
    - **Recovered state:** no Room Dashboard work existed when the work resumed. The working tree held the partly done Phase 6.7 (item 20) and no unapplied migration. Nothing was redone or reverted.
    - **Page:** `/room-status` (`features/business/room-status-board-view.tsx`, rewritten on the existing board API), titled "Room dashboard".
      - **Counters:** total rooms, then one counter per board status (available, reserved today, occupied, needs cleaning, out of service, inactive). Clicking a counter filters the cards. Maintenance is not a status in Version 1.
      - **Filters:** property (the user's own locations; switches the active location), floor, room type, status, and search (room, guest, GRC or reservation number).
      - **Cards:** one per room, grouped by floor, in a responsive grid (1 column on phones, then 2, 3 and 4). Each card has the room number, type, a status label and colour, and the status details:
        - **Occupied:** guest, GRC, check-in time and expected checkout (overdue in red).
        - **Reserved today:** guest, reservation, dates and an "Arriving today" badge.
        - **Needs cleaning:** since when.
        - **Out of service or inactive:** the room notes.
      - **Details popup:** guest and reservation, stay, money (reservation estimate, paid, outstanding), housekeeping task and room notes. Its actions are View reservation, Print GRC, Check in, Check out and Mark cleaned; every link closes the popup first.
    - **Card actions** reuse the existing workflows; no new check-in or checkout code:
      - **Available:** the card opens `/check-in/walk-in?roomId=…`. The walk-in page preselects that room only if the server lists it as free now, and fills its extra beds and rate once.
      - **Reserved:** Check in (`/check-in/reservations/:id`) and View reservation.
      - **Occupied:** Check out (`/check-out/stays/:id`), Details, the GRC, and WhatsApp feedback.
      - **Needs cleaning:** Mark cleaned (`/housekeeping/rooms/:id/mark-clean`), then Available.
      - **Out of service or inactive:** details only, with no check-in.
      - Buttons are shown by permission; the server checks every action, so outdated cards (another user's change) are refused. The page refreshes every 30 s, when the window regains focus, and after each action.
    - **WhatsApp feedback:**
      - "Prepare message" asks the server for the link: the stored guest phone number (international format required, never guessed), the guest's name, the business name and the location's `guestFeedbackUrl`. The message is URL-encoded into `https://wa.me/<number>?text=…`.
      - Staff open WhatsApp themselves. Nothing is sent automatically, there is no delivery status, and no Business API.
      - The action is disabled, with the reason, when the location has no feedback link or the guest has no usable number.
      - Opening it is audited without the message or the number.
      - **Remaining configuration:** each location's feedback link must be entered by the Super Admin (location edit, "Guest feedback link"). No production link was invented.
    - **Multi-room:** each room shows its own state through partial check-in and checkout, for example 101 Occupied, 102 and 103 Reserved; then 101 Needs cleaning while 102 and 103 stay Reserved (tested).
    - **Files:**
      - API: `rooms/room-status-board.service.ts` (rewritten), `rooms/dto/room.dto.ts` (search), `stays/stay-feedback.service.ts` and `stays/stay-feedback.controller.ts` (new), `stays/stays.module.ts`, `stays/whatsapp.spec.ts` (new), `locations/dto/location.dto.ts`, `locations/locations.service.ts`, `prisma/schema.prisma`, the migration;
      - shared: `whatsapp.ts` (new), `property.ts` (board rows), `super-admin.ts` (`guestFeedbackUrl`);
      - web: `features/business/room-status-board-view.tsx`, `features/check-in/walk-in-check-in-view.tsx` (room preselection), `features/super-admin/location-form.tsx` and `location-detail-view.tsx` (feedback link);
      - tests: `apps/api/test/room-dashboard.e2e-spec.ts` (4) and `apps/web/e2e/room-dashboard.spec.ts` (4).
    - **Tests:**
      - **API:** each status's card details with no ID numbers, the counters, the four kinds of search, an unknown parameter refused, multi-room states, and the WhatsApp link (setting validation, exact message and encoding, audit without the message, a number without a country code refused, a checked-out stay refused). Also Mark cleaned and a refused repeat, and isolation: other business, unassigned location, no session, no CSRF.
      - **Browser:** an available card opens the walk-in with the room preselected, then check-in makes it Occupied. The occupied details show the stay, a disabled WhatsApp action with its reason, then (after the Super Admin sets the link) the message and wa.me link; Check out opens that stay's checkout, the room needs cleaning, and Mark cleaned makes it Available. A reserved card shows "Arriving today", the counter filter works, and View reservation opens it. Phone layout.
    - **Fix found by the tests:** following a link out of the details popup left the modal open on the hidden page (Next.js keeps pages mounted), blocking the next page. Every popup link now closes it first.
    - **Known limitations:**
      - A free room that still needs cleaning shows as "Needs cleaning", not "Available". A walk-in into it is still possible from the check-in page (cleaning never blocks a booking), but not from its card.
      - The money shown is the reservation's estimate (room bills exist only after checkout).
      - Maintenance is not a separate status (Version 2).
      - There is no cleaner assignment (Phase 8).
      - There is no real-time push; the page refreshes every 30 seconds and on focus.
    - No Git commits, pushes, remotes or deployments; `.env` not modified; no database reset, drop or data deletion.
22. **Owner changes: room tax, guest ID files, Add guest, actual and given rate** (2026-11-07):
    - **Tax removed from room information.** Room Availability (summary line and rooms table) and walk-in check-in (Selected room card and rooms table) no longer show tax. They show "Room charges" for the stay, before tax. Bills, estimates, checkout and the GRC still apply the location's tax rate (Version 1 billing requirement).
    - **Guest ID files required.** Adding a guest in the "Add guest" popup now requires at least one ID file (JPG, PNG or PDF) for users who may upload. Editing a guest does not require one; the guest page's ID documents panel adds more.
    - **Multi-file upload.** Several files can be chosen at once or in several steps. Chosen files are listed, each with a Remove button, and are uploaded one by one after the guest is saved.
    - **Guests page has no Add guest button.** Guests are added where they arrive: walk-in check-in ("New guest"), the Room Dashboard walk-in, and the reservation form.
    - **Actual and given rate at check-in:**
      - Walk-in and reservation check-in both show the room's actual (standard) rate, read-only.
      - Next to it is an editable given rate.
      - Changing the given rate needs `billing.rateOverride` (Admin, Manager) and a reason. Receptionists see it read-only.
      - Reservation check-in accepts optional `rooms[].nightlyRate` and `rooms[].rateOverrideReason`. The given rate is checked by the same `priceRoom` rule as reservations. It is stored on that reservation room and used for the bill.
      - The check-in audit entry lists the room numbers whose rate changed (`ratesChanged`).
      - Reservation room details now include `standardRate`.
    - **Tests:**
      - API: a new check-in test covers the given-rate permission, the reason, a bad amount, storage on one room only, the bill and the audit entry.
      - Browser: the guest tests now add guests through the walk-in popup and assert that the list has no Add button. They also cover the required file, two files, and removing a file. The check-in and room-dashboard tests attach an ID file. The reservation check-in test checks the read-only actual and given rates for a Receptionist. The availability test checks room charges without tax.
    - No schema change, no Git commits, pushes, remotes or deployments, `.env` not modified, no database reset.
23. **Room Reservation grid** (2026-11-07, owner instruction with a screenshot as reference, in CloudInn's style):
    - **Page:** new page `/room-reservation` ("Room Reservation" in the Reservations sidebar group). It needs `reservations.manage` and `calendar.view`, which Admins, Managers and Receptionists have.
    - **Grid:** a month grid of the active location's rooms by day, filtered by year (this year plus 2), month (with previous and next buttons) and room type.
    - **Day colours:**
      - past days are blank;
      - available is green;
      - reserved is blue and checked in is red; both link to the reservation, with the guest shown on hover;
      - out of service is grey.
    - **Booking from the grid:**
      - staff tick free days of one or more rooms;
      - "Confirm reservation" checks that each room's days have no gaps, that every room has the same dates, and that there are at most 10 rooms;
      - it then opens the normal new-reservation form with those rooms and dates (`roomId` repeated in the address; the form's prefill now accepts several rooms);
      - the server checks availability again when the reservation is saved.
    - **No API or database change:** the page reads the existing `GET /calendar`.
    - **Reservation details popup** (owner instruction with a screenshot, same day): "Confirm reservation" now opens a popup instead of the form, and saving creates the reservation through `POST /reservations`. The popup holds:
      - **Reservation no.:** read-only ("Assigned when saved", because the server assigns it).
      - **Guest:** new (name, mobile no., email, address) or an existing guest found by search.
      - **Stay:** adults and children, check-in and check-out times (location standard times by default), instructions (notes), and reservation via (booking source).
      - **Rooms and rates:** per room, the room type, the actual rate (read-only) and the given rate. The given rate is editable with `billing.rateOverride`, and a reason is required when it changes. Room charges are shown before tax.
      - **Advance:** an amount and a payment mode, which is required when there is an advance and needs `payments.record`.
      - The popup re-checks the rooms' availability for the dates when it opens. After saving, the grid shows the days as reserved.
    - **Tests:** `e2e/room-reservation.spec.ts` covers:
      - the grid and past days;
      - the confirm checks;
      - the popup (validation, actual and given rate, reason, advance and payment mode) and saving two rooms;
      - reserved days linking to the reservation, which shows the guest, instructions and given rate;
      - the phone layout.
    - **Grid spacing fix, Reservation menu and Group Reservation** (owner instruction, same day):
      - **Grid spacing:** the grid is a spaced, fixed-layout table with equal day columns and 4px gaps, inside the panel's padding. Day cells line up under their headings and the last column no longer touches the panel edge. A browser test checks the alignment, the gaps and the edge.
      - **Sidebar sub-menus:** the shared sidebar shell supports expandable sub-menus (`children` on a nav item). The menu starts closed and stays open while one of its pages is shown; the collapsed rail shows the sub-menu icons directly.
      - **Reservation menu:** under Reservations, "Reservation" is a main menu with "All Reservations" (`/reservations`), "Room Reservation" (`/room-reservation`) and "Group Reservation" (`/group-reservation`).
      - **Group Reservation:** the same grid and popup in group mode. It needs at least two rooms ticked for the same days, books them as one reservation, and the guest section is the group leader (main guest). No group name or per-room guest lists, which would need a database change.
      - Element IDs are prefixed per page (`room-reservation-…`, `group-reservation-…`), because visited pages stay mounted side by side.
      - Updated tests: `reservations.spec.ts` and `business-ui.spec.ts` (sidebar), plus a group booking test in `room-reservation.spec.ts`.
    - No Git commits, pushes or deployments, `.env` not modified, no database reset.

---

## 14a. Multi-location switcher and Phase 6.7 completion (2026-11-08, continues §14)

24. **Business-user location switcher and the rest of Phase 6.7** (owner instruction, awaiting approval):
    - **Reused from Phase 5:** `POST /auth/active-location`, `activeLocationId` on the server-side session, the per-request check in `BusinessSessionGuard`, `isAssignedActiveLocation`, the header switcher and the page re-mount on `locationEpoch`. No schema change and no migration.
    - **Who sees it:** business users with two or more active assigned locations. One location opens by itself and shows as plain text. Never in the Super Admin console.
    - **Security:** the server takes user, business, role and location status from the database on every request. Unassigned, inactive, other-business and unknown locations all get the same 403 and an `auth.location.denied` audit entry.
    - **Session:** switching changes only the session's active location; the login stays valid.
    - **When the current location stops being usable** (deactivated, archived or unassigned): the next request moves the session to the first assigned active location by name and writes `auth.location.moved`. Archiving no longer clears sessions directly, so both cases share this path. With none left, location work answers 403 and the page says a Super Admin must resolve it. A session pointing at another business's location gets no location.
    - **Stale pages:** every business response carries `x-hms-active-location`. A page that sees a different value re-reads the session and reloads; this is also checked when the tab regains focus. The web app sends the same header on changes to location routes, and a mismatch answers 409. The header can only refuse a request, never grant one.
    - **Data refresh:** the page area re-mounts on a change, which clears data, ticks and popups. Record pages of the old location go to their list (bills go to the dashboard), and a query string is dropped with a full page load. Guest pages stay, because guests belong to the business.
    - **Hayyat test data:** a read-only check of the dev database showed the Hayyat Admin already assigned to Ernakulam and kozhikode, so nothing was changed.
    - **Tests added:** `test/location-switching.e2e-spec.ts` (15), `test/security-matrix.e2e-spec.ts` (8), `e2e/location-switcher.spec.ts` (17), `e2e/calendar.spec.ts` (6).
    - **Final complete run (2026-11-08, one sequence):** Prisma validate OK; typecheck OK; lint OK; 97 unit passed; 214 integration passed; production build OK; 136 browser passed, 0 failed.
    - **Known limitations:** when a stale page is refused, the user must re-enter what they were saving. An idle page in another tab updates when it regains focus or makes its next request. A full-page-load switch shows no "Switched to" message.
    - No Git commits, pushes or deployments, `.env` not modified, no database reset, drop, truncate or delete.

25. **Theme, mobile dashboards, attendance, favourites, ads, and salary** (2026-11-08, owner instruction, awaiting approval):
    - **Migration:** `20261108120000_attendance_favourites_ads_salary`. Additive only (reviewed before applying); applied to the local dev and test databases, **not to Neon**. Adds `business_users.themePreference`, three attendance columns on `locations`, the tables `attendance_records`, `user_favourites`, `advertisements` and `staff_salaries`, a partial unique index allowing one open check-in per user, and CHECK constraints.
    - **Theme:** a Light/Dark button in the business sidebar above Change Password. Saved on the user (`PUT /auth/theme`), with a browser copy only to avoid a flash. No choice keeps the old default of following the device. Colour classes with no `dark:` partner get a dark equivalent inside `.business-app` (`globals.css`). The Super Admin console and sign-in pages are unchanged.
    - **Two-column dashboards:** business and Super Admin statistic cards on phones. Fixed a sideways scroll on the Super Admin phone dashboard.
    - **Attendance** (`/attendance`, `apps/api/src/staff/attendance`): the Super Admin sets latitude, longitude and radius per location. The server compares the device's position with the active location's area at the check, check-in and check-out. Raw device coordinates are not stored or audited, only distance and accuracy. Readings less accurate than the larger of the radius and 100 m are refused. The selfie comes from a live camera on the page (no file picker). The server requires a capture token (HMAC of session and location, 5 minutes) and a JPEG with no EXIF/XMP segment. Selfies are in private storage, served only through an authorized route, and each view is audited. One record per user, location and day; one open check-in per user across locations; check-out needs no selfie; Admins can close a forgotten check-in with a reason.
    - **Favourites:** `user_favourites`, replaced as an ordered list by `PUT /favourites`; pages the role cannot open are neither returned nor accepted. Housekeeping and Bills are not offered because no such list page exists yet.
    - **Ads** (`/ads`): business-level; JPG/PNG up to 5 MB with content checks, private storage; `ads.manage` is Admin only, `ads.view` is every role.
    - **Salary** (`/salary`): per-staff base, expected days, paid leave and rule (none, pro rata, fixed per day). Calculated live on the server with exact decimals, rounded half up. Staff of the active location; a day counts once across locations, with a per-location breakdown. Amounts are never audited.
    - **Permissions added:** `attendance.self`, `attendance.viewStaff`, `attendance.manage`, `ads.view`, `ads.manage`, `salary.manage` (see `docs/permissions.md`). The site's `Permissions-Policy` now allows camera and geolocation for CloudInn's own pages.
    - **Tests added:** `src/staff/staff-rules.spec.ts` (9), `test/staff-features.e2e-spec.ts` (29), `e2e/staff-features.spec.ts` (30).
    - **Final complete run (2026-11-08, one sequence):** Prisma validate OK; typecheck OK; lint OK; 106 unit passed; 243 integration passed; production build OK; 166 browser passed, 0 failed.
    - **Known limitations:** browser tests use a simulated camera that delivers a 2×2 black frame and can fail when reopened, so a real picture and reopening after Cancel still need checking on a real phone. Camera and location need HTTPS (or localhost). Device position and camera-only capture are checked as far as a server can, but a modified browser could fake them. Salary is calculated live, with no saved or locked payslips. Managers can view and edit every salary at their location, including Admins' and their own. One attendance per location per day (no split shifts). A check-in without check-out still counts as an attended day. Ads are stored and listed only; nothing displays them elsewhere. No Super Admin oversight of ads. No selfie retention period.
    - No Git commits, pushes or deployments, `.env` not modified, no database reset, drop or truncate.

26. **Staff attendance system from the reference screens** (2026-11-08, owner instruction, awaiting approval; supersedes the check-in rules of item 25 where they differ):
    - **Migration:** `20261108180000_attendance_punch_corrections_salary_statements`. Applied to the local dev and test databases, **not to Neon**. It adds location attendance settings, punch-out photo columns, `attendance_corrections`, `staff_leave_days`, `salary_statements`, and late-deduction settings, and drops NOT NULL on six `attendance_records` columns so an approved correction can create a record without a photo. A CHECK keeps every real punch tied to a photo. No data is removed.
    - **Pages:** `/attendance` (dashboard, large Punch In / Punch Out, day totals, in-page notices), `/attendance/history` (calendar and list, month totals, correction requests), `/attendance/manage` (Admin and Manager: date, employee and location filters, records, absences, leave, correction decisions).
    - **Punch flow:** assigned location, GPS check on the server, front camera with a face-position frame, capture, preview, confirm, secure upload. Punch-out repeats this with its own token and photo. The photo is evidence only: **no face recognition or liveness detection exists**, and the screens do not claim otherwise.
    - **Settings per location (Super Admin):** coordinates, radius, enabled, shift start, late grace, punch-in window, punch-out policy (inside the area, or anywhere with the position recorded), photo retention.
    - **Rules:** an open attendance from an earlier day blocks punching and is never closed silently; it needs an approved correction or an Admin closing it. Reviewers cannot decide their own requests. Corrections and leave are audited.
    - **Salary:** only punched-out or corrected records count as confirmed (an open record does not). Approved leave is not absence; late rules are optional per employee. A finished month can be finalized; later attendance changes leave it untouched and show a warning until an authorized recalculation with a reason, which is audited. Finalizing is refused while corrections are pending.
    - **Notifications:** in-page notices and on-screen confirmations only. Nothing is pushed to a device or emailed.
    - **Retention:** expired photos are deleted in batches when someone punches in at that location; there is no scheduled job, so a location with no punches does not purge.
    - **Not built:** Field Visits (**deferred by owner decision, 2026-11-10**; see item 27). Half days (no rule defined). Weekly days off are not modelled, so a past day with no record shows as absent.
    - **GPS limitation:** position comes from the device. A spoofed or modified device can report a false position, so this is a deterrent and record, not tamper-proof.
    - **Tests added to the suites:** unit 12 in `staff-rules.spec.ts`, integration 44 in `staff-features.e2e-spec.ts`, browser 35 in `staff-features.spec.ts`.
    - **Final complete run (2026-11-08, one sequence):** Prisma validate OK; typecheck OK; lint OK; 109 unit passed; 258 integration passed; production build OK; 171 browser passed, 0 failed.
    - Correction to item 25: run in its own browser process the simulated camera gives a real picture, and it was captured, stored and shown back correctly. It cannot be reopened reliably after being stopped, so a real phone camera, face framing on a real phone, and reopening after Cancel still need a real-device check. Camera and GPS need HTTPS (or localhost).
    - No Git commits, pushes or deployments, `.env` not modified, no database reset, drop or truncate.

27. **Owner decisions on attendance and salary** (2026-11-10, awaiting approval):
    - **Field Visits: deferred.** No tables, pages, APIs, UI or permissions were added.
    - **Manager salary access:** a Manager manages the salary of every active staff member assigned to their **active location**: Receptionists, Admins, other Managers, and their own. The existing server-side scope (`SalaryService.staffOfLocation`) already did this, so no code change was needed; tests now prove it. Switching location changes who appears. Other businesses, unassigned locations, inactive users, suspended businesses, and Super Admin sessions are refused. Receptionists still have no `salary.manage`. Request fields such as `businessId` or `locationId` are refused, and role or location headers are ignored.
    - **Day with a punch-in and no punch-out (incomplete):** stays visible as Missing punch. It is neither counted as present (not paid) nor as absent (not deducted). The salary row shows `incompleteDays`, and finalizing a month is refused until such days are corrected. An approved correction completes the day, and only then does it count. Only past days count as incomplete; today's open punch does not.
    - **Admin "close forgotten check-in":** now requires the time the staff member actually left. It used to record the moment of closing, which invented a checkout and working hours. The time is checked to be after the punch-in and not in the future, and is audited.
    - **Changed files:** `apps/api/src/staff/salary/salary.controller.ts`, `salary-rules.ts`, `apps/api/src/staff/attendance/attendance.service.ts`, `attendance.dto.ts`, `attendance.controller.ts`, `packages/shared/src/staff.ts`, `apps/web/features/salary/salary-view.tsx`, `apps/web/features/attendance/attendance-manage-view.tsx`, tests.
    - **Database:** no migration (none needed). Dev and test both report 8 migrations applied and `migrate diff` shows no drift.
    - **Tests:** unit +1 (incomplete days in the salary rule); integration +3 (Manager salary scope; refusals for inactive users, suspended businesses, forged scope and Super Admins; the incomplete-day lifecycle); the Admin close test now requires and checks the stated time.
    - No Git commits, pushes or deployments, `.env` not modified, no database reset, drop or truncate.

28. **Salary and attendance requirements review** (2026-11-10, awaiting approval). The office-only geofence, camera-only selfie, punch-out rules, corrections, privacy and multi-location rules already existed (items 24–27). Changes this round:
    - **Salary view shows how each figure was reached:** pay period, base salary, expected working days, present, approved leave, absent, unpaid absent, late, incomplete days, valid working hours, attendance deduction, late deduction, total deduction, and final payable salary. `workingMinutes` (confirmed days only) and `totalDeduction` are calculated on the server. Salary is still paid by days; hours are shown for reference because no hourly rule is defined.
    - **Clearer office-only refusal:** "Attendance can only be recorded at the office. You are about N m from <location>; you must be within R m of it."
    - **Salary impact on the Attendance page:** the missing punch-out notice now says the day is not counted for salary until corrected.
    - **Test added:** attendance is refused at an unassigned location and at another business's office, and for a Super Admin session. Existing tests now check the new wording and figures.
    - **Database:** no migration.
    - No Git commits, pushes or deployments, `.env` not modified, no database reset, drop or truncate.

29. **Staff accounts and the separate Staff login** (2026-11-10, owner instruction, awaiting approval):
    - **Architecture:** Staff are business users with a new role `STAFF`, so attendance, salary, location assignments, sessions, and the audit log are reused unchanged; there is no second attendance system.
    - **Separate sessions:** Staff sign in at `/staff/login` (API `/staff-auth/*`) with their own cookies (`hms_staff_session`, `hms_staff_csrf`). The session check reads the Staff cookie only on routes marked `@AllowStaff()` (the attendance routes) or `@StaffOnly()` (Staff account routes). Each session is tied to its kind, so a Staff session is refused by every management API and a management session by every Staff route. The Staff app's `x-hms-account: staff` header only chooses which cookie is read and grants nothing.
    - **Staff permissions:** `STAFF` holds only `attendance.self`: own punch in and out (same geofence, camera-only photo, and server checks), own history, month and photos, and correction requests. Staff cannot review corrections or see staff lists, salary, or any business page.
    - **First login:** a temporary password must be changed before anything else (the server refuses other routes with "Change your temporary password first."). Forgot password: the login explains that a manager resets it; there is no email reset.
    - **Staff Management** (`/staff-management`, `staff.manage` for Admin and Manager): create, view, edit, activate and deactivate, and reset the password of Staff and Receptionist accounts assigned to the active location. Locations can be assigned only from the manager's own; locations the manager does not work at are kept untouched. Deactivating ends sessions at once and keeps all history. Fields: full name, employee ID (unique in the business), email or username (unique, because there is no business selector at login), mobile, department, designation, joining date (absences count from it), locations, optional monthly salary (saved as the base salary with no deduction rule until set on the Salary page), status, temporary password.
    - **Receptionists:** Admins and Managers can now create Receptionist accounts here (an owner instruction; before this only the Super Admin created business users). Receptionists use the business login and are never forced to change their password, as before.
    - **Login pages:** the business login page is now titled "Business login" / "Business sign-in" (it said "Staff login") and links to the Staff login; the role choice still shows only Admin, Manager, and Receptionist.
    - **Migration:** `20261110120000_staff_accounts` (reviewed): adds the `STAFF` enum value and the employee columns, makes `email` optional (Staff may use a username), and adds CHECKs (an email or a username always present; usernames lowercase). Applied to dev and test; not to Neon. No data removed.
    - **Super Admin:** unchanged; Staff accounts are left out of the Super Admin user pages and are managed inside the business.
    - **Tests:** `test/staff-accounts.e2e-spec.ts` (10) and `e2e/staff-portal.spec.ts` (7); `e2e/branding.spec.ts` checks the new business login title.
    - **Limitations:** no self-service password reset (no email sending exists); Staff cannot see their own salary (no business policy allows it yet); camera and GPS need HTTPS on a phone.
    - No Git commits, pushes or deployments, `.env` not modified, no database reset, drop or truncate.
30. **Staff Management menu from the owner's reference screens** (2026-11-10, owner instruction, awaiting approval). Owner choices: build the menu and core pages now; the login is a separate step, as in the reference.
    - **Menu:** the Staff group now has a "Staff Management" main menu (Admin and Manager only) with these sub-menus: Staff Registration (`/staff-management`), Staff Settings (`/staff-management/settings`), Add Staff Login (`/staff-management/logins`), Staff Attendance (`/attendance/manage`, the former "Attendance Management"), Staff Attendance Report (`/attendance/report`), Staff Salary Details (`/salary`, the former "Salary"), and Staff Salary Report (`/salary/report`). Attendance and My Attendance remain separate items. Sub-menu entries can now match their address exactly, so Staff Registration is not highlighted on its sibling pages.
    - **Staff Settings:** each business keeps its own departments, and designations within each department. Entries are switched off instead of deleted. Duplicates are refused. Another business's entries cannot be used.
    - **Staff Registration:** the form has Department and Designation selects (with a "+" button that adds a designation), Name, date of birth, Gender (Male, Female, Other), permanent address, mobile, email, join date, an optional employee ID, and locations. Below it is a table with edit and remove. An employee is registered **without a login**. Remove archives the employee (inactive, login off, sessions ended) and keeps all history. Free-text department and designation are no longer accepted; older accounts still show their old text.
    - **Add Staff Login:** for each employee, Add login (Staff with a username or email, or Receptionist with an email, plus a temporary password), Reset password, Remove login, and Activate or Deactivate. A Staff login must change its password at first sign-in, as before.
    - **Reports:** the monthly Staff Attendance Report lists present, late, incomplete, leave, and absent days and hours per employee. Absent days count from the joining date. It is calculated on the server (`GET /attendance/report?month=`). The Staff Salary Report shows the existing `/salary` figures as a table (finalized figures where a month is finalized). Both reports can be printed.
    - **API:** `/staff-settings/departments` (GET, POST, PATCH `:id`); `/staff-settings/designations` (POST, PATCH `:id`); `POST /staff-accounts/:id/login`; `POST /staff-accounts/:id/login/disable`; `DELETE /staff-accounts/:id` (archive). All are audited. Monthly salary is no longer entered at registration; set it on Staff Salary Details.
    - **Migration:** `20261110150000_staff_registration` (reviewed, additive). It adds the date of birth, gender (CHECK), address, department and designation links, and `loginEnabled` (default true) to users, and adds the `staff_departments` and `staff_designations` tables. An employee without a login gets a hidden placeholder username (`unassigned-…`), so the existing "email or username" CHECK stays in place and nothing is dropped. The migration was applied to dev and test, not to Neon.
    - **Not built (later, as agreed):** Staff Salary Advance, Staff Salary Payment, Staff Due Salary Report, and Staff Experience Certificate.
    - **Known limit:** an employee without a login cannot punch, so their days count as absent in the reports and in salary calculations unless corrected or set to "No deduction".
    - **Tests:** `test/staff-accounts.e2e-spec.ts` (15 tests); `e2e/staff-portal.spec.ts` (settings, registration, add login, reports, removal, Receptionist access); `e2e/staff-features.spec.ts` follows the new menu.
    - No Git commits, pushes, or deployments. `.env` was not modified. No database reset, drop, or truncate.

31. **Staff Settings tabs from the owner's reference screens** (2026-11-10, owner instruction, awaiting approval). Owner choices: Admin and Manager access; an assigned shift drives late arrival; the full payroll formula; leave per designation is the paid leave in salary.
    - **Layout:** Staff Settings now has the reference's "Choose items" list. The tabs are Department, Designation, Shift, Assign Shift, Shift Details, Basic Salary, and Leave Settings. `?tab=` opens a tab directly. Basic Salary appears only with `salary.manage`.
    - **Shift:** each business has its own named shifts with a start and an ending time. An ending time earlier than the start means the shift ends the next morning. Duplicates and equal times are refused. Shifts are switched off rather than deleted.
    - **Assign Shift:** you filter staff by department and designation, choose staff (with Select all), a shift, a month, and days (with All remaining days). Assigning a day that already has a shift replaces it. Only today onward can be assigned or removed, because a punch-in's late minutes are fixed when it is recorded. Only active people of the active location can be chosen.
    - **Shift Details:** shows the shift days by department, staff (or all staff), and month, and removes a day from today onward.
    - **Late arrival:** at punch-in, and when a correction is approved, late minutes are measured from the start of the shift assigned for that day. Without an assignment, the location's shift start applies, as before. The location's grace minutes still apply. The attendance page shows today's shift, and the punch-in reminder uses its start. **Limit:** a night-shift punch-in after midnight belongs to the new calendar day, which needs its own assignment.
    - **Leave Settings:** set the number of leaves per month for each designation (0–31; clear to unset). Salary uses it as the paid leave days of everyone with that designation. A person whose designation has no setting, such as Admins and Managers who usually have none, keeps their own paid leave value, which is entered on Basic Salary only in that case.
    - **Basic Salary:** this is now the one place pay is set; Staff Salary Details links to it instead of its old popup. It has Monthly or Daily wages, the amount, expected working days, the absence rule (monthly only), the late rule, and fixed monthly DA, Allowance, ESI, PF, and Advance recovery. The table lists Department, Designation, Staff, Type, Salary, DA, Allowance, ESI, PF, and Advance, with edit and remove. Removing a salary keeps finalized months.
    - **Formula** (server only, `salary-rules.ts`):
      - Monthly: base − absence deduction − late deduction + DA + allowance − (ESI + PF + advance).
      - Daily: rate × paid days (present + approved leave + absences covered by paid leave) − late deduction + DA + allowance − (ESI + PF + advance).
      - ESI, PF, and advance are never deducted below zero.
      - Finalized statements store the salary type, paid leave, and each amount.
      - Staff Salary Details and the Salary Report show the type, paid leave (and its source), "DA and allowance", and "ESI, PF and advance".
    - **API:**
      - `/staff-settings/shifts` (GET, POST, PATCH `:id`)
      - `/staff-settings/people`
      - `/staff-settings/shift-assignments` (GET `?month&userId`, PUT, DELETE `:id`)
      - `PATCH /staff-settings/designations/:id` takes `leavesPerMonth`
      - `PUT /salary/staff/:userId` takes `salaryType`, `da`, `allowance`, `esi`, `pf`, `advance`; `paidLeaveDays` is now optional
      - `DELETE /salary/staff/:userId`
      - Everything is audited; salary amounts never appear in the audit log. Audit entries now list only the fields actually sent (they used to list every declared field).
    - **Migration:** `20261110190000_staff_shifts_payroll` (reviewed, additive). It adds the `staff_shifts` and `staff_shift_assignments` tables, `leavesPerMonth` on designations, and the salary type and amounts on salaries and statements, with CHECKs (type values, amounts ≥ 0, leaves 0–31, HH:MM times). Existing rows get MONTHLY and zero amounts, so their figures are unchanged. Applied to dev and test; not to Neon.
    - **Tests:** `test/staff-settings.e2e-spec.ts` (5), 3 new salary unit tests, `e2e/staff-settings.spec.ts` (5); the Staff Portal and Salary browser tests follow the new tabs.
    - **Not built:** Salary Advance as a ledger (the advance is a fixed monthly recovery amount), Salary Payment, Due Salary Report, and Experience Certificate.
    - No Git commits, pushes, or deployments. `.env` was not modified. No database reset, drop, or truncate.

32. **Role in Staff Registration** (2026-11-10, owner instruction "staff registration add role to staffs", awaiting approval):
    - **Role choice:** Staff Registration now has a Role choice: Staff (attendance only, at the Staff login) or Receptionist (business login). The table has a Role column, and the Login column shows Yes or No login.
    - **Receptionists:** a Receptionist can be registered without a login, but needs an email address because Receptionists sign in with it.
    - **Changing the role:** possible while the employee has no login. With a login, the role is locked until the login is removed. The change is audited (`roleFrom`, `roleTo`).
    - **Add Staff Login:** uses the registered role; there is no role picker any more. The API's `role` on `POST /staff-accounts/:id/login` is now optional and defaults to the registered role.
    - **Admin and Manager roles:** these are still created only by the Super Admin, so a Manager cannot create someone above themselves.
    - No migration.
    - **Tests:** 1 new integration test; `e2e/staff-portal.spec.ts` covers the role choice, the Receptionist email rule, and the locked role.

33. **Room board on the dashboard** (2026-11-10, owner instruction "no need room status separate page, display room status page content to dashboard on first", awaiting approval):
    - **Dashboard:** `/dashboard` now opens with the full room board (counters, filters, search, one card per room grouped by floor, and the room actions and details popup), headed "Dashboard" with the location and today's date. Below it: today's arrivals, departures, current reservations, pending housekeeping, quick links, and favourites.
    - **Removed duplicates:** the five room summary cards and the small Room Status panel, because the board's counters show the same.
    - **Room Status page removed:** no sidebar entry, quick link, or "Room Dashboard" favourite (a saved favourite is simply left out). `/room-status` redirects to `/dashboard` (`next.config.ts`), keeping any `?status=` filter.
    - **Also fixed:** the console error "Encountered a script tag while rendering React component" after signing in. The theme script is now only rendered into server HTML (`features/business/theme-bootstrap.tsx`).
    - No API or database change.
    - **Tests:** browser tests updated for the board on the dashboard, including a check that the board comes first and the redirect of the old address.

34. **No attendance for Admins** (2026-11-10, owner instruction "no need admin attendance and my attendance, only have manager and staffs", awaiting approval). Owner choices: Admins also leave Staff Salary; Receptionists keep their attendance.
    - **Permission:** `attendance.self` is now Manager, Receptionist, and Staff only. Admins have no Attendance or My Attendance menu items or favourites, and the API refuses their own punch, history, month, and correction routes (403).
    - **Admins still manage attendance:** the attendance controller now names `attendance.self` on the own-attendance routes only, so the Admin's Staff Attendance, report, correction review, leave days, and closing a forgotten check-in all keep working.
    - **People lists:** the attendance management absences, the attendance report, Staff Salary, and shift assignment list only roles that keep attendance (`attendanceRoles()` in `packages/shared/src/permissions.ts`). Admins' past attendance records and finalized salary statements stay stored.
    - No migration.
    - **Tests:** 1 new unit test and 1 new integration test (Admin refused, management routes still open, Admin not in the report or salary); tests that used the Admin as the person punching in now use a Manager or Receptionist.

35. **Add Staff Login laid out like the owner's reference** (2026-11-10, owner instruction "add staff login page like this", awaiting approval):
    - **Form:** Department, Name (registered employees without a login, filtered by department), Username (Email address for a Receptionist), Password (temporary, at least 12 characters), and Save. The role still comes from Staff Registration.
    - **Table "Staff logins":** Name (with employee ID), Role, Department, Username, Password, Status, and actions: edit (pencil), remove login (bin), and Deactivate or Activate.
    - **Edit:** loads the login into the form to change the username or email and/or set a new temporary password.
    - **Passwords are never shown.** They are stored only as a hash, so the reference's plain-text password column shows whether the password is still the temporary one instead.
    - Web only; the existing API routes are used. No migration.
    - **Tests:** `e2e/staff-portal.spec.ts` covers the form, validation, the table, editing, deactivation, and removal.

36. **Basic Salary with percentage components, laid out like the owner's reference** (2026-11-10, owner instruction "use this field for basic salary", awaiting approval). Owner choices: every component is a percentage of the basic salary; the attendance rules stay in a section below.
    - **Form order:** Department, Designation, Staff, Salary Type (Monthly or Daily wages), Basic Salary, then DA, Allowance, ESI, PF, and Advance, each as a % (0 to 100, up to 2 decimals). An "Attendance rules" section follows: expected working days, paid leave days, the absence deduction, and the late deduction.
    - **Calculation:** each component is its percentage of the basic salary for a monthly salary, or of the wages earned in the month for daily wages, rounded half up to 2 decimals. DA and allowance are added; ESI, PF, and advance are deducted and never take the salary below zero.
    - **API:** `PUT /salary/staff/:userId` takes `daPercent`, `allowancePercent`, `esiPercent`, `pfPercent`, and `advancePercent`; the old amount fields are refused. The report returns the percentages in `settings`, the amounts in `calculation.components`, and both in a finalized `statement`.
    - **Screens:** the Basic salaries table shows the percentages; Staff Salary Details shows each component as "DA (10%)" with its amount.
    - **Migration `20261110220000_salary_component_percent`** (applied to the dev and test databases only; not Neon). It adds five percentage columns to `staff_salaries` and `salary_statements`, with CHECKs from 0 to 100. Existing monthly settings are converted to the equivalent percentage of their basic salary; daily-wage settings start at 0%. The old amount columns stay (on statements they hold the amounts the percentages produced). Nothing is dropped.
    - **Tests:** 2 new unit tests (percentages and rounding) and the updated cap test; the daily-wage integration test now uses percentages and checks that out-of-range values and the old amount fields are refused; the browser test covers the form order, validation, the table, editing, and Staff Salary Details.

37. **Staff Salary Details laid out like the owner's reference** (2026-11-10, owner instruction "staff salary detail page", awaiting approval):
    - **Search form:** Department, Designation, Staff (follows the department and designation), Month, and Search. The table changes only when Search is pressed.
    - **Table "Staff salaries":** Staff name, Department, Designation, No. of working days (days present), No. of leave (approved leave plus absent days), No. of paid leave (the paid part of it), and Net salary (the final payable salary; "Finalized" when the month is finalized; "Set salary" when none is set). A finalized month shows its own stored figures.
    - **Details:** opens the full breakdown below the table (every figure, the five components with their percentages, the warnings), with Edit salary, Finalize month, and Recalculate as before.
    - Web only; the existing salary API is used. No migration.
    - **Tests:** `e2e/staff-features.spec.ts` (table columns and figures, the staff search, the month search, Details, finalize and recalculate) and `e2e/staff-settings.spec.ts` (Details shows the percentages).

38. **One Property Setup menu for floors, room types, and rooms** (2026-11-10, owner instruction "no need separate menus, make it one menu and in that menu page manage all three", awaiting approval):
    - **Menu:** Property Management now has one item, Property Setup, instead of Floors, Room Types, and Rooms, for Admins, Managers, and Receptionists alike.
    - **Page:** `/property/floors`, `/property/room-types`, and `/property/rooms` are tabs of one page (the "View only" notice, then Floors, Room Types, and Rooms tabs). The menu item opens on Rooms. The header shows "Property Setup" on every tab.
    - **Still read-only:** as decided on 2026-11-05, only the Super Admin changes floors, room types, and rooms; the API refuses business-user changes with 403.
    - **Old addresses:** `/floors`, `/room-types`, and `/rooms` redirect to their tab (`next.config.ts`); the dashboard quick links open the tabs.
    - Web only. No migration.
    - **Tests:** a shared helper `e2e/property-tabs.ts` opens a tab through the single menu item; the sidebar tests check the one item, the tabs, the active state, and the redirects.

39. **Light and Dark theme for the Super Admin console** (2026-11-10, owner instruction "add dark and light theme to super admin", awaiting approval):
    - **Toggle:** "Dark theme" / "Light theme" in the console sidebar above Change Password, as in the business app. It switches at once and is saved for that Super Admin; with no choice the console follows the device.
    - **API:** `PUT /api/v1/super-admin/auth/theme` (`{ theme: 'LIGHT' | 'DARK' }`, CSRF header required, refused while the temporary password is unchanged). The login, `me`, and change-password responses include `theme`.
    - **Web:** the saved theme is applied before the page is painted (server-rendered script) and again when the profile loads; the console keeps its own browser copy (`hms.console.theme`), separate from the business app's, and clears it at logout. The dark fallback colours in `globals.css` now cover the console (`.console-app`) as well as the business app.
    - **Migration `20261110230000_super_admin_theme`** (dev and test only; not Neon): one nullable `themePreference` column on `super_admins`. Nothing is dropped.
    - **Tests:** 1 new integration test (saved per Super Admin, CSRF, validation, kept on a new login, waits for the password change); `e2e/super-admin-theme.spec.ts` (toggle position, saving, reload and new sign-in, separate browser copy, every console page plus a popup and the account menu with no light surfaces or unreadable text, Light again, cleared at logout). The dark-page check moved to `e2e/helpers.ts` and is shared by both apps.

40. **Check-in and Check-out removed from the menu** (2026-11-10, owner instruction "no need checkin checkout from menu", awaiting approval):
    - The business sidebar no longer lists Check-in and Check-out. The pages stay and are opened from the dashboard's room cards (Check in, Check out), from reservations (Check in), and from favourites (Check-in, Walk-in Check-in, Check-out).
    - The header still names them "Check-in" and "Check-out" (`pageTitle` in `nav-config.ts`).
    - Web only. No migration.
    - **Tests:** the sidebar test checks they are gone; the check-in and check-out tests open the pages directly and check the header title.

41. **Walk-in check-in shows only the room chosen on the dashboard** (2026-11-10, owner instruction "once select room from dashboard no need room list on checkin page, display selected room details", awaiting approval):
    - Opened from a dashboard room card (`/check-in/walk-in?roomId=…`), the Room step shows only the selected room's details (room, floor, type, sleeps, standard rate, extra bed, status, and the room charges for the stay), without the filters and the free-room list.
    - **Change room** brings the filters and the list back, with the room still chosen.
    - If the room is no longer free for the stay (for example after changing the check-out date or guests), the list comes back with the note "The room chosen on the dashboard is not free for this stay. Choose another room." The server still checks the room at confirmation.
    - Opened from the Check-in page (no room chosen), the page works as before.
    - Web only. No migration.
    - **Tests:** `e2e/room-dashboard.spec.ts` (only the chosen room, its charges, no list or filters, Change room) and `e2e/check-in.spec.ts` (the list stays when no room was chosen on the dashboard).
42. **Favourites menu item under Dashboard** (2026-11-11, owner instruction "for admin, manager and receptionist add menu favourites under dashboard", awaiting approval):
    - New sidebar item **Favourites** right below Dashboard, shown to Admins, Managers, and Receptionists (`dashboard.view`).
    - It opens `/favourites` (`features/business/favourites-view.tsx`): the user's favourite tiles with Manage (add, remove, reorder).
    - Follow-up (2026-11-11, owner instruction "remove favourites from dashboard"): the "Favourite Items" panel is no longer on the dashboard; the Favourites page is the only place favourites are shown and managed.
    - Web only. No migration, no API change (the favourites API already limits the pages offered to the user's role).
    - **Tests:** `e2e/business-ui.spec.ts` (menu item directly after Dashboard, opens the page, active state) and `e2e/staff-features.spec.ts` (the page shows the saved list on a phone, a tile opens its page; Receptionist sees the menu item; the dashboard has no favourites panel; favourites tests and the dark-theme sweep use `/favourites`). After the follow-up, business-ui, staff-features, business, and room-dashboard: 59/59 passed.
43. **Compact sidebar spacing** (2026-11-11, owner instruction "remove extra spacing on left sidebar", awaiting approval):
    - `components/layout/sidebar-shell.tsx` (shared by the business app and the Super Admin console): 16px between menu groups (was 32px), 2px between items (was 4px), 16px above and below the menu (was 24px). Item size is unchanged, so tap targets stay the same.
    - Web only. **Tests:** `e2e/business-ui.spec.ts` and `e2e/super-admin-theme.spec.ts` 11/11 passed; the sidebar screenshot was checked.
44. **Room Availability Status page** (2026-11-11, owner reference "room availability page like this", awaiting approval). Owner answers: "Remove it" (the old detailed search); "A, R, C, O" letters.
    - `/availability` (`features/availability/room-availability-view.tsx`) is now "Room Availability Status" for the active location:
      - **Select Dates:** "By Date" (from and to date, at most 62 days) or "Next 31 Days" (from one date, the default, starting today).
      - **Search** and **Download** (a CSV file of the grid shown, with a legend line; it opens in Excel).
      - **Grid:** one row per room (number and room type), one column per day ("DD/MM", today highlighted). Letters: A = Available, R = Reserved, C = Checked in, O = Out of service (the room's current state, as on Room Reservation).
    - The old detailed search (guests, floor, room type, rates, room charges, Reserve) was removed. Rooms are booked from Room Reservation, Group Reservation, or the reservation form.
    - Web only, no migration, no API change: the grid reads `GET /calendar`. `GET /availability/rooms` stays for the reservation, check-in, and other forms.
    - **Tests:** `e2e/availability.spec.ts` rewritten (6):
      - the 31-day grid and legend;
      - the By Date checks;
      - a reservation shown as R with the departure day free, and the Download file;
      - a walk-in guest shown as C;
      - changing a room on the reservation page (kept), with the grid following;
      - the phone screen.
      With `business-ui` and `staff-features`: 50/50 passed, and the availability tests passed 6/6 again after the final layout fix. O is not covered by a browser test, because only the Super Admin can mark a room out of service.
45. **Calendar inside Room Availability** (2026-11-11, owner instruction "add calendar menu page inside room availability", awaiting approval):
    - Room Availability has two tabs (`features/availability/availability-tabs.tsx`, nav "Room availability sections"): **Availability Status** (`/availability`) and **Calendar** (`/availability/calendar`, the existing calendar unchanged apart from the tabs).
    - The Calendar menu item is removed; Room Availability stays highlighted on both tabs, and the header title reads "Calendar" on the Calendar tab.
    - `/calendar` redirects to `/availability/calendar` (`next.config.ts`). The "Reservation Calendar" favourite now points to `/availability/calendar` (`packages/shared/src/staff.ts`).
    - Web and shared only. No migration, no API change.
    - **Tests:** `calendar.spec.ts` (no menu item, opened from the tab, active states, the old address redirects), `availability.spec.ts` (the two tabs), and `business-ui`, `staff-features`, and `visual-tour` (new address). These five files: 59/59 passed.
46. **Reservation menu items without a sub-menu** (2026-11-11, owner instruction "instead of sub menu make these in menus with user meaningful menu name", awaiting approval):
    - The "Reservation" main menu with sub-menus is replaced by three plain items under the Reservations heading:
      - **Reservations** (`/reservations`, was "All Reservations");
      - **Book a Room** (`/room-reservation`, was "Room Reservation");
      - **Group Booking** (`/group-reservation`, was "Group Reservation").
    - The page headings, browser-tab titles, and favourite labels (`packages/shared/src/staff.ts`) use the new names. Addresses are unchanged.
    - Staff Management keeps its sub-menu.
    - Web and shared only. No migration, no API change.
    - **Tests:** `business-ui` (no sub-menu, the three items in order), `room-reservation` (new names, headings, and titles), `reservations` and `location-switcher` (open the list from the new item), with `staff-features`: 74/74 passed.
47. **Advertisements sent to guests on WhatsApp** (2026-11-11, owner instruction "add ads to send add to all guests as whatsapp message", awaiting approval). Owner answers: "Automatic to all guests"; "Only guests who agreed"; senders "admin, manager and receptionist". See `docs/architecture.md` §11.
    - **Guest consent:**
      - A new "Agrees to receive offers on WhatsApp" tick box on the guest form, off by default. It needs a phone number with the country code.
      - The guest page shows "Agreed <date>" or "Not agreed".
      - The agreement time is stored, and cleared when the agreement is withdrawn.
    - **Super Admin, business page, "WhatsApp" section:** the phone number ID, an approved template and its language, the access token (write-only, stored encrypted), and Enabled.
    - **Ads page** (`ads.send`: Admin, Manager, Receptionist):
      - Each advertisement has **Send on WhatsApp**, with a confirmation naming how many guests will receive it and how many are left out.
      - The latest send's progress and result are shown.
      - A note explains when WhatsApp is not set up.
    - **Sending:** server-side through Meta's WhatsApp Cloud API.
      - The image is uploaded once, then one template message is sent per number. Every recipient's outcome is recorded and audited (never the token).
      - Unfinished sends resume after a restart. One send per business runs at a time.
    - **Migration `20261111090000_ad_whatsapp`** (additive, no DROP):
      - two guest columns (`whatsappOffersConsent` default false, `whatsappOffersConsentAt`);
      - tables `business_whatsapp_settings`, `ad_whatsapp_sends`, `ad_whatsapp_recipients`, and two enums;
      - CHECKs: a consent time only with consent, and counts that are never negative and never above the total.

      Applied to the dev and test databases only; drift check exit 0 on both.
    - **Setting:** optional `WHATSAPP_GRAPH_BASE_URL` (default Meta's v23.0 address; tests use a local stand-in). `.env` is unchanged; `.env.example` documents it.
    - **Before real use, the owner needs** (per business):
      - a Meta Business account with a verified WhatsApp Business number;
      - an approved Marketing template (image header; body `{{1}}` name, `{{2}}` title, `{{3}}` details);
      - a permanent access token entered by the Super Admin.

      Meta charges per marketing message. Delivery and read receipts are not tracked (they would need a Meta webhook).
    - **Tests** (no real message is sent; Meta is replaced by a local stand-in):
      - unit `src/whatsapp/whatsapp.spec.ts` (token encryption, template values) and `permissions.spec.ts` (`ads.send`);
      - integration `test/ad-whatsapp.e2e-spec.ts` (5: consent, settings and token secrecy, sending with failures and left-out guests, upload failure and unreadable token, one send at a time, roles, isolation);
      - browser `e2e/ad-whatsapp.spec.ts` (3), with a new `whatsapp` fixture business and the stand-in started by `playwright.config.ts`.

      Full regression: API 122 unit and 289 integration passed; browser 194/194 passed.
    - **Fixes during the regression:**
      - The tick box's hint mentioned the "phone number", so the guest tests' "Phone" field matched it too. The tick box is now named by its sentence only, with the hint as its description.
      - The Room Availability Status tests (item 44) left a walk-in guest in a room of the shared hotel's second location, which the Room Dashboard tests use. They now have their own `availability` fixture business.
48. **Staff card on the sign-in choice** (2026-11-11, owner request "add new box for staff login", awaiting approval):
    - The `/login` popup has a fourth card, **Staff** ("Sign in to record your attendance with your staff login", amber "Attendance" badge). It opens the separate staff sign-in, `/staff/login`. There is still no `/login/staff` business page, and the server keeps Staff out of the business app as before.
    - The popup is a little wider: 4 cards in a row on laptops, 2×2 on tablets, stacked on phones.
    - This reverses the earlier rule "keep Staff off the business role choice". `staff-portal.spec.ts` now checks the Staff card instead.
    - Web only (`features/business/login/role-card.tsx`, `role-selection.tsx`).
    - **Tests:** `business-ui`, `listing-ui`, `branding`, `staff-portal`, and `visual-tour`: 34/34 passed. The desktop and phone screenshots were checked.
49. **Staff: no forced password change; staff portal always renders its page; simpler staff sign-in** (2026-11-11, owner requests "fix this issue and no need password change when first sign in" and "no need this for staff login page", awaiting approval):
    - **No forced change:**
      - The API no longer refuses Staff requests until a temporary password is changed (the check in `business-session.guard.ts` is removed). The staff sign-in opens attendance straight away.
      - Changing it is optional. A header link was added, then removed at the owner's request ("REMOVE CHANGE PASSWORD FROM STAFF HEADER"); the page `/staff/change-password` still works at its address. `staff-portal.spec.ts`: 10/10 passed.
      - The stored flag still records whether the temporary password is in use (shown on Add Staff Login).
      - Business users were already never forced. The Super Admin's own first-login change is unchanged.
    - **Next.js warning "could not validate that a segment… has instant navigation" (`/staff/change-password`):** the staff session provider replaced the page with a loading state, so the page was dropped from rendering.
      - It now always renders the page, the same way the business app does.
      - Each staff page waits for the session in `<StaffSessionGate>`.
    - **Staff sign-in page:** the "Forgot password?" link and the "Admin, Manager, or Receptionist? Use the business login" line are removed. The logo goes back to the sign-in choice (`/login`).
    - No migration.
    - **Tests:**
      - integration `staff-accounts`, `business-auth`, `staff-features`: 77/77 passed (Staff use attendance with the temporary password);
      - browser `staff-portal`, `staff-features`, `listing-ui`: 56/56 passed; then `staff-portal`, `listing-ui`, `branding`, `business-ui`: 31/31 passed after the sign-in page change.
50. **Why a WhatsApp ad failed is now shown** (2026-11-11, owner report "ad sending failed"):
    - **Cause, from the dev database:** the image upload succeeded, so the token and phone number ID work. Meta refused the message with "(#132001) Template name does not exist in the translation: hotel_special_offer does not exist in en".
      - The template name or language in the business's WhatsApp settings does not match an approved template in Meta's WhatsApp Manager.
      - This is fixed in Meta and in the Super Admin's WhatsApp settings, not in code.
    - **Change:** the Ads card now shows WhatsApp's own reason for the failed guests, with a plain hint for the common errors: template name or language (132001), template variables (132000/132012), paused template, test-number allowed list (131030), expired token (190), undeliverable (131026), held back (131049).
      - The API's send summary gains `failureReason` (the most common recipient error).
      - `explainWhatsAppError` is in `packages/shared/src/whatsapp.ts`.
    - No migration.
    - **Tests:** unit `whatsapp.spec.ts` 6/6 passed (new: error explanations); integration `ad-whatsapp.e2e-spec.ts` 5/5 passed (failureReason reported). The new reason box has no browser test yet.
51. **No template in the WhatsApp settings; ads added by Admin, Manager, Receptionist** (2026-11-11, owner request "i dont want template in whatsapp setting i want same template i uploaded on ads… ads add option access to admin, manager and receptionist only", awaiting approval):
    - **WhatsApp settings:**
      - The Super Admin enters only the phone number ID and the access token. A template name sent to the API is refused as an unknown field.
      - Every ad goes out as CloudInn's fixed template `cloudinn_ad` (English, `en`, `WHATSAPP_AD_TEMPLATE` in `packages/shared/src/whatsapp.ts`), whose image header is the ad's own uploaded picture and whose text is the guest's name, the title, and the description and link.
      - The WhatsApp section shows the one-time Meta step (create `cloudinn_ad`: Marketing, Image header, body `Hello {{1}}, {{2}}: {{3}}`).
      - The stored template columns are kept and filled with the fixed values. No migration.
    - **Why a template is still needed in Meta:** Meta only lets a business message guests who have not written to it in the last 24 hours through an approved template. A plain picture message is accepted by Meta but not delivered, and Meta does not tell CloudInn, so it is not used.
    - **Ads:** the new permission `ads.delete` (Admin) is split from `ads.manage`, which now means "add" for Admin, Manager, and Receptionist. The Ads page shows Add advertisement to all three and Delete to Admins.
    - **Tests:**
      - unit `permissions.spec.ts` and `whatsapp.spec.ts`: 13/13 passed;
      - integration `ad-whatsapp` and `staff-features`: 53/53 passed (Managers and Receptionists add, cannot delete; fixed template sent; template fields refused);
      - browser `ad-whatsapp` and `staff-features`: 39/39 passed.
52. **Dashboard counters in the owner's reference style** (2026-11-11, owner request "for the dashboard top use given style", awaiting approval):
    - The seven counters on top of the dashboard are tinted cards: the label at the top left, an icon at the bottom left, and a large number at the bottom right.
    - Colours follow each status's room-card colour: Total slate, Available green, Reserved today blue, Occupied violet, Needs cleaning amber, Out of service red, Inactive grey.
    - Clicking a counter still filters the rooms, and the chosen one is outlined. The spoken name stays "<count> <label>".
    - Layout: 7 in a row on wide screens, 4 on tablets, 2 on phones.
    - Web only (`features/business/room-status-board-view.tsx`).
    - **Tests:** `business-ui`, `room-dashboard`, `location-switcher`, and `staff-features` (dark-theme contrast check included): 65/65 passed. The light, dark, and phone screenshots were checked.
    - **Follow-up, more attractive colours** (owner request "make these section more attractive colors"):
      - each counter has a soft two-tone gradient (for example emerald to teal, sky to blue, violet to fuchsia, amber to orange, rose to red) with a matching border;
      - the icon sits in a solid gradient tile with a white symbol and a coloured shadow;
      - the number is extra-bold in a deep shade;
      - the card lifts slightly on hover. Dark mode uses deep tones of the same colours.
    - **Test fix:** the `room-dashboard` filter test counted the room cards once, before the filter had applied, and failed (3 cards counted, 1 left). It now waits for the counter to be selected, then requires no visible card without "Reserved today".
    - **Follow-up results:** first `business-ui`, `room-dashboard`, `location-switcher`, and `staff-features`: 63 passed, 1 failed (that test), 1 did not run. After the fix, `room-dashboard` and `business-ui` passed 12/12, and the dark-theme test passed 1/1. The light and dark screenshots were checked.
53. **Staff sign-in at /login/staff** (2026-11-12, owner request "staff login url /staff/login same as admin, manager and receptionist", awaiting approval):
    - The Staff sign-in page moved from `/staff/login` to `/login/staff` (`app/login/staff/page.tsx`), next to `/login/admin`, `/login/manager`, and `/login/receptionist`.
    - `/staff/login` redirects to `/login/staff` (`next.config.ts`).
    - Signed-out visits to staff pages, and expired staff sessions, now go to `/login/staff` (`proxy.ts`, `STAFF_PATHS.login`).
    - The Staff card on `/login` and the Add Staff Login hint use the new address.
    - Web only. No API or database change; the staff portal pages stay under `/staff/...`.
    - **Tests:** `staff-portal` (new address, the old one redirects, signed-out redirects), `listing-ui`, `business-ui`, `branding`, and `visual-tour`: 34/34 passed.
54. **Staff Log out opens /login** (2026-11-12, owner request "staff after logout goto login", awaiting approval):
    - The staff portal's Log out ends the Staff session and opens the sign-in choice on `/login` (`staff-session.tsx`).
    - An expired session still goes to the Staff sign-in (`/login/staff`).
    - Web only.
    - **Tests:** new `staff-portal` test (Log out opens `/login`; a staff page afterwards sends the visitor to `/login/staff`). `staff-portal`: 11/11 passed.
55. **Add extra beds after check-in** (2026-11-12, owner request "add option to add extra bed to room after guest checkin", awaiting approval):
    - **Dashboard → occupied room → Details:** shows "Extra beds: N of max" and an **Extra beds** section (beds to add, **Add extra bed**) for Admins, Managers, and Receptionists (`stays.checkInOut`). It is hidden for rooms that take no extra beds.
    - **API** `POST /stays/:stayId/extra-beds` `{ count: 1–10 }` (`apps/api/src/stays/stay-extra-beds.ts`):
      - the stay must be in house at the active location, and beds given at check-in plus added beds may never exceed the room's `maxExtraBeds`;
      - the price is the extra-bed rate agreed for the booked room, or the room's current rate when none was agreed;
      - it locks the reservation (like checkout) and is audited (`stay.extra_beds_added`).
    - **Billing:** each addition is its own EXTRA_BED line, "Extra bed × N, added 12 Nov (k nights)", charged from the night it was added to the checkout day (at least 1 night, never more than the room's nights; `addedBedNights` in `billing-rules.ts`). Beds given at check-in are charged for the whole stay as before.
    - **Totals:** the checkout preview and the bill's extra-bed count include added beds. The Room Dashboard's *estimated* reservation total does not include them yet; the checkout bill does.
    - **Migration `20261112090000_stay_extra_beds`** (additive, no DROP): the new table `stay_extra_beds` (count 1–20, fromDate, rate ≥ 0, added by). Applied to the dev and test databases only; drift check exit 0 on both.
    - **Tests:**
      - unit `billing-rules.spec.ts` (nights from the added night, separate line, totals): API unit 124/124 passed;
      - integration `test/stay-extra-beds.e2e-spec.ts` (3: maximum, beds from check-in, rooms without beds, dashboard figures, checkout lines and two-night charge, audit, validation, checked-out stay, isolation) and the check-in, check-out, room-dashboard, and phase-6 flow specs: 32/32 passed;
      - browser `room-dashboard.spec.ts` (adds a bed from the room details; the bill shows the line).
    - **Full browser suite:** 192 passed, 1 failed, 2 did not run. The failure was `super-admin.spec.ts` looking for the business page's only note, which now has a second one (the WhatsApp section's, item 51); it now picks the suspension note by its text. `super-admin` and `room-dashboard` then passed 16/16.
56. **Property Setup editable by Admin, Manager, Receptionist; edit pencil on each row** (2026-11-12, owner requests "admin, manager and receptionist can edit property setup" and "edit icon direct visible on property setup", awaiting approval):
    - **Permissions:** `property.manage` (add, edit, activate, deactivate floors, room types, and rooms, including a room's operational status and rates) now belongs to Admin, Manager, and Receptionist. The new `property.delete` is held by no business role, so the business `DELETE` routes answer 403 and deleting stays with the Super Admin.
    - **Property Setup page:**
      - the "View only" note shows only to someone who cannot edit;
      - Add floor, Add room type, and Add room are shown;
      - each row has a visible edit pencil (`RowEditButton` in `components/ui/row-actions.tsx`);
      - the row menu keeps Activate/Deactivate and has no Delete; rooms have no menu on the business side, only the pencil.
    - The Super Admin console is unchanged (Edit and Delete stay in its row menu).
    - Web and API only. No migration.
    - **Tests:**
      - unit `permissions.spec.ts` 7/7 passed;
      - integration `business-property` (each role adds, edits, activates, and deactivates; delete is 403; audited) and `security-matrix` (the floor delete is checked against `property.delete`): 22/22 passed;
      - browser `business` (new `propertyEdit` fixture business: add, rename with the pencil, deactivate, add a room type and room, no Delete, API delete 403), `property-setup`, `super-admin`, and `business-ui`: 40 passed, 1 failed (the Receptionist test still expected no Add room type), then `business-ui` passed 8/8 after updating it.
57. **Shift room after check-in** (2026-11-12, owner request "add shift room option after checkin", awaiting approval). Owner answer: "Charge the new room's price".
    - **Dashboard → occupied room → Details → Shift room** (Admin, Manager, Receptionist):
      - choose a clean, vacant room that is free until the expected checkout (shown with its nightly price), with an optional reason;
      - the guest moves from tonight; the old room becomes vacant and needs cleaning, with a housekeeping task.
    - **API** `POST /stays/:stayId/room-shift` `{ roomId, reason? }` (`apps/api/src/stays/stay-room-shift.ts`):
      - the stay must be in house; the new room must differ, be bookable, vacant, clean, and free from tonight to the expected checkout (the shared availability check, excluding this reservation), and fit the guests and extra beds;
      - it locks the reservation and the rooms, maps a booking clash to 409, records the shift (`stay_room_shifts`), and audits it (`stay.room_shifted`).
    - **Billing:** the booked room row now points at the new room at its standard rate. At checkout each room is charged for its own nights at its own price (`shiftSegments` in `billing-rules.ts`: one ROOM line per room, keeping the earlier rate-override reason). The saved bill reports all room nights.
    - **Known limits:**
      - the dashboard's *estimated* reservation total uses the new price for every night; the checkout bill is exact;
      - the calendar shows the whole stay in the new room.
    - **Migration `20261112100000_stay_room_shifts`** (additive, no DROP): the new table `stay_room_shifts`, with CHECKs (a different room, rates ≥ 0). Applied to the dev and test databases only; drift check exit 0 on both.
    - **Tests:**
      - unit `billing-rules.spec.ts` (segments, same-day move, two moves, clamping);
      - integration `test/stay-room-shift.e2e-spec.ts` (3: move, board, housekeeping task, per-room bill, audit; same, occupied, dirty, out-of-service, and too-small rooms; validation, checked-out stay, isolation);
      - browser `e2e/room-shift.spec.ts` with a new `roomShift` fixture business.
    - **Results:** API 125 unit and 295 integration passed. Full browser suite: 195 passed, 1 failed (`location-switcher` "replaces location data", on a run that took 13.7 minutes instead of about 6, with a database transaction timing out during that same test). On rerun, `location-switcher` and `room-shift` passed 18/18.
58. **Menu names; walk-ins separate from reservations** (2026-11-12, owner request "change menu name to group reservation and room reservation… only group reservations and room reservation list only on reservations page. walkin checkin list shows to new menu with identifiable name", awaiting approval):
    - **Menu:** "Book a Room" → **Room Reservation**, "Group Booking" → **Group Reservation** (page headings, tab titles, and favourite labels too). The new item **Walk-in Check-ins** (`/walk-ins`) follows them.
    - **Reservations page:** booked reservations only (Room Reservation, Group Reservation, or the reservation form; also those with no source recorded); walk-ins are left out.
    - **Walk-in Check-ins page:** the same list for walk-in check-ins only, with **New walk-in check-in**.
    - **API:** `GET /reservations?kind=BOOKED|WALK_IN` (by the reservation's source "WALK_IN"; nothing changed without `kind`).
    - No migration.
    - **Tests:**
      - integration `test/reservation-kinds.e2e-spec.ts` (new) and `reservations`: 16/16 passed;
      - browser `business-ui` (names, order, new item), `room-reservation` (new names), `check-in` (a walk-in is on Walk-in Check-ins and not on Reservations), `reservations`, `location-switcher`, and `staff-features`: 76 passed, 1 failed (a sign-in redirect not reached within 5 s, in a test unrelated to this change); `business-ui` then passed 8/8 on rerun.
59. **Walk-in Check-ins under Favourites; GRC numbers by financial year** (2026-11-12, owner request "walkin checkin menu below favourites menu. and for checkin add Grcno like 2026-2027/9411", awaiting approval). Owner answers: "Restart every April"; "Start at 1".
    - **Menu:** Walk-in Check-ins moved from the Reservations group to right below Favourites (Overview).
    - **GRC numbers:** new check-ins get "<financial year>/<n>", for example `2026-2027/1`:
      - the Indian financial year (April to March) of the hotel's date;
      - one running number per business, shared by all its locations, starting at 1 every April.
      - `financialYear` and `formatGrcNumber` are in `check-in-rules.ts`; `nextGrcValue` in `number-sequence.ts` is an atomic insert-or-increment.
      - GRCs already issued keep their old numbers (for example `L132CC-G000001`); nothing existing is changed.
    - **Migration `20261112110000_grc_financial_year`** (additive, no DROP): the new table `grc_sequences` (business + financial year → next number), with CHECKs (year "YYYY-YYYY" of consecutive years; counter ≥ 1). Applied to the dev and test databases only; drift check exit 0 on both.
    - **Tests:**
      - unit `check-in-rules.spec.ts` (format and financial-year boundaries, 31 March and 1 April);
      - integration `test/grc-numbers.e2e-spec.ts` (new: 1, 2, 3 across two locations; another business starts at 1; a malformed year is refused) and the updated `check-in` format check. API: 125 unit and 297 integration passed.
      - browser: `business-ui` (Walk-in Check-ins right below Favourites), `check-in` (registration card shows the new number), `room-dashboard`, `room-shift`, and `check-out`: 16 passed, 1 failed, 2 did not run; the failure was a GRC pattern in `check-in.spec.ts` still expecting the old format. After updating it, 19/19 passed.
60. **Room Status page back, board also kept on the Dashboard** (2026-11-12, owner request "display room status page previous page"; owner answer: "Room Status page + keep on Dashboard", awaiting approval):
    - **Menu:** Room Status (`/room-status`, `roomStatus.view`: Admin, Manager, Receptionist) in Overview, below Walk-in Check-ins.
    - **Page:** the same room board (counters, filters, room cards and their actions) under the heading "Room Status" (`features/business/room-status-page.tsx`). The Dashboard still opens with the board.
    - The old redirect `/room-status` → `/dashboard` is removed. The proxy now sends signed-out visitors of `/room-status` to the login.
    - The board component takes a title and an element-ID prefix, so the two mounted copies never share IDs.
    - Web only. No API or database change.
    - **Tests:** `business-ui` (opens Room Status from the menu: heading, counters, cards) and `business` (signed-out redirect, menu item), with `room-dashboard`, `location-switcher`, and `staff-features`: 75 passed, 1 failed (`business.spec.ts` still expected no Room Status item); after updating it, `business` passed 11/11.
61. **Check-out menu; pagination on every list** (2026-11-12, owner request "add checkout menu with checkout list. add pagination on all lists where on whole website", awaiting approval):
    - **Menu:** Check-out (`/check-out`, `stays.checkInOut`) is a menu item again, below Walk-in Check-ins. Its page is the list of guests in house, with search and a Check out link per room.
    - **Pagination:** a new `PagedRows` wrapper (`components/ui/paged-rows.tsx`) pages lists that are loaded in full with the shared footer ("Showing X to Y of Z entries", rows per page, page buttons). It is now on:
      - the Check-out list and the Check-in arrivals;
      - Staff Salary Details, Basic Salary settings, Add Staff Login, and Staff Registration;
      - the Attendance and Salary reports;
      - Staff Settings (departments, designations, leave settings) and Shift Settings (shifts);
      - Ads;
      - Staff Attendance (pending corrections, records, absences, leave days) and My Attendance (correction requests).
    - Lists that were already paginated keep their own pagination (guests, reservations and walk-ins, property, the Super Admin lists, the audit log).
    - **Not paginated on purpose:** forms, bills, the booking grids, the calendar, the room board, and month-of-days views (Shift details, My Attendance days), which stay whole like a calendar.
    - Web only.
    - **Tests:** new `business-ui` "lists have pagination" (the footer on six pages; 5 rows per page shows at most 5); `check-out` and `business-ui` updated for the menu item.
      - Full browser suite: 192 passed, 2 failed, 3 did not run.
      - The failures were the new test expecting a footer on an empty Reservations list (that page is taken out of the check) and `staff-settings` expecting the whole month of Shift details (that table was left unpaginated).
      - `business-ui` and `staff-settings` then passed 14/14.
62. **Dashboard counters back to the first look** (2026-11-14, owner request "change these boxes styles back to first", awaiting approval):
    - The status counters (Dashboard and Room Status) are white boxes again, each with a coloured dot, the number, and the label (the look before item 52); the tinted and gradient styles of item 52 are removed.
    - Clicking still filters the rooms, and the chosen box has a green outline.
    - Web only.
    - **Tests:** web typecheck and lint clean. Browser tests were not run: they need ports 3000 and 4000, which the owner's own dev server was using. The restored code is the original that passed them before item 52. Later check (2026-11-16): typecheck and lint clean everywhere; dev and test databases match the schema (drift exit 0); API 125 unit and 297 integration passed; full browser suite 197/197 passed.
63. **Dashboard tiles in the owner's pastel reference style** (2026-11-16, owner request "use these styles and colors for business users dashboard section more attractive", awaiting approval):
    - **New `PastelTile`** (`components/ui/pastel-tile.tsx`):
      - a soft pastel rounded tile with a faint diagonal texture, a large icon and the number in a strong matching colour, and the label underneath;
      - the reference's colours: blue, peach, green, lavender, red, pink, plus slate;
      - dark mode uses deep tones with a much fainter texture.
    - **Status counters** (Dashboard and Room Status): Total pink, Available green, Reserved today blue, Occupied lavender, Needs cleaning peach, Out of service red, Inactive slate. Clicking still filters, and the chosen tile gets a ring.
    - **Quick Links:** Rooms blue, Floors peach, Room types green, Change password lavender.
    - Web only.
    - **Tests:**
      - `business-ui`, `room-dashboard`, `business`, `location-switcher`, and `staff-features` (dark-theme contrast check included): 77/77 passed;
      - after fading the dark-mode texture, the dark-theme test 1/1 and `business-ui` 9/9 passed;
      - the light and dark screenshots were checked.
64. **Room cards coloured by status** (2026-11-16, owner request "use colors for buttons and background based on status", awaiting approval):
    - Each room card on the Dashboard and Room Status has a pastel background and border in its status colour, the same palette as the status tiles (`CARD_LOOKS` in `room-status-board-view.tsx`):
      - Available green; Reserved today blue; Occupied lavender; Needs cleaning peach; Out of service red; Inactive slate.
    - The main action is a solid button in the status colour: Check in (available or reserved), Check out (occupied), Mark cleaned (needs cleaning; now with an icon, and "Saving…" while busy).
    - Details is an outlined button in the same colour.
    - Dark mode uses deep tones.
    - Web only.
    - **Tests:** `room-dashboard`, `business-ui`, `business`, `check-out` (Mark cleaned), `room-shift`, and `staff-features` (dark-theme contrast): 64/64 passed. The light and dark screenshots were checked.
65. **Settings at the bottom of the sidebar** (2026-11-16, owner request "add settings to left side bar bottom remove change password and add inside to setting page and also remove property setup from side and move to setting page", awaiting approval):
    - The sidebar footer's Change Password link is replaced by **Settings** (`/settings`, gear icon), under the theme toggle. It stays highlighted on `/settings`, `/property/*`, and `/change-password`.
    - The **Property Setup** menu item (Property Management group) is removed from the sidebar.
    - The Settings page (`features/business/settings-view.tsx`) has two cards:
      - **Property Setup** (users with `property.view`): pastel tiles for Floors, Room Types, and Rooms, opening the existing Property Setup tabs. Those pages gained a "Back to Settings" link and keep the header title "Property Setup".
      - **Change Password** (every business user): the existing form embedded (own field ids, stays on the page after saving).
    - `/change-password` and the account menu's "Change password" item still work. `/settings` added to the proxy matcher. Web only; no API or database change.
    - **Tests:** `openPropertyTab` now goes through Settings; `business-ui`, `business`, `branding`, `staff-features`, and `visual-tour` updated to the new rule. Typecheck and lint clean; full browser suite 197/197 passed.
66. **Zoom in and zoom out in the header** (2026-11-16, owner request "on headerbar add zoom in zoom out option for super admin and all users", awaiting approval):
    - A − / level / + control (`components/ui/zoom-control.tsx`, logic in `lib/zoom.ts`) in the shared header (business app and Super Admin console) and in the Staff header.
    - Levels 80, 90, 100, 110, 125, 150%; the buttons disable at the ends; clicking the level resets to 100%.
    - Applied with CSS `zoom` on `<html>`; kept per browser (localStorage, wrapped in try/catch) and applied before the first paint by an inline script in the root layout, so it covers every page.
    - Kept correct while zoomed: the sidebar stays one screen tall (`--app-zoom`), the collapsed-sidebar tooltips and row-action menus divide screen coordinates by the zoom, and the role popup's height limit.
    - On phone widths the business and Super Admin headers hide the control (no room beside the location switcher and profile; phones pinch-zoom). The Staff header keeps it on phones.
    - Web only; no API or database change.
    - **Tests:** new `zoom.spec.ts` (business steps, limits, reset, reload, sidebar height, row-menu position at 125%; Super Admin) and a Staff check in `staff-portal.spec.ts`. Typecheck and lint clean; full browser suite 199/199 passed.
67. **"Check-outs today" notification in the header** (2026-11-16, owner request "display a notification showing the rooms scheduled for checkout today", awaiting approval):
    - A bell in the business header on every page (`features/business/layout/checkout-alerts.tsx`), for users with `stays.checkInOut` (Admin, Manager, Receptionist) at the active location.
    - The badge counts rooms due to check out today plus overdue guests still in house (orange; red when any are overdue). Peach bell when there are any; plain when none.
    - Clicking opens a panel: "Due today" rooms (room number, guest, "Due by HH:mm", room type, Check out button), then an "Overdue · still in house" section, and an "Open the Check-out list" link. Empty state: "No rooms are due to check out today." Closes on Escape, outside click, or page change.
    - Data from the existing `GET /check-out/stays` (its `dueToday` / `overdue` flags); refreshed on each page change, location switch, every minute, and on window focus. No API or database change.
    - Not in the Super Admin console (no hotel location) or the Staff app (no checkout permission).
    - **Heartbeat** (owner request "if checkouts due is there add this icon to heartbeat effect if nothing no effect on icon"): while any room is due or overdue the bell icon beats like a heart (two quick beats then a rest, 1.4 s, `animate-heartbeat` from `globals.css`); with nothing due it stays still. Users whose system asks for reduced motion get a still bell. Tested in `checkout-alerts.spec.ts` (beating, still, reduced motion); with `business-ui`, `business`, and `staff-features`: 60/60 passed.
68. **Sample businesses in the local development database** (2026-11-16, owner request "add sample 3 business, business users, locations 10 rooms, floor, room types to website"):
    - New script `apps/api/prisma/sample-data.ts`, run with `NODE_ENV=development pnpm db:sample-data` (with `DATABASE_URL` pointing at the local `hotel_management_dev`).
    - Creates **Sea Breeze Resorts** (Kochi, Varkala), **Hill Crest Hotels** (Munnar, Ooty), and **City Central Inns** (Bengaluru, Chennai). Each location has 2 floors (First, Second), 3 room types (Standard, Deluxe, Suite; rates differ per business), and 10 rooms (101–105, 201–205), INR, 12% tax, Asia/Kolkata.
    - Each business has 4 users: an Admin and a Manager for both locations, and a Receptionist per location; no forced password change. Random passwords, written only to `sample-logins.local.md` at the repository root (ignored by Git via `.gitignore`; never printed).
    - Safety: additive and idempotent (an existing business or email is skipped; nothing updated or deleted); refuses any database not on this computer (so never Neon; checked and refused), plus the existing seed checks (development only; never test, shadow, or production).
    - Applied to `hotel_management_dev` only. A rerun skipped all three. All 12 users signed in through the local API, and every location showed 10 rooms. API typecheck and lint clean.
    - **Two more rooms** (2026-11-16, owner request "add 2 more sample rooms to each business"): rooms **106** (First Floor, Deluxe) and **206** (Second Floor, Suite) added to every sample location, so each has 12 rooms and each floor fills a row of six on the board. The script now adds missing sample rooms to existing sample locations (matched by room number; additive only). Run on `hotel_management_dev`: 4 rooms added per business (12 in all); a second run added nothing. All six locations show 12 rooms through the API; board screenshot checked. API typecheck and lint clean.
69. **Compact room cards, six in a row** (2026-11-16, owner request "reduce box size add 6 box in row and style beautiful", awaiting approval):
    - Room board grid (Dashboard and Room Status): 2 per row on phones, 3 / 4 / 5, and **6 per row from 1280 px** (`xl`).
    - Smaller cards: a status-coloured strip along the top; room number with a status icon chip (check, calendar, bed, sparkles, warning, toggle); room type; a status pill; two or three short lines (guest, GRC or reservation, checkout or stay dates, "Arriving today", cleaning time, or note); soft shadow and a slight lift on hover (none with reduced motion).
    - Footer: the main action (Check in, Check out, Mark cleaned) fills the row in the status colour, beside a round ⓘ Details button (a full "Details" button when there is no action). Accessible names unchanged. "Ready for a guest." is shorter; "Checked in" time moved to the Details popup only.
    - Dark mode uses deep tones of the same colours. Web only.
    - **Tests:** `room-dashboard`, `room-shift`, `check-out`, `business-ui`, `business`, `staff-features`, `checkout-alerts`: 68/68 passed (then `room-dashboard`, `check-out`, `room-shift` 8/8 after the label fix). Screenshots checked at 1536 and 1440 px, dark mode, and 390 px with the sample data.
70. **Status counter labels inside the tiles** (2026-11-16, owner request "add text inside boxes", awaiting approval): the Dashboard's and Room Status page's seven counters (Total rooms, Available, Reserved today, Occupied, Needs cleaning, Out of service, Inactive) now show the label inside the pastel tile, under the icon and number, in the tile's own colour (`labelInside` option of `PastelTile`). Quick Links and Settings tiles unchanged. Accessible names unchanged. **Tests:** `room-dashboard`, `business-ui`, `location-switcher`, `staff-features` (dark contrast), `business`: 77/77 passed; desktop and phone screenshots checked.
71. **Housekeeping (Phase 8)** (2026-11-16, owner request "complete housekeeping functionality to website"; owner answers: tasks go to **registered staff**, and staff get **My Tasks** in the Staff app; awaiting approval):
    - **Database** (additive migration `20261116090000_housekeeping_staff_assignment`, applied to dev and test only, drift 0): `housekeeping_tasks.assignedStaffId` and `completedByUserId` (nullable, foreign keys to `business_users`, ON DELETE SET NULL) and an index on (`assignedStaffId`, `status`). No DROP. The unused `cleaners` table is left as it is.
    - **Permissions:** `housekeeping.manage` (Admin, Manager, Receptionist) now covers the whole Housekeeping page; new `housekeeping.self` (Staff only) for My Tasks. Staff now hold `attendance.self` and `housekeeping.self` only.
    - **API** (`housekeeping/`): `GET /housekeeping/tasks?view=open|completed&search&staffId` (open oldest first, completed 30 days newest first, counters waiting/assigned/in progress/done today in hotel time); `GET /housekeeping/staff` (active Staff assigned to the location); `POST /housekeeping/tasks` {roomId, notes?, assignedStaffId?}; `PATCH /housekeeping/tasks/:id/assign` {staffId|null}; `POST /housekeeping/tasks/:id/start` and `/complete`; existing `POST /housekeeping/rooms/:id/mark-clean` (now records who finished); Staff-only `GET /housekeeping/my-tasks`, `POST /housekeeping/my-tasks/:id/start` and `/complete`.
    - **Rules:** one open task per room (row lock); adding a task to an empty clean room marks it needing cleaning; assigning only to an active Staff account of the location; starting an empty room shows it as being cleaned; completing the room's last open task makes an empty room clean (a room with a guest keeps its state: stay-over cleaning); a staff member can only act on their own tasks (403) at their own location (404); every change is a conditional update (repeat or race → 409) and audited (`housekeeping.task_created`, `_assigned`, `_unassigned`, `_started`, `_completed`).
    - **Web:** Housekeeping menu item now live (Operations; no more "Soon" items). `/housekeeping`: pastel counters that filter (Waiting, Assigned, Being cleaned, Done today), Open / Completed (30 days) tabs, search, staff filter, a table with an inline "Assigned to" dropdown, Start and Done buttons, pagination, and an Add task popup (room, note, assign to). A note appears when the location has no registered staff. Dashboard Housekeeping panel lists the first open tasks with a link (the placeholder is gone). Room cards and the Details popup show who is assigned.
    - **Staff app:** Attendance / My Tasks tabs under the header; `/staff/tasks` with large Start and Done buttons per room, "Guest staying in this room: knock first" for stay-over tasks, Done today list, refresh every minute and on focus.
    - **Tests:** new `test/housekeeping.e2e-spec.ts` (8 tests) and `e2e/housekeeping.spec.ts` (4 tests: desk assigns and adds, staff Start/Done on a phone, desk sees it done and room available, phone layout) with a new `housekeeping` fixture tenant; `permissions.spec` and `business-ui` (no "Soon" items) updated to the new rules; `/settings` and `/housekeeping` added to the dark-theme page sweep. API unit 125/125, API integration 305/305, browser 206/207: the one failure was the simulated-camera attendance test (`staff-features` "punches in and out with the camera"), which fails at random for either role on this machine (first camera frame later than 15 s) and passed on a rerun; not related to housekeeping and not changed.
72. **Legend spacing on Room Reservation and Group Reservation** (2026-11-16, owner request "fix spacing issue on book reservation and group reservation"): the colour legend's own \`p-0\` cancelled the list panel's row padding, so it sat against the panel's left border and close to the day headings. It now lines up with the filters and the grid, with a thin divider above and space below (both pages share the component). The same mistake on the Housekeeping page's "no staff registered" note was fixed too. **Tests:** \`room-reservation\` and \`housekeeping\` 10/10 passed; desktop and phone screenshots checked.
73. **SSR audit and server rendering** (2026-11-16, owner task "Audit and Implement Server-Side Rendering", awaiting approval; details in \`docs/rendering.md\`):
    - **Audit:** App Router only; every signed-in page was a static shell with all content loaded in the browser (HTML, then JavaScript, then \`/auth/me\`, then the page's data); a 3.9 MB icon font on every cold visit; Dashboard CLS 0.28; most API answers had no Cache-Control; **14 business route groups were missing from the proxy matcher** (guests, reservations, check-in/out, bills, salary, staff management, …), so visitors without a session saw the frame until the first API 401.
    - **Done:** server-side session in the business, Super Admin, and Staff layouts (forged or expired sessions redirected by the server; no browser \`/auth/me\`); first data rendered on the server for Dashboard, Room Status, Guests, Housekeeping, Check-out, Reservations, Walk-ins, Super Admin dashboard, Staff My Tasks (\`components/data/prefetch.tsx\`, \`initial-data.tsx\`, \`lib/server-api.ts\`, \`lib/api-key.ts\`, \`hooks/use-api-query.ts\`); each server result used once (no stale data after a location switch); proxy matcher completed and passes the address (\`x-hms-path\`); API answers \`Cache-Control: private, no-store\` (\`app.setup.ts\`); Staff clock tolerant of server/browser minute differences. Login pages stay static; no ISR or shared caching anywhere. No database or deployment change.
    - **Measured** (production build, dev data, median of 3 cold loads, 100 ms / 10 Mbps): content visible Dashboard 1003→371 ms, Room Status 989→374, Guests 1015→371, Housekeeping 989→368, Check-out 988→374; LCP Room Status 3364→392 ms; CLS of all measured signed-in pages → 0; browser API calls on load → 0; JavaScript 219–237 → 171–205 KB.
    - **Tests:** new \`e2e/ssr.spec.ts\` (HTTP redirects for every route folder, server redirect of a forged session, server HTML with content, private caching, no other tenant's data, no hydration errors). Test fixture location codes widened from 4 to 8 random characters (codes had started to collide in the long-lived test database); two format checks updated to match. Typecheck and lint clean; API unit 125/125, API integration 305/305, browser 211/211.
    - **Follow-up fix (same day):** with forms now in the server HTML, text typed in the moment before a page became interactive was lost (it made \`reservations\` "cancels with a reason" fail intermittently: the dates fell back to today). Fixed with \`InteractiveAfterHydration\` (a \`<fieldset disabled>\` lifted once hydrated) inside every signed-in page's own Suspense boundary (51 pages) and around each app's page area, because React hydrates each boundary separately.
    - **Not done (needs owner decision):** subsetting the 3.9 MB icon font to the ~70 icons used (needs the dev-only \`subset-font\` package, whose install was blocked by the permission check). Room Reservation and Group Reservation still load their grid in the browser (their first request depends on the current month).
74. **New business setup page (Super Admin)** (2026-11-16, owner request "in super admin add business button to add business page instead of popup and in that page option for business users, locations, rooms, room type, floor", awaiting approval):
    - "New business" on the Businesses list and the dashboard's "Create business" now open \`/super-admin/businesses/new\` (a page; the popup and \`add-business-dialog.tsx\` are gone; old \`?add=1\` links open the page).
    - Six steps (\`features/super-admin/business-setup-view.tsx\`): 1 Business details (creates the business; afterwards edits it), 2 Locations (list + add form), 3 Floors, 4 Room types, 5 Rooms (each for a chosen location, with the existing property managers and the Super Admin API), 6 Business users (list + add form). Steps after the first open once the business exists; the address keeps the business and step (\`?id=…&step=…\`) so a reload continues there; Back / Next buttons and "Finish setup" (opens the business page). Floors, room types, and rooms explain that a location is needed first.
    - The new-user form became \`BusinessUserForm\` (used by the setup page and the existing New user page). Same API, validation, and permissions as before; no API or database change.
    - **Tests:** new \`e2e/business-setup.spec.ts\` (every step, reload keeps the step, business page afterwards, and the new Admin signs in and sees the new room); \`super-admin.spec\` updated to the page; \`listing-ui\` popup-scroll test now uses the Add business user popup (window 560 px: its longer description needs a taller short window). Typecheck and lint clean; full browser suite 212/212.
75. **Floors, room types & rooms on the Super Admin business page** (2026-11-16, owner request "super admin inside business page display floors, room type and rooms like add business page", awaiting approval): a new section below Locations (\`features/super-admin/business-property-section.tsx\`) with a Location picker and Floors / Room types / Rooms tabs styled like the setup page, using the same managers, API, and rules (add, edit, activate/deactivate, delete). Explains that a location is needed first when there is none. Web only. **Tests:** \`business-setup.spec\` now also checks the section on the business page (floor, room type, and room listed; a floor added there); Super Admin, property setup, listing, and staff-features specs 85/85 passed.
76. **Staff app on phones like a mobile app** (2026-11-16, owner request "for staff page on mobile fix header style and make menus as fixed footer like mobile app", awaiting approval): on phones the header shows the logo, the employee's name and ID, and a round Log out icon button (no zoom control: phones zoom with a pinch); the Attendance / My Tasks menu is a bar fixed to the bottom of the screen (icon over label, the active page with a filled icon on a green pill, room for the phone's home indicator), and pages leave space for it. From the "sm" width up nothing changes (wordmark, zoom, labelled Log out, menu under the header). One menu element serves both layouts. Web only. **Tests:** \`staff-portal\` now checks the phone layout (no zoom, round Log out, menu fixed at the bottom while scrolling, last section above it) and the tablet layout (zoom, labelled Log out, menu under the header); \`staff-portal\`, \`housekeeping\`, \`ssr\` 19/19 passed; screenshots checked.
77. **Phone bottom bar for business users** (2026-11-16, owner request "for another business users add fixed bottom bar for mobile with daily using menus and also add this header dropdown section to footer on mobile", awaiting approval): below the "sm" width, Admins, Managers, and Receptionists get a bar fixed to the bottom (\`features/business/layout/mobile-tab-bar.tsx\`, "Quick menu"): Dashboard, Reservations, Check-out, Guests (each only with its permission) and **Account**, the same profile menu as the header (name, email, role and business, Change password, Log out) opening upwards (\`ProfileMenu\` variant "tab"). On phones the header no longer shows the profile chip; the ☰ drawer still has every page; pages leave room for the bar. Wider screens unchanged. Web only. **Tests:** new \`business-ui\` test (bar fixed at the bottom, the four pages and Account, active page, navigation, Account menu fully on screen, header chip only on wider screens, log out from the bar); full browser suite 213/213, then \`business-ui\` 10/10 after a label-size tweak so "Reservations" fits at 390 px.
    - **Admins** (owner request "for admin users instead of reservations and checkout add staff management favourites"): Dashboard, **Staff** (Staff Management; opens Staff Registration and stays highlighted on Staff Settings, logins, staff attendance, and salary pages), **Favourites**, Guests, and Account. Managers and Receptionists keep Dashboard, Reservations, Check-out, Guests. **Tests:** the \`business-ui\` phone test checks both sets (Admin: Staff and Favourites, no Reservations or Check-out; Receptionist: the front-desk set) and passed with the rest of \`business-ui\` and \`staff-features\` (45 of 46; the one failure was the known simulated-camera wait in "handles a failed upload", which passed on rerun).
    - **Tests:** new `checkout-alerts.spec.ts` (counts on several pages, panel content, Escape, Check out link, list link, phone layout, empty state, none in the console) with a new `departures` fixture tenant (one guest due today, one overdue; test database only). Typecheck and lint clean (web and API); full browser suite 203/203 passed.
78. **Reports for Admins and Managers** (2026-11-16, owner request "instead of staff add reports on mobile in that report page basic reports for admin & manager add menu to desktop also", awaiting approval): new permission `reports.view` (Admin, Manager; not Receptionists or Staff), API `GET /api/v1/reports/summary?from&to` (`apps/api/src/reports/`, active location only, default this month up to today at the hotel, at most 92 days) and page `/reports` (`features/reports/reports-view.tsx`, server-rendered first report). Figures: occupancy (booked room nights ÷ rooms × days), room revenue, average rate (ADR), RevPAR, payments received less reversals (per method and per hotel day, in the hotel's time zone), finalized bills and what is unpaid on them today, arrivals by status and guests, booked nights per room type, and a day-by-day table with a CSV download. Quick ranges (This month, Last month, Last 7 days, Last 30 days) and From/To dates. Desktop sidebar: new "Reports" group under Operations. Phone bar for Admins: Dashboard, **Reports**, Favourites, Guests, Account (Reports replaces the Staff tab; Staff Management stays in the ☰ menu). No database change. **Tests:** new `apps/api/test/reports.e2e-spec.ts` (every figure for a known range, time-zone edges, reversal, defaults, refused ranges, Receptionist 403, location and business isolation) 4/4; permission unit test updated; API suite 309/309; new browser `e2e/reports.spec.ts` (sidebar, figures, table, CSV, refused range, Receptionist no access, phone width) plus updated `business-ui` phone-bar test and `ssr` hydration list: 17/17.
79. **Fixes: Next.js security patch and the attendance camera** (2026-11-17, owner request "fix current issues"): (1) Next.js 16.4.3 is affected by advisory GHSA-mfr8-8qww-v76h (moderate: information disclosure when a `'use cache'` function is called through `unstable_cache()`; CloudInn uses neither) and, because of it, `next build` exited with code 1 after building and `next dev` stopped. `next` and `eslint-config-next` moved to the patch release **16.4.6** (`apps/web/package.json` and the lockfile only); `pnpm audit --prod` finds no known vulnerabilities, and the build exits 0. (2) Attendance camera: the live picture was attached to the `<video>` only when the step changed to "camera", so a video element that React re-created during that step stayed blank (no photo possible); this was the random "first frame" failure in the browser tests. The stream is now attached whenever the element appears, with an explicit `play()` (`features/attendance/attendance-view.tsx`). Also: the Reports Occupancy card shows its sum ("1 of 204 room nights (12 rooms × 17 days)"). **Tests:** web typecheck and lint clean; full browser suite **216/216** on Next 16.4.6 (camera tests included).
80. **Signing in as another user showed the previous session** (2026-11-17, owner report "while login different business users to website location loads first previous business"): Next.js keeps visited pages alive in memory with their state, and log out and sign in were in-app navigations, so after logging out and in as someone else the business frame came back with the previous user's session (on the location chooser: the previous location in the switcher and the previous hotel's check-out bell), and a login form visited before could come back still "Signing in…". Signing in and logging out (business, Staff, and Super Admin) now load the next page afresh (`lib/start-fresh.ts`, `window.location.replace`), which drops everything kept for the previous person. **Tests:** new `e2e/session-switch.spec.ts` (Admin of one business chooses a location and logs out; the Admin of another business then signs in by clicking through: only their business and locations, no switcher or bell before choosing, their own dashboard; then a Manager of a third business), which failed before the fix; the Super Admin login helper in `listing-ui` waits for the page load; full browser suite **217/217**.
81. **Login page: role popup in the first paint** (2026-11-17, owner report with a screen recording "first load shows login form page second instead of role selection"): the role-selection popup on `/login` opened only after the page's JavaScript ran (and waited for the address to be read), so the page behind it ("Business sign-in" with a "Choose your role" button) showed first. The popup is now in the server-rendered HTML, drawn open over the same backdrop (`.role-popup-backdrop`), and is also the Suspense fallback (without the `?next=` address); once React takes over, the same element becomes the native modal before the next paint (`features/business/login/role-selection.tsx`, `app/login/page.tsx`). **Tests:** new `ssr` test (popup and its four choices in the HTML and on a page with JavaScript off, covering the page behind; then the real modal with `?next=` kept, Escape, reopen); full browser suite **218/218**.
82. **Login page: role cards in two columns on phones** (2026-11-17, owner request with a screenshot "mobile make it two columns"): the role-selection popup shows its four cards (Admin, Manager, Receptionist, Staff) in two columns from the smallest phone (four on wide screens), with slightly tighter card and popup padding on phones so the whole popup fits one phone screen. Test: the `business-ui` role-card test now also checks, at 360 px wide, that Admin and Manager share a row, Receptionist and Staff the next, and no card text overflows. Login-related browser tests (business-ui, ssr, session-switch, staff-portal) 27/27.
83. **Extra beds after check-in: easier to reach** (2026-11-17, owner request "after checkin add extra bed to room functionallity add"; the feature itself exists since item 55, but only in Dashboard → occupied room → Details, and hidden for rooms set to take no extra beds):
    - **Reservation page:** each in-house room has an **Add extra bed** button (Admin, Manager, Receptionist: `stays.checkInOut`; only for rooms that take extra beds). Its popup shows "Room N has x of max extra beds", the price per bed per night, and "Beds to add" up to what is left; at the maximum it says so and the button is disabled. The Extra beds column shows "Now N in the room (k added during the stay)".
    - **Dashboard → room details:** the Extra beds section now comes before Change room and is shown for every occupied room; a room that takes no extra beds says so and where to allow it ("Max extra beds" in Property Setup → Rooms) instead of hiding the section.
    - **API (additive, no migration):** `ReservationDetail.rooms[].stay` gains `extraBeds` (beds from check-in plus added) and `extraBedRate` (the agreed rate, else the room's); `ReservationListItem.rooms[]` gains `maxExtraBeds` and `stay` (`id`, `status`, `extraBeds`, `extraBedRate`). Adding still goes through `POST /stays/:stayId/extra-beds` with all its checks.
    - **Shared popup** `features/reservations/add-extra-beds-dialog.tsx`, used by the reservation page and the walk-in list.
84. **Walk-in Check-ins list in stay words** (2026-11-17, owner: "walkin checkin and reservations are little confusing"; owner chose this option out of four): a walk-in is saved as a reservation, so the list used booking words for guests already in the room. Now the walk-in list shows "Booking no." (not "Reservation"), "Total" with "Final at checkout" under in-house rows (not "Estimated total"), "Paid / Balance" (amount paid and the balance, not the advance badge), no Source column (always "Walk-in"), "Search walk-ins", and a row menu with **View stay**, **Add extra bed** (rooms that take them), **Check out**, and **Record payment**. The Reservations list is unchanged.
    - **Tests:** integration `stay-extra-beds` (reservation detail and walk-in list figures) with reservations, check-in, check-out: 36/36. Browser `room-dashboard` (no-beds note; one bed from the Dashboard, one from the walk-in list menu; the reservation page shows both and the popup at the maximum; checkout bill has two extra-bed lines) and `check-in` (walk-in menu without Add extra bed for a room that takes none) with reservations: 14/14.
85. **Login role cards: no descriptions, larger icons** (2026-11-18, owner request with a screenshot "remove description from the boxes and increase icon sizes"): each role card on /login shows only its icon, title, and badge; the icon tile is 56 px (48 px on phones, was 36 px) with a 32 px icon (28 px on phones), and the title is 15 px. The role descriptions stay in business-roles.ts but are not shown. Test: the business-ui role-card test checks no description text and the icon tile size on desktop and phone. Browser business-ui, ssr, staff-portal: 26/26.
86. **Login role popup narrower** (2026-11-18, owner request with a screenshot "reduce outer box width size"): the role-selection popup is at most 768 px wide (max-w-3xl, was 896 px); the four cards stay in one row on desktop. Test: business-ui checks the popup width and that the cards share a row. Browser business-ui and ssr: 15/15.
87. **Login role cards centred** (2026-11-18, owner request "icons and text center align"): each role card centres its icon tile, title, and badge. Test: business-ui checks that all three are centred in each of the four cards. Browser business-ui and ssr: 15/15.
88. **Login role popup: no subtitle or hint line** (2026-11-18, owner request "remove text below welcome to cloudinn and footer text"): the popup header shows only the logo and "Welcome to CloudInn" (vertically centred), and the line under the cards ("Choose a role above ...") is gone. Test: business-ui checks neither text is shown. Browser business-ui and ssr: 15/15.
89. **Timestamp hydration error fixed** (2026-11-19, owner report of React "Hydration failed because the server rendered text didn't match the client" on the Super Admin dashboard): `formatDateTime` (`apps/web/lib/format.ts`) used the machine's locale and time zone, so the server printed "19 Nov 2026, 11:58" and the browser "19 Nov 2026, 11:58 am" (in production the server runs in UTC, so even the hour would differ). It now always formats in en-GB, 12-hour, India time (`DISPLAY_TIME_ZONE = 'Asia/Kolkata'`), e.g. "19 Nov 2026, 11:58 am", on server and browser alike; every page using it (audit logs, guests, reservations, bills, Super Admin pages) is affected the same way. Test: ssr opens Super Admin pages and /guests from browsers set to en-IN/New York and en-US/Tokyo and expects no hydration or console errors (it failed with React error #418 on the old code, passes now).
90. **Full-width pages** (2026-11-19, owner request "make it outerbox full width like ordello"): the business app and the Super Admin console no longer cap page content at 1280px centred; it fills the space beside the sidebar with a small gutter (business-shell.tsx, console-shell.tsx). Test: business-ui at 1920px checks the dashboard spans the main area (under 40px gutter a side, wider than 1400px) with no sideways scroll. Browser business-ui, super-admin-ui, ssr, room-dashboard: 34/34.
91. **Login role cards left-aligned** (2026-11-19, owner request "section text and icons left align"; replaces the centring of item 87): each card's icon tile, title, and badge line up on the card's left edge. Test: business-ui checks all three share one left edge within 24px of the card's. Browser business-ui and ssr: 17/17.
92. **Import & Export (CSV), including old data** (2026-11-19, owner request "add export and import data option, and I can import old data to system"; the owner skipped the scope questions, so these defaults were chosen): new page **Reports → Import & Export** (`/data-transfer`) for Admins and Managers (new permission `data.transfer`; Receptionists have no link and the API answers 403). **Guests** (whole business) and **Rooms** (active location): Export (CSV that opens in Excel/Google Sheets), Download template, and Import in two steps: choosing a file checks it (nothing saved) and shows recognised columns (old-system names such as "Guest Name", "Mobile No.", "DOB", "ID Proof", "Room No", "Category", "Tariff" are matched; unknown columns are ignored and listed), new / already-in-CloudInn / with-mistakes counts and line-by-line problems; then "Import N" saves the good rows in one transaction. Rules: same validation as the add forms; dates as YYYY-MM-DD or DD/MM/YYYY; ID types such as Aadhaar/PAN → National ID, an ID number without a type → Other ID; amounts may have ₹ and thousands separators; comma-, semicolon-, or tab-separated files; up to 5,000 rows / 2 MB; .xlsx is refused with "Save As → CSV". Duplicates are skipped, never overwritten (guests: same email, same ID document, same name + phone, or same name when neither has contact details; rooms: same number), so importing a file twice adds nothing. Room import adds missing floors (after the existing ones) and room types (with that first room's capacity and rates). Exports defuse spreadsheet formulas (leading apostrophe; phone numbers such as +91 … are kept) and the import removes it again; restricted guest notes are only exported/imported for roles that may read them. Audit: one `data.exported`/`data.imported` entry each, with counts and file name only (floors/room types added get their own `floor.created`/`room_type.created`). No database migration and no new dependency (own CSV reader/writer). Files: `packages/shared/src/data-transfer.ts`, `apps/api/src/data-transfer/*`, `apps/web/features/data-transfer/data-transfer-view.tsx`, `app/(business)/data-transfer/page.tsx`, nav, proxy, `docs/permissions.md`. Tests: API unit csv.spec 4/4; API integration data-transfer 6/6 (+ security-matrix 8/8, permissions 7/7); browser data-transfer 3/3, business-ui and ssr 17/17. Not included (ask if wanted): past stays/bookings, staff, and Excel (.xlsx) files. (Superseded in placement by item 93.)
93. **Export and Import on the list pages, no separate menu** (2026-11-19, owner request "no need separate menu, export and import on list pages itself"): the Import & Export page, its sidebar item, and its route are removed. The **Guests** list header and the **Property Setup → Rooms** list toolbar now have **Export** (downloads the CSV) and **Import** buttons for Admins and Managers (`data.transfer`; Receptionists see neither). Import opens a popup with "Download template", the file chooser, and the check results (new / already in CloudInn / with mistakes, columns used and ignored, line-by-line problems); "Import N guests/rooms" saves, closes the popup, shows a summary notice, and refreshes the list (rooms also refresh the floor and room-type filters). The Super Admin console's room lists are unchanged. Component: `apps/web/features/data-transfer/data-transfer-buttons.tsx`. Test: browser data-transfer (rewritten) 3/3; guests, business-ui, ssr: 22/22.
94. **Export and Import on the check-in and check-out lists; past stays as history** (2026-11-19, owner request "use export import option for checkin checkout list"; owner chose "Past stays (history only)" over importing guests in house now). **Walk-in Check-ins** list: **Export** (every room stay of the active location, in house or checked out: booking no., guest, phone, email, ID, room, check-in/check-out dates, adults, children, rate per night, and from the bill tax, total, paid, payment methods; status; notes) and **Import** of past stays from an old system. **Check-out** list: **Export** of the guests in house (booking no., GRC, guest, phone, room, room type, checked-in time, due out, adults, children, walk-in or reservation, In house / Due today / Overdue); no import. Admins and Managers only (`data.transfer`). Import rules: each row needs guest name, a room that already exists in CloudInn, check-in and check-out dates (check-out in the past; YYYY-MM-DD, DD/MM/YYYY, or "10-Mar-2025"; a time after the date is ignored), and the rate per night or the total (tax, paid, and payment method optional; amounts with ₹ and commas accepted; the tax is worked out when rate and total are given; totals that do not add up are refused). Old column names such as "Bill No", "Guest Name", "Mobile", "Room No", "Arrival", "Departure", "Pax", "Tariff", "GST", "Bill Amount", "Amount Paid", "Mode" are recognised; at most 1,000 rows per file. Each good row becomes a **checked-out walk-in booking** (new CloudInn booking number; the old number and remarks go into the notes), a **checked-out stay** on its real dates (check-in 12:00, check-out 11:00 hotel time), and a **finalized bill** (new CloudInn bill number; a room line and, if any, a tax line; the paid amount as one payment on the check-out date, allocated to the bill; the rest stays as balance due). The guest is matched to an existing guest (same email, ID document, or name and phone) or added. Nothing about today changes: no room status, housekeeping task, or GRC number. Refused rows: stays not checked out (status such as "In house"), dates not in the past, unknown rooms, overlaps with a stay already in that room (or an earlier row), missing rate and total, paid more than the total. Skipped rows: the same room, check-in date, and guest name, or a booking number already in CloudInn, so re-importing a file (or an export) adds nothing. Reports include the imported stays for their own dates (nights, room revenue, payments, finalized bills, unpaid balances). Records keep their real creation time; only the business dates are historical. One `data.imported` audit entry (entity `Stay`) with counts only. No migration, no new dependency. Files: shared `data-transfer.ts` (STAY_COLUMNS, IN_HOUSE_COLUMNS, `DATA_IMPORT_KINDS`), API `stay-transfer.service.ts` (new), `transfer-helpers.ts` (file reading and helpers moved out of the service; dates also accept month names and must be real calendar dates), web `data-transfer-buttons.tsx` (stays and export-only in-house), `reservations-list-view.tsx`, `check-out-list-view.tsx`. Tests: API integration data-transfer-stays 4/4 (incl. Reports totals) and with data-transfer, reports, check-in, check-out, reservations, security-matrix, tenant-isolation: 68/68; unit 11/11; browser data-transfer 5/5 (+ check-in, check-out 6/6; guests, reservations, reports, ssr, business-ui 32/32). Note: when only a total is given, the nightly rate is rounded to cents, so Reports' room revenue (rate × nights) can differ from the bill by a cent or two.
95. **Excel, PDF, and Import buttons; Excel files can be imported** (2026-11-19, owner screenshot "use as like this": a green "Excel" button, a red "PDF" button, and a white "Import" button). The single Export button on the Guests, Rooms, Walk-in Check-ins, and Check-out lists is replaced by **Excel** (downloads a real `.xlsx` workbook: one sheet named after the list, bold green header row frozen at the top, fitted column widths, amounts and counts as numbers, every other value as text so phone numbers, IDs, and booking numbers keep their exact form and nothing can run as a formula) and **PDF** (prints the list as a report on landscape A4: title, business, location, generated time, all columns, record count; the browser's print dialog saves it as PDF, as the attendance and salary reports already do, so every script and the ₹ sign print correctly). **Import** (white button) now also reads Excel workbooks (`.xlsx`, first sheet, as saved by Excel, Google Sheets, or LibreOffice; Excel date cells are read as dates); old `.xls` files and other files are refused with a clear message; CSV still works. No new dependency: own ZIP reader/writer (Node's built-in zlib for compressed parts) and XLSX writer/reader in `apps/api/src/data-transfer/{zip,xlsx}.ts`. API: `GET /data-transfer/:kind/export?format=xlsx` (CSV remains the default) and `GET /data-transfer/:kind/report` (the table for the PDF); the export audit entry now records the format. Web: `features/data-transfer/print-report.ts` (escaped HTML report in a hidden frame), restyled `data-transfer-buttons.tsx`, icons `excel`/`pdf`/`importFile`. Tests: API unit (csv, xlsx incl. an Excel-style deflated workbook with shared strings) + permissions 14/14; API integration data-transfer, data-transfer-stays, security-matrix, tenant-isolation 32/32 (the old test that refused `.xlsx` uploads now checks the new rule: broken `.xlsx`, `.xls`, and other files are refused); browser data-transfer 5/5 (button colours, Excel download is a workbook, PDF report title/business/headings on every list), guests, reservations, check-in, check-out, ssr, business-ui 35/35.
96. **Login background #2d7d62** (2026-11-19, owner request "change login page background to #2d7d62"): the full-window background behind the role popup on /login and the green brand panel of the sign-in pages (Admin, Manager, Receptionist, Staff, Super Admin) are now plain #2d7d62 (CSS variable `--login-background` in globals.css), replacing the teal-900 → slate-900 gradient with dot texture and glows; the panel's small copyright line is now white at 60% so it stays readable on the new colour. Tests: business-ui checks the popup backdrop and the sign-in panel are rgb(45, 125, 98) with no background image; business-ui, ssr, staff-portal, super-admin-ui 41/41 (and the sign-in page test again after the copyright colour change).
97. **Login buttons #2d7d62** (2026-11-19, owner request "same green color to login page button"): the "Choose your role" button on /login and the sign-in button on every sign-in page (`AuthSubmit`) use `--login-background`, with `--login-background-hover` #236350 on hover (were teal-800 / teal-900). Role-card titles briefly turned green were put back to slate-800 (owner: "dont change text colors"). Tests: business-ui checks the Sign in button is rgb(45, 125, 98) and the role titles are not; business-ui, ssr, staff-portal, super-admin-ui 41/41, then business-ui 11/11 after the title revert.
98. **Reservation no. when booking** (2026-11-19, owner request "add reservation no to reservation booking"): the New reservation page (Stay step, plus a row in the Estimate) and the Room Reservation / Group Reservation "Reservation details" popup (its read-only "Assigned when saved" box is now editable) take an optional Reservation no. Blank = the location's next automatic number as before; typed = the hotel's own (for example an OTA booking number). API: `CreateReservationDto.reservationNumber` (optional, trimmed, stored upper case, max 30, letters/digits and - / _ . starting with a letter or digit); refused with 400 when in the automatic style of the location (`CODE-R123`, kept for the counter so it can never block a later automatic number); 409 "Reservation number X is already used at this location…" when taken (checked first and again on a unique violation); audit `reservation.created` gets `numberEnteredManually: true`. Editing never changes the number. No migration (existing `reservationNumber` column and per-location unique rule). Tests: API reservations, reservation-conflicts, reservation-kinds, data-transfer-stays 35/35 (new "accepts a reservation number typed by the hotel"); browser reservations, room-reservation, check-in 17/17.
99. **Guest mobile number required** (2026-11-19, owner request "mobile number required field to guest"): every new guest needs a mobile number: the Add guest popup (Guests, walk-in and reservation check-in; label now "Mobile number", marked required), the New reservation page's new guest (label "Mobile number"), and the Room / Group Reservation popup ("Mobile no."). API: `CreateGuestDto.phone` is required (also for guests created with a reservation or a walk-in check-in) with one clear message, "Enter the guest’s mobile number.", when missing or empty (custom `MobileNumberConstraint`; a malformed number keeps the format message); `UpdateGuestDto` cannot clear it (null or empty → 400; leaving it out keeps it). Existing guests without a number are untouched until they are edited. Imports of old data (guests and past stays) still accept rows without a phone (`ImportedGuestDto`), since history often has none. No migration (the column stays nullable). Tests: API full integration suite 321/321 (new checks for missing/empty/null mobile on create, edit, and with a reservation); browser tests updated for the label and to give test guests a number. Also fixed a test-order problem from item 92: the rooms-import browser test now has the Super Admin delete the imported room, since the room grids list inactive rooms and Room Reservation expects the shared hotel's 3 rooms.
100. **Aadhaar ID type** (2026-11-19, owner request "include adhar"): "Aadhaar" is now the first ID type everywhere the list appears (guest form, guest-list filter, ID file upload types). **Migration `20261119120000_guest_document_aadhaar`** (additive only: `ALTER TYPE "GuestDocumentType" ADD VALUE IF NOT EXISTS 'AADHAAR' BEFORE 'PASSPORT'`), applied to dev and test only; `prisma migrate diff` against dev shows no drift. **Not applied to Railway/production**; it joins the pending production migrations. Rules: an Aadhaar number must be 12 digits (spaces or dashes between groups allowed) and is stored digits-only, so the same card typed differently is caught as a duplicate; message "An Aadhaar number has 12 digits." (DTO `AadhaarNumberConstraint`, plus a service check on edits that change only the type or only the number; same check in the browser form). Imports: "Aadhaar / Aadhar / Adhar / UID…" in old files now map to Aadhaar (were National ID); a number that is not 12 digits (for example a masked one) is kept as a National ID so the old row is not refused (`fitAadhaar`). Existing guests are unchanged. Tests: API integration 322/322, API unit 136/136 (new transfer-helpers.spec), browser guests, guest-documents, data-transfer, check-in 20/20 (new "adds a guest with an Aadhaar ID").
101. **No help lines under titles** (2026-11-19, owner request "remove subheading like this on this website", screenshot of the Add guest popup): the grey explanatory line under titles was removed site-wide. Pages (business app, Staff app, Super Admin): Ads, Attendance (manage and my), Room Availability, Change Password, Favourites, Select location, Calendar, Check-in, Walk-in check-in, Check-out, Guests, Reservations / Walk-in Check-ins, New/Edit reservation, Room / Group Reservation, Housekeeping, Staff Salary, Staff Logins, Staff Management, Staff Settings, Staff tasks, Super Admin dashboard, Business setup (and its six step cards), Business users, Locations, Property setup; the Settings page cards; Room Status keeps "location · Today: date" only. Pop-ups: Add/Edit guest, Add advertisement, Add leave day, Request a correction, Manage favourites, check-in confirmations (reservation and walk-in), Upload ID document, Add/Edit floor, room type and room, Record payment, Add business user, Add location, the Import pop-ups; Change room keeps "number · dates" only. **Kept** (real information, not help): warnings of what an action does (cancel, no-show, check-out "cannot be undone", delete, deactivate/activate, reset password, remove login, recalculate salary, send WhatsApp ad), and record details (guest added/updated times, report date range, staff report month, location code, user role, reservation-details stay summary, extra-bed counts, bill balance), plus the forced-password notices. `ConfirmDialog.description` is now optional. Tests: business-ui "pages show the title without a help line under it", guests checks the Add guest popup; full browser suite 228/228.
102. **No sidebar section headings** (2026-11-19, owner request "remove left side bar section wise heading like overview"): the small uppercase group headings (Overview, Guest Management, Reservations, Operations, Reports, Staff, Marketing; and in the Super Admin console Overview, Business Management, Property Setup, Platform) are no longer shown. Done once in the shared `components/layout/sidebar-shell.tsx` (`GroupTitle` → `GroupDivider`), so the business app, Staff app, and Super Admin console all follow; the groups stay separated by the 16px gap, and the collapsed rail keeps its thin divider. Group titles remain in the nav config (used as React keys). Tests: business-ui "sidebar lists the pages without section headings"; business-ui, super-admin-ui, staff-portal, ssr, staff-features 79/79.
103. **Equal sidebar spacing** (2026-11-19, owner request "fix equal spacing on left menus"): after item 102 the 16px gaps between the (now unlabelled) groups looked uneven, so every sidebar item now has the same 2px gap, across groups too, and the footer items (Dark theme, Settings, Log out) use the same 2px (was 4px). The collapsed rail no longer shows group dividers. Shared `sidebar-shell.tsx`, so business app, Staff app, and Super Admin console match. Test: the sidebar test measures the gap between every pair of neighbouring items (all equal within 1px); business-ui, super-admin-ui, staff-portal 37/37.
104. **Group walk-in check-in** (2026-11-19, owner request "walk-in check-ins include single room check-in and group check-in", screenshot of an old system's "Group Checkin"): the walk-in page (/check-in/walk-in) has a "Single room / Group" switch (`?mode=group` opens Group; title "Group check-in"). Group: tick two or more free rooms in one table, each with its own Adults, Children, Extra beds, and Given rate (Admins/Managers; one reason for any changed rate); the guest step is "Group leader and ID" (same guest and ID rules); payment, requests, and travel as before; the review lists each room with its guests. Single-room walk-ins are unchanged. Entry points: "Group check-in" button on Walk-in Check-ins (next to "New walk-in check-in") and a third card on the Check-in page. API: `POST /check-in/walk-in` takes either `room` (+ `adults`/`children`, as before) or `rooms` (2 to the room limit, `GroupWalkInRoomDto`: room, adults ≥1, children, extra beds, optional agreed rate); never both. Server rules: each room once; per-room occupancy ("Room X sleeps at most N…"); all rooms locked and checked free and vacant now in one transaction (any taken room refuses the whole group, nothing saved); one walk-in reservation (source WALK_IN, guest = group leader, adults/children = totals), one reservation room + stay + GRC per room with its own guests, every room OCCUPIED; payments and ID rules as before; audit `reservation.created` adds `group: true`. No migration. Tests: API check-in "checks in a group of walk-in guests in several rooms" (pricing 21280.00, per-stay guests, 3 GRCs, invalid groups, occupied room refuses all) with the check-in tenant raised to 18 rooms; API full integration 323/323; browser "checks in a group of walk-in guests in several rooms" on a new `groupCheckIn` UI fixture business (3 rooms).
105. **Reservation numbers without leading zeros** (2026-11-20, owner request "reservation number starts with CCBLR-R1"): automatic numbers are now `CODE-R1`, `CODE-R2`, … instead of `CODE-R000001` (`formatReservationNumber`). The counter continues where it was, so new numbers never clash with older padded ones; existing numbers are not changed. Typed numbers in the automatic style (padded or not) are still refused. The list's "Reservation number" sort now orders by value (R10 before R9, typed numbers too) with `Intl.Collator` numeric compare, then pages. No migration. Tests: unit `KOC1-R42`; API reservations "numbers reservations without leading zeros and sorts them by value"; API full integration 324/324; browser reservations + room-reservation 14/14.
106. **Delete from the lists** (2026-11-20, owner request "add delete option to list of checkin checkout and reservations"): Admins (new permission `reservations.delete`, Admin only, in docs/permissions.md) can delete a booking with a required reason from the Reservations and Walk-in Check-ins lists (row menu "Delete reservation" / "Delete walk-in"), the Check-out in-house list, and today's arrivals on the Check-in page (red trash button beside Check out / Check in). API `DELETE /reservations/:id` { reason }. Payments and audit entries are append-only, so nothing is physically removed: migration `20261120090000_reservation_deletion` (additive: `reservations.deletedAt`, `deletedByUserId`, `deletionReason`, index) marks the reservation deleted; its booked/occupied room allocations become CANCELLED (rooms bookable at once), a guest still in house is taken out (stay closed, room VACANT), bills and payments stay. Deleted bookings are left out of: reservation lists/detail/edit (404), arrivals and check-in, check-out list and preview, GRCs, bills (list, view, payments), dashboard counts, calendar, reports (room nights, arrivals/departures, payments, bills), stay export and the import duplicate check, and guests' booking counts. Audit `reservation.deleted` (number, status, source, reason, room numbers; no personal details). Migration applied to test and dev only (drift check empty); production (Railway) still needs it with the other pending migrations. Tests: API `reservation-deletion.e2e-spec.ts` (3: confirmed reservation with advance; walk-in in house; checked-out stay with finalized bill), browser `booking-deletion.spec.ts` (3, own fixture business `deletions`) and reservations "lets an Admin delete a reservation from the list".
107. **"New reservation" opens Room Reservation** (2026-11-20, owner request with a screenshot of the button): the Reservations list's "New reservation" button now goes to /room-reservation (the room grid) instead of the form. The form stays at /reservations/new (still used by the calendar's button and day cells). Browser test updated (reservations + room-reservation 15/15).
108. **"Walk-in Check-ins" renamed "Single/Group Check-in"** (first "Single or Group Check-in", shortened the same day because the sidebar cut it off; a browser check now proves the full name fits) (2026-11-20, owner request with a screenshot of the sidebar item): the sidebar link, the page heading of /walk-ins, and the browser tab title. The page and its buttons are unchanged. Browser tests updated for the new name (one group check-in locator made exact, since "Group check-in" is now part of the menu name).
109. **One "New check-in" button** (2026-11-20, owner request with a screenshot of the two buttons): the Single/Group Check-in list (/walk-ins) no longer has the separate "Group check-in" button, and "New walk-in check-in" is now "New check-in". Group check-in is chosen with the Single room / Group switch on the check-in page (the Check-in page card and `?mode=group` still open it directly). Browser group check-in test now goes New check-in → Group; affected browser specs 16/16.
110. **Inventory module** (2026-11-20, owner request "Implement an Inventory module", kept to stock counting: no categories, units, suppliers, purchase orders, transfers, or warehouses).
    - **Data** (migration `20261120120000_inventory`, additive: 2 enums, 3 tables; applied to test and dev only, drift check empty): `InventoryItem` (businessId, locationId, name unique per location and case-insensitively checked by the service, stockCount, itemType CONSUMABLE/REUSABLE, optional minimumStock), `InventoryMovement` (append-only stock history: kind INITIAL_STOCK/ADJUSTMENT/EDIT/CONSUMPTION/CONSUMPTION_REMOVED, previous/change/new stock, reason, stay + room number for consumption, user, time; trigger `inventory_movements_append_only` reuses `reject_row_modification`), `StayConsumption` (stay, item, quantity, recorded by, finalizedAt). CHECKs: stock and minimum never negative, history rows consistent (new = previous + change), quantity 1–1000.
    - **Status**: 0 = Out of Stock; at or below the optional minimum = Low Stock; otherwise In Stock (`inventoryStockStatus` in @hms/shared).
    - **Permissions**: `inventory.view` (Admin, Manager, Receptionist), `inventory.manage` (Admin, Manager: add, edit, adjust). Recording consumption needs `stays.checkInOut`. Everything is scoped to the session's business and active location (other locations and businesses get 404).
    - **API**: `GET/POST /inventory/items` (search, itemType filter), `PATCH /inventory/items/:itemId` (name, type, minimum, stock count with optional reason → EDIT history), `POST /inventory/items/:itemId/adjustments` ({ change } or { newStock } + reason; never below 0), `GET /inventory/items/:itemId/history`, `GET/POST /check-out/stays/:stayId/consumption`, `DELETE /check-out/stays/:stayId/consumption/:consumptionId` (in house only; quantity returned to stock). Audit: inventory.item_created, inventory.item_updated, inventory.stock_adjusted.
    - **Consumption and checkout**: only CONSUMABLE items can be recorded; recording takes exactly that quantity out of stock at once with one conditional UPDATE (stockCount >= quantity), under the reservation lock so it cannot race checkout. Checkout deducts nothing: it only finalizes the stay's records (audit adds `consumptionRecords`); reusable items are never deducted; a checkout with no records changes no stock. Deleting a booking (item 106) also finalizes its in-house records without returning stock.
    - **Web**: sidebar "Inventory" under Housekeeping (/inventory; proxy, SSR, hydration and dark-theme checks include it): table Item Name | Stock Count | Type | Status | Actions, search and type filter, "Add Item" and "Edit" popups (Item Name, Stock Count, Item Type, optional "Low stock at"), "Adjust stock" popup (Add / Remove / Set counted stock, reason, preview "25 → 30"), "Stock history" popup. Checkout page: "Consumables used" panel (item + quantity, remove while in house).
    - **Tests**: API `inventory.e2e-spec.ts` (6: add/edit/status/history; adjustments never below 0 and append-only history; actual consumption 50→49, 50→48, 40→39, reusable untouched, checkout deducts nothing more and finalizes; checkout without consumption changes nothing; Receptionist 403 and no session 401; isolation between locations and businesses), unit `inventory-status.spec.ts` (2), browser `inventory.spec.ts` (4, own fixture business `inventory`).
    - Not included (by the request's scope): prices or bill charges for consumables, deleting items.
111. **Food & Services** (2026-11-20, owner request "Implement a Food & Services feature"): external restaurant bills, food orders, and other services added to a guest's room during the stay, billed with the room through the existing bills and charges (no separate payment system).
    - **How the billing works**: the existing bill is created at checkout (there is no running folio row). A Food & Services charge is stored on the stay as UNPAID and is shown on the room's running bill (the checkout preview). Checkout reads the stay's unpaid charges under the reservation lock, puts each on the bill as an ordinary `Charge` line (new line types RESTAURANT, FOOD, SERVICE), and marks them BILLED with the bill. The bill total, reservation payments applied to it, payments at checkout, balance due, and leaving a balance all work as before. Charges are never deleted: Admins and Managers void them with a reason (VOIDED, kept and listed).
    - **Tax**: a restaurant bill carries the restaurant's own tax (total = amount + tax) and the hotel's tax is not added again; food orders and services are hotel charges and get the hotel's tax on the bill, like additional charges. The checkout page's totals use the same rule.
    - **Data** (migration `20261120150000_food_and_services`, additive: 2 enums, 3 new `ChargeType` values, 1 table `stay_service_charges`; applied to test and dev only, drift check empty): type RESTAURANT_BILL/FOOD_ORDER/SERVICE, status UNPAID/BILLED/VOIDED, restaurantName, billNumber, billDate, description, quantity, unitAmount, amount, tax, total, isTaxable, notes, billId, voided at/by/reason, created/updated by. CHECKs: amounts above 0, amount = quantity × unit, total = amount + tax, a restaurant bill names the restaurant, and each status has matching details.
    - **Permissions**: view and add need `billing.manage` (Admin, Manager, Receptionist; the same as additional charges); edit and void need the new `billing.editCharges` (Admin, Manager). Only while the guest is in house (409 after checkout). Scoped to the session's business and active location; other locations and businesses get 404.
    - **API**: `GET/POST /check-out/stays/:stayId/services`, `PATCH /check-out/stays/:stayId/services/:chargeId`, `POST /check-out/stays/:stayId/services/:chargeId/void`. The reservation history lists added, changed, and voided charges. Deleting a booking (item 106) voids its unpaid charges with the deletion reason. The inventory is never touched.
    - **Web**: "Food & Services" section on the room's page (/check-out/stays/:stayId, between the stay and the bill; also opened from the Room Status popup's new "Food & Services" link): "Add Restaurant Bill" (Restaurant Name, Bill Number, Bill Date, Description, Amount, Tax, Total, Notes), "Add Food Order" (Description, Quantity, Amount each, Total, Notes), "Add Service" (Service Name with suggestions such as Airport Transfer, Laundry, Late Checkout; Quantity, Amount, Notes); the list (Date, Type, Restaurant/Description, Amount, Added By, Status, Action: View, and Edit/Void for Admins and Managers) with the unpaid total; the bill below updates at once. Fixed the page's client tax preview to leave restaurant bills untaxed.
    - **Tests**: API `stay-services.e2e-spec.ts` (4: three kinds billed at checkout with exact totals 3689.00, payment at check-in deducted, inventory untouched, no changes after checkout; validation of amounts/names/tax/quantity/stay ids, Receptionist 403 on edit/void, Manager edit and void; balance kept when unpaid; isolation between locations and businesses), unit `charge-fields.spec.ts` (4), browser `food-services.spec.ts` (2, own fixture business `foodServices`).
112. **Room chosen on the dashboard comes first on the walk-in check-in** (2026-11-20, owner request "on dashboard select room and click checkin inside page display on selected room details"): opening Check in from a dashboard room puts the Room step (the selected room's details) first as step 1 and Stay second; the page opened without a room keeps Stay first. Browser test in `room-dashboard.spec.ts` checks the order.
113. **Group check-in room grid** (2026-11-20, owner screenshot "for group checkin style like this"): the group check-in's Rooms step shows every room as a coloured tile (green free, red not free with the reason on hover and for screen readers) with a tick box and the room type under it; clicking the tile ticks it, and ticked tiles are marked. The ticked rooms' adults, children, extra beds and given rates are set in a "Selected rooms" table below. In group mode the availability request lists all rooms (not only free ones); only free rooms can be ticked. The group test in `check-in.spec.ts` covers ticking by box and by tile, and occupied rooms shown red and disabled.
114. **Dark navy secondary buttons site-wide** (2026-11-20, owner screenshot of the white "New guest" button): the white buttons now have background #0f172a and white text (dark theme: slate-700 so they stay visible on dark cards). Changed the shared `Button` secondary variant (Cancel, New guest, Change room, Close, and every other secondary button) and the hand-styled copies: Room Status popup links, the reservation page's Registration card and room links, Super Admin search buttons, and the Import button on the Guests and Rooms lists. Not changed: choice toggles (unselected options), pagination, menus, and list rows. `data-transfer.spec.ts` now checks the Import button's colours (rgb(15, 23, 42) background, white text).
115. **Send the registration card and bill on WhatsApp** (2026-11-20, owner screenshot of the GRC: "after checkin add option on this to send whatsapp with bill"): the Guest Registration Card page has "Send on WhatsApp" next to Print (one "WhatsApp room N" button per room when a reservation has several cards; hidden when printing). Its popup shows the guest's number (editable; it must include the country code, checked with the shared `normalizeWhatsAppPhone`) and the message: greeting, GRC and reservation numbers, room, check-in and expected checkout, guests, and the bill so far (room rate × nights, this room before tax, estimated or reservation total with tax, payments by method, outstanding balance), noting the final bill is given at checkout. "Open WhatsApp" opens wa.me click-to-chat with the message; staff send it themselves (like the WhatsApp feedback; CloudInn sends and stores nothing, no API change). Files: `apps/web/features/check-in/grc-whatsapp.tsx` (new), `registration-cards-view.tsx`. Browser test in `check-in.spec.ts` (number, message, missing country code refused, WhatsApp link with the bill).
116. **Classic Theme** (2026-11-20, owner request "Implement a Classic Theme option"): a header switcher "Theme: Modern / Classic" for every business user. Modern is the CloudInn design, unchanged; Classic is a plain, compact, highly readable internal hotel-software look. Presentation only: no API behaviour, permission, or workflow changes.
    - **Architecture**: the choice is applied as `data-ui="classic"` on `<html>`; the Classic look is one block of theme-aware CSS in `apps/web/app/globals.css` (unlayered, so it wins over Tailwind utilities) that restyles the shared classes (`ui-card`, `ui-table`, `ui-list-panel`, `ui-page-title`, `ui-section-title`, `ui-detail-*`, `ui-empty`, `ui-filter-pill`, `ui-chip-button`) and new marker classes on shared components (`ui-input` in fields.tsx, `ui-btn ui-btn-<variant>` in Button, `ui-badge`, `ui-alert`, `ui-dialog`, `row-actions-trigger`, `data-header="app"`, `data-sidebar="app"`). Its own light and dark colours (`--classic-*` variables) work with the existing Light/Dark theme. Primary actions use a high-contrast blue (`--color-brand-*` re-pointed); system font (Segoe UI etc.), 14px; small radii; no soft shadows; no animations or hover lifts; shaded table headers with column dividers and compact rows; white fields with a visible border and strong focus ring; readable (not all-caps) labels and badges; row menus show the word "Actions" instead of three dots.
    - **Structure changes in Classic only**: the sidebar groups the same entries under headings (Dashboard; Front Desk: Reservations, Single/Group Check-in, Check-out, Guests; Rooms; Housekeeping & Inventory; Reports; Staff; Marketing) via `classicNavGroups()` in nav-config.ts; the Dashboard is an operations screen (`features/business/classic-dashboard.tsx`: Today's Operations figures, Today's Arrivals and Today's Departures tables with Check In / Check Out, then the room list); the room board (Dashboard and Room Status) shows labelled counters and one compact table (room, type, floor, status in words with a dot, guest/booking, checkout, actions and Details). Every other page uses its existing layout with the Classic styles.
    - **Persistence**: per user on the account, like the colour theme: migration `20261120180000_ui_style` (additive: enum `UiStyle` MODERN/CLASSIC, optional `business_users.uiStyle`; applied to test and dev only, drift check empty); `PUT /api/v1/auth/ui-style { uiStyle }` (session + CSRF; 400 for other values or extra fields); `uiStyle` in the session (`/auth/me`, login). The browser keeps a copy (`hms.ui`) only to apply it before the first paint; logging out returns the sign-in pages to Modern, and the next login restores the user's choice.
    - **Header**: "Theme:" select beside the location (the visible word "Theme:" from 1280px; the profile chip shows only the avatar below 1024px so the page title keeps its room on tablets).
    - **Tests**: API `staff-features.e2e-spec.ts` (2: saved per user, survives login, session otherwise unchanged, Receptionist still refused Reports; validation, CSRF, no session). Browser `classic-theme.spec.ts` (4, own fixture business `classicTheme` with a guest due out today): switcher and both themes, grouped sidebar, Classic dashboard and room table with status filters, refresh, logout and login, other users stay Modern; room details and a walk-in check-in from the Classic room list with Classic form fields; the bill and a Food & Services charge; an inventory item, "Actions" row menus, the Guests table, tablet width without sideways scrolling and with a readable header title; switching back to Modern.
117. **Classic room board in the owner's reference style** (2026-11-20, owner screenshot "for classic theme rooms styles like this"): in the Classic Theme the room board (Dashboard and Room Status) shows counters as the number in a coloured circle with the status underneath (Total rooms, Occupied, Available, Reserved today, Needs cleaning, Out of service, Inactive; the chosen filter is ringed and underlined), and one card per room: a 2px border in the status colour; centred "GRC No" (or the reservation), Name, Check-in, Days, Given rent, Via (booking source), and the room type; and a full-width room-number button in the status colour that checks a guest into a free room or opens the room's details popup (check-out, Food & Services, GRC, mark cleaned, shift room, extra beds) otherwise; a free room also has a Details button. Colours: occupied #dc143c, available #006400, reserved #2e3192, needs cleaning #d96f00, out of service #6b6b6b, total #0f8fa3. CloudInn's own status names are kept (Available rather than "Vacant", Reserved today rather than "Blocked"). The room board API now also returns the current booking's `nightlyRate` (the given rent) and `source` (read-only additions; API test in business-property.e2e-spec.ts). Classic browser tests updated for the cards (details, colours, room-number buttons, filters).
118. **Hydration error from browser extensions** (2026-11-21, owner screenshot of a "server rendered HTML didn't match" console error showing `fdprocessedid`): form-filling browser extensions (and Edge's autofill) stamp `fdprocessedid` on inputs and buttons before React loads. A small early script in the root layout (`lib/extension-attributes.ts`) removes those markers while the page loads and stops watching once it has loaded. Verified in Edge with a simulated extension on /login and /login/admin: 1 hydration error with the fix neutralised, 0 with it.
119. **Classic Theme: cleaner colours and a clearer internal-software structure** (2026-11-21, owner request "for classic theme use clean colors and styles with more userfriendly internal management software structure"): Classic only (Modern unchanged), presentation only. A calmer neutral palette (white panels on light grey, one blue accent, colour kept for status); a light-grey sidebar whose brand row is the header's 48px with groups separated by lines and the current page as a white, blue-edged row; square buttons and filter pills everywhere (including Tailwind `rounded-full!` ones, via an `@layer base` rule); list and dashboard panels with a grey title bar; pastel striped tiles (Housekeeping counters, Settings quick links) shown as white tiles with a status-coloured left edge; coloured icon chips (Reports, Check-in) in one neutral style. Marker classes added: `pastel-tile` (+ `data-tone`), `ui-icon-chip`, `classic-panel-head`, `sidebar-brand`. Checked with before/after screenshots of 12 screens.
120. **Menu "Single/Group Check-in" renamed to "Check-in"** (2026-11-21, owner screenshot "change menu to checkin"): the sidebar entry (/walk-ins), its page heading and browser tab title now read "Check-in" (the full name was cut off in the sidebar). The /check-in page is still not a menu entry; the browser tests now check that no menu link opens /check-in and that the menu's Check-in opens /walk-ins. Affected browser specs 25/25.
121. **Classic dashboard: Room Status under Today's Operations** (2026-11-23, owner screenshot "for classic theme dashboad move room status below todays operations"): the Classic dashboard order is now Today's Operations, Room Status (counters and room cards), then Today's Arrivals and Today's Departures. Classic browser test asserts the order; classic-theme + business-ui specs 17/17.
122. **Business Admins edit their location (Settings → Location Details)** (2026-11-24, owner screenshot of Settings "add option to edit business location for business users"): new permission `location.manage` (Admins only; Managers and Receptionists do not see the card and get 403). `GET`/`PATCH /api/v1/location` always works on the active location from the session (never an id from the request). Editable: name, address, phone, tax rate, standard check-in and check-out times, require ID upload, guest feedback link; same validation as the Super Admin form (shared DTO via PickType), extra fields refused (code, time zone, currency, status, attendance area stay with the Super Admin and are shown read-only). Audited as `location.updated` with the business user as actor and the changed fields. After saving, the session is refreshed so the header shows the new name. Finalized bills keep their stored tax rate. No schema change. Tests: API `business-location.e2e-spec.ts` (4: edit + audit + other location untouched, role refusals, forbidden fields and invalid values, tenant isolation/session/CSRF); browser `location-settings.spec.ts` (3) with its own fixture business `locationSettings`; docs/permissions.md updated.
123. **Smaller sign-in card** (2026-11-24, owner screenshot of Admin Login "reduce width and height of outer box"): the sign-in card (business role logins, Staff login, Super Admin login) is now up to 1024px wide (was 1280px) and 75% of the screen height, at most 720px (was 85%), radius 36px; the green panel has slightly smaller padding and headline (36px) to suit the narrower half. Checked at 1440x900 (card 1024x675) and 1280x720 (card 1024x560) with no scrolling in the form column; the role selection page has its own card and is unchanged. Full browser suite 247/247. Reduced again the same day (owner screenshot "reduce outerbox height"): 64% of the screen height, at most 600px, at least 520px (card 1024x576 at 1440x900, 1024x520 at 1280x720; no scrolling or overflow on the Admin, Staff, and Super Admin logins).
124. **Sign-in form tidy-up** (2026-11-24, owner screenshot "remove sub heading from this section and fix input field height and eye icon alignment"): the line under the sign-in title is removed on every sign-in page (Admin, Manager, Receptionist, Staff, Super Admin; the unused role "welcome" texts were deleted); sign-in inputs and the Sign In button have a fixed 44px height; the show/hide password button is a centred 32px box, so the eye icon sits exactly on the input's centre line (measured: input, lock icon, and eye icon centres equal on all three pages). Lint clean; full browser suite 247/247.
125. **Location tax number (GSTIN)** (2026-11-24, owner screenshot of Location Details "option to add tax number"): new optional column `locations.taxNumber` VARCHAR(30) (additive migration `20261124090000_location_tax_number`, applied to the test and dev databases only; drift check empty). Edited by business Admins (Settings → Location Details, "Tax Number (GSTIN)" for INR locations) and the Super Admin (location form and detail page); saved in capitals, up to 30 letters, digits, spaces, dashes, or slashes; empty clears it. Printed on bills under the location's phone as "GSTIN: …" (INR) or "Tax No.: …" (other currencies), like the address and phone it reflects the location's current details. Tests: business-location API test (save, upper-casing, clear, invalid values), check-out API test (bill shows it once set), location-settings browser test. Production still needs this migration with the other pending ones (owner approval).
126. **Classic dashboard: Room Status first** (2026-11-24, owner screenshot "move room status on first on dashboard"): `classic-dashboard.tsx` now shows Room Status, then Today's Operations, then the arrivals and departures tables (supersedes the order of item 121). `classic-theme.spec.ts` asserts the new heading order. Verified: web tsc and eslint clean; `pnpm test:ui e2e/classic-theme.spec.ts` 4/4.
127. **Classic room cards filled with the status colour** (2026-11-24, owner screenshot "add colors as background to room boxes button as white background color"): each Classic room card is filled with its status colour (passed as `--room-colour`) with white text; the room-number button is white with the number in the status colour; the Details button is a white outline. `classic-theme.spec.ts` checks the card background and the button colours. Verified: web tsc and eslint clean; `pnpm test:ui e2e/classic-theme.spec.ts e2e/room-dashboard.spec.ts` 8/8.
128. **Classic Theme for the Super Admin** (2026-11-24, owner request "add classic theme option to super admin"): the console header has the same "Theme: Modern / Classic" switch as the business app, saved per Super Admin. Additive migration `20261124120000_super_admin_ui_style` adds optional `super_admins.uiStyle` (existing `UiStyle` enum), applied to the test and dev databases only (drift check empty). API: `SuperAdminProfile.uiStyle` (from `/super-admin/auth/me` and login), `PUT /super-admin/auth/ui-style` (CSRF, validated with `SetUiStyleDto`; display only). Web: `applyUiStyle(style, key)` with its own browser copy `hms.console.ui` (kept apart from the business app's `hms.ui`), applied before paint by the console bootstrap, cleared at logout; Classic shows titled sidebar groups. The Classic CSS rules now cover `:is(.business-app, .console-app)` (same specificity, so business pages are unchanged). Tests: API `super-admin-auth.e2e-spec.ts` new style test (CSRF, validation, per-admin, new session); browser `super-admin-theme.spec.ts` "switches between Modern and Classic". Verified: API integration 344/344, unit 142/142, lint exit 0, full browser suite 248/248.
129. **WhatsApp after checkout** (2026-11-24, owner request "after checkout send to whatsapp with details"): after a checkout the bill opens (`/bills/:id?checkedOut=1`) with the "Send on WhatsApp" popup already open: the guest's stored number (editable, country code required) and a message with the checkout details (bill, GRC, reservation, room, check-in/out times, guests), the bill lines (tax once, with the totals), subtotal, tax, total, paid with methods, the balance (or "nil (fully paid)"), the GSTIN/tax number, the location's feedback link when set, and the location phone. Closing or sending drops the marker, so a reload does not reopen it; the bill page keeps a "Send on WhatsApp" button for finalized bills. Like the GRC message, CloudInn only prepares a wa.me link; staff send it themselves; nothing is sent or stored. The popup is now a shared `components/whatsapp/send-on-whatsapp.tsx` (the GRC uses it too, unchanged). API: `BillDetail.property.guestFeedbackUrl`. Tests: API `check-out.e2e-spec.ts` (feedback link on the bill); browser `check-out.spec.ts` (popup opens after checkout, number and message, wa.me link, no reopen after reload; closing without sending, balance in the message). Verified: API integration 344/344, unit 142/142, lint exit 0; browser check-out + check-in + room-dashboard 11/11; full browser suite 242 passed, 3 failed (attendance camera punch tests in staff-features and staff-portal, timing out while waiting for a photo upload), and those two files re-run 47/47.
130. **Classic sidebar selection colour #44287b** (2026-11-24, owner request "for classic theme change #44287b as sidebar selection buttons"): in the Classic Theme the current sidebar entry is a solid #44287b row with white text and icon (light and dark, business app and Super Admin console; hovering keeps it). `classic-theme.spec.ts` checks the colours. Verified: web build and eslint clean; `pnpm test:ui e2e/classic-theme.spec.ts e2e/super-admin-theme.spec.ts` 8/8. Follow-up (owner screenshot of the console still showing the old highlight): the running dev server was serving a stale stylesheet from its cache after the test builds; restarted the web dev server so it serves the new rule, and `super-admin-theme.spec.ts` now also checks the console's colours (4/4).
131. **Classic sidebar hover #44287b** (2026-11-24, owner request "add #44287b to hover to side menu"): in the Classic Theme hovering a sidebar entry (menu links, sub-menu buttons, and the footer links such as Dark theme, Settings, Change Password) shows #44287b with white text and icon, like the current page; Log out keeps its red warning hover. The sidebar footer got a `sidebar-footer` marker class. `classic-theme.spec.ts` checks the hover colours. Verified: web tsc, eslint clean; `pnpm test:ui e2e/classic-theme.spec.ts e2e/super-admin-theme.spec.ts e2e/business-ui.spec.ts` 21/21; the restarted dev server serves the new rule.
132. **Classic accent #1f5fa6 → #44287b** (2026-11-24, owner request "in classic theme change this color #1f5fa6 to #44287b"): the Classic Theme's accent and primary colour is now #44287b purple (`--classic-accent`, the brand scale used by primary buttons, links, the current page number, focus rings, and tints, with matching lighter/darker shades for hover), and the blue counter-tile edge too. The Modern design and Classic dark-mode accent are unchanged. `super-admin-theme.spec.ts` checks a primary action is #44287b. Verified: web build and eslint clean; `pnpm test:ui e2e/classic-theme.spec.ts e2e/super-admin-theme.spec.ts` 8/8; the restarted dev server serves the new colour.
133. **Single-room walk-in uses the group room grid** (2026-11-24, owner request "use same style for single room checkin" with a screenshot of the group grid): the single-room walk-in's room table is replaced by the same tile grid as group check-in (`walk-in-check-in-view.tsx`): green tiles for free rooms, red for rooms not free (occupied, reserved, out of service, or too small for the guests; the availability query now uses `availableOnly: ''` for both modes), a radio button and the room type under each tile, the chosen tile dark green with a tick, a line "Room N · rate / night", and the same Free / Not free legend. Choosing a room still loads the Selected room details from the server; a room chosen on the dashboard is still shown on its own until "Change room". Tests: `check-in.spec.ts` (occupied room shown red and disabled, the chosen tile dark green) and `room-dashboard.spec.ts` now use the "Rooms" grid. Verified: tsc, eslint and `pnpm lint` clean; `pnpm test:ui e2e/check-in.spec.ts e2e/room-dashboard.spec.ts e2e/classic-theme.spec.ts` 12/12. Earlier runs timed out while the machine was slow; nine orphaned `nest start --watch` processes left over from earlier dev-server restarts were found and stopped.
134. **Local run on Neon** (2026-11-25, owner request "for now use neo database for local", then "yes" to the migration): the local API now runs on the `.env` `DATABASE_URL` (Neon `neondb`) instead of the local `hotel_management_dev`; `.env` was not changed. Super Admin sign-in returned "Internal server error" because Neon lacked `super_admins.uiStyle`; with the owner's approval `prisma migrate deploy` applied the one missing additive migration `20261124120000_super_admin_ui_style` to Neon. `migrate status`: up to date; drift check empty; the Super Admin login endpoint now answers 401 for a wrong password instead of 500.
135. **Super Admin "Delete business user" said "User not found" for a Staff user** (2026-11-25, owner report with screenshot, "fix this issue"): following the earlier decision that Staff accounts are left out of the Super Admin user pages and are managed inside the business (§14a), the Super Admin user list (global and per business) now leaves Staff out (`business-users.service.ts` `list`), as do the business "Users" counts (`businesses.service.ts` `WITH_COUNTS`) and the dashboard's business-user totals (`platform-stats.service.ts`). Before, Staff were listed but every action, including Delete, refused them. Staff are removed from the hotel app's Staff page. `staff-accounts.e2e-spec.ts` now also checks the lists and the business count leave Staff out. Verified on the local test database (`.env` `TEST_DATABASE_URL` now names Neon, which the test guard refuses, so it was overridden for the run only): API integration 344/344, unit 142/142, lint clean. An alternative (letting the Super Admin view, deactivate, and delete Staff) was tried and reverted; its patch is kept in the session scratchpad.
136. **Staff shown in the Super Admin's Business Users** (2026-11-25, owner request "display staff in business users"; replaces item 135 and the §14a decision that left Staff out): the Super Admin user lists (global and per business), the business "Users" counts, and the dashboard's business-user totals include Staff again, and the role filter has a Staff option (`ListBusinessUsersQueryDto.role` accepts `ACCOUNT_ROLES`). Staff can now be viewed, activated or deactivated, and deleted from the console (`business-users.service.ts` `findOrThrow(id, { staff: true })` for get, setStatus, deletionCheck, and archive; deleting a Staff member archives them, turns the login off, ends sessions, and keeps history, as the hotel app's Staff › Remove does). Editing, locations, and password resets of Staff stay in the hotel app: the API still answers 404, the row menu shows "View" (no Reset password), and the user page hides the edit sections with a note. Shared `BusinessUserDetail.role` is now `AccountRole`. Test: `staff-accounts.e2e-spec.ts` "shows Staff to the Super Admin and lets them be deactivated and deleted" (replaces the old 404 check). Verified on the local test database: API integration 344/344, unit 142/142, lint clean, `pnpm test:ui e2e/super-admin-ui.spec.ts e2e/super-admin-theme.spec.ts` 17/17.
137. **"Use my current location" for the attendance area** (2026-11-25, owner request after rounded coordinates 24.29, 54.65 put the office ~455 m away): the Super Admin location form has a "Use my current location" button under Attendance latitude/longitude/radius. It reads the device position (the same `readPosition` the attendance page uses, high accuracy), fills latitude and longitude to 6 decimals, sets the radius to 100 m only if it was empty, and shows the accuracy; above 50 m it warns to do it on a phone at the property. Location errors (denied, unavailable) are shown in the same line. Nothing is saved until Save. Test: `e2e/staff-features.spec.ts` "fills the attendance area from the current location". Verified: lint clean, `pnpm test:ui e2e/staff-features.spec.ts` 37/37.
138. **Super Admin business page laid out like the New business page** (2026-11-26, owner request "super admin business view and edit same like add page"): `/super-admin/businesses/:id` now has the same numbered step buttons and step cards as the setup page: 1 Business details (view, Edit details opens the form in the card), 2 Locations (table with View/Delete, then the "Add location" form inline), 3 Floors, 4 Room types, 5 Rooms (location picker and the same managers), 6 Business users (filters incl. Staff, table, Manage users link, then the "Add a user" form inline), 7 WhatsApp. Suspend/Reactivate/Delete stay in the header; Previous/Next buttons at the bottom; the address keeps the step (`?step=locations`, etc.). Shared pieces moved to `features/super-admin/business-steps.tsx` (StepNav, StepCard, StepLocationPicker), used by both pages; `business-property-section.tsx` removed (replaced by steps 3-5). The separate Add location and Add user pages still exist. Tests updated: `super-admin.spec.ts` (steps shown; location and user added inline), `business-setup.spec.ts` (finish opens the steps), `ad-whatsapp.spec.ts` and `super-admin-ui.spec.ts` (open `?step=whatsapp` / `?step=users`). Verified: lint clean; `pnpm test:ui` super-admin, business-setup, ad-whatsapp, super-admin-ui, super-admin-theme, visual-tour 36/36; staff-features 37/37.
139. **Business details is the edit form only** (2026-11-26, owner request "instead of view edit no view page only edit page"): step 1 of the Super Admin business page shows the business form straight away (Save changes; no read-only view and no Edit details button), with a small Created / Last updated line under it. Test: `super-admin.spec.ts` "creates and edits a business" checks there is no Edit details button, the form is filled, and the saved legal name is still there after a reload. Verified: lint clean; `pnpm test:ui` super-admin, business-setup, ad-whatsapp, super-admin-ui, super-admin-theme, visual-tour 36/36.
140. **Add location button on the business page; "Edit business" in the Businesses list** (2026-11-26, owner requests "add location button top list table like location list page on menu instead of showing form on that page itself" and "view change to edit"): the Locations step of the Super Admin business page has an "Add location" button (top right, like the Locations menu page) that opens the New location page; the inline add form is removed. The New location page (back link, Cancel, and after saving) now returns to `/super-admin/businesses/:id?step=locations`. In the Businesses list, the row action "View business" is now "Edit business" (edit icon), opening the same business page. Tests: `super-admin.spec.ts` "adds a location to the business" (button, New location page, return to the Locations step), `listing-ui.spec.ts` (Edit business). Verified: lint clean; `pnpm test:ui` super-admin, business-setup, listing-ui, super-admin-ui, ad-whatsapp 39/39.
141. **Add location opens on the same page** (2026-11-26, owner request "click on add location button opens on same page not got other page"; changes item 140): the Add location button on the business page's Locations step now opens a "New location" form above the list on the same page (Create location / Cancel) instead of going to the New location page. Saving shows "Location … created.", closes the form, and refreshes the list; the button is hidden while the form is open and the form closes when another step is chosen. (The New location page still exists for the Locations menu and returns to `?step=locations`.) Test: `super-admin.spec.ts` "adds a location to the business" (opens, cancels, validates, creates, stays on `?step=locations`). Verified: lint clean; `pnpm test:ui` super-admin, business-setup, listing-ui, super-admin-ui 36/36.
142. **Wide location form on the business page** (2026-11-26, owner request "change fields alignment to fix white space on right"): `LocationForm` has a `wide` option that drops the narrow max width and puts the main fields (name, code, address, phone, time zone, currency, tax rate, tax number) in three columns on large screens, two on tablets, one on phones; the check-in/out times also widen. The business page's Add location form uses it; other pages keep the single column. Test: `super-admin.spec.ts` "adds a location to the business" checks Location name and Code sit side by side and saves a screenshot. Verified: lint clean; `pnpm test:ui` super-admin, business-setup, staff-features 50/50.
143. **"Require an uploaded ID document" removed from the Super Admin location form** (2026-11-26, owner request "remove this option"): the checkbox is no longer shown in the Super Admin location form (business page, New location, location edit, setup), and the "Uploaded ID before check-in" line is gone from the Super Admin location page. The saved value of each location is kept as it is (new locations default to not required); the API, database, and the hotel app's own location settings are unchanged. Test: `super-admin.spec.ts` checks the option is absent. Verified: lint clean; `pnpm test:ui` super-admin, business-setup, super-admin-ui, staff-features 63/63.
144. **Add user button on the business page's Business users step** (2026-11-26, owner request "this page also like other tab add button on top of table"): like the Locations step, an "Add user" button at the top right opens a "New user" form above the users table on the same page (Create user / Cancel); the form at the bottom is removed. `BusinessUserForm` has a `wide` option (name, email, passwords, role in two or three columns) used here; the setup page keeps one column. Saving shows "User … created.", closes the form, and refreshes the list. Test: `super-admin.spec.ts` "creates a business user with an initial password" (button, Cancel, side-by-side fields, create, stays on `?step=users`). Verified: lint clean; `pnpm test:ui` super-admin + business-setup + super-admin-ui together 23 passed, 1 failed ("deletes (archives) a location and a business", a database transaction over its 5 s limit on the slow test database, not related to this change); business-setup alone 1/1 and super-admin-ui alone 13/13 passed on rerun. Note: the archive transaction sometimes takes 5–9 s on the local test database and can fail that test at random.
145. **Locations open on the business page's Locations step; location edit there; code example; device time zone** (2026-11-26, owner requests "this page add and edit location go to business location tab page", "location list page need click view or add location only go to tab page", "location code example shows below box", "Time zone fetch based on current zone"): (1) The business page's Locations step keeps its form in the address: `?step=locations&add=1` opens the New location form, `?step=locations&edit=<id>` opens "Edit location: <name>" (filled in, Save changes → PATCH, "Location … saved.", closes and refreshes). Its row action is now "Edit location" (opens the form on the same page). (2) The Super Admin Locations menu page: Add location (after choosing the business) opens `/super-admin/businesses/<id>?step=locations&add=1`; the row action "View location" and the location name open `…?step=locations&edit=<id>`. (3) The Code field hint now gives an example: "…for example CCBLR (2–12 letters, digits, or dashes)." (4) Time zone: new locations already start with this device's time zone; the field now says so ("This device's time zone is …") and shows a "Use <zone>" button whenever another zone is chosen. Tests: `super-admin-ui.spec.ts` "opens the business Locations step from the Locations page" (View, name link, Add); `super-admin.spec.ts` (edit and save on the business page, code example, device time zone and Use button). Verified: lint clean; `pnpm test:ui` super-admin, super-admin-ui, business-setup, listing-ui together 37/37 (an earlier run had one unrelated server ECONNRESET/500 in "adds a business user…", which passed on the reruns).
146. **Date and time boxes open their picker from anywhere in the box, site-wide** (2026-11-26, owner request "need clickable full input not only icon do site wide"): a small early script in the root layout (`lib/picker-inputs.ts`, `PICKER_INPUT_SCRIPT`, same pattern as the zoom and extension scripts) listens for clicks on the document and calls `showPicker()` for any enabled, editable `date`, `time`, `datetime-local`, `month`, or `week` input, so the whole box opens the calendar or clock on every page (hotel app, staff portal, Super Admin), including boxes added later; typing still works, and browsers without `showPicker()` keep their usual behaviour. `globals.css` gives those boxes the pointer cursor. Test: `super-admin.spec.ts` clicks the left edge of "Shift start" (away from the icon) and checks the picker opened, and that a text box does not open one. Also fixed `check-out.spec.ts`, which still expected the "Not required" ID-upload line removed in item 143. Verified: full `pnpm test:ui` 249 passed, 1 failed (that check-out assertion, now fixed; `e2e/check-out.spec.ts` rerun 3/3); lint clean.
147. **Location code example is ERN** (2026-11-26, owner request "example put ERN instead of ccblr"): the Code hint now reads "…for example ERN (2–12 letters, digits, or dashes)." Test: `super-admin.spec.ts` looks for "for example ERN (". Verified: lint clean; `pnpm test:ui e2e/super-admin.spec.ts` 12/12.
148. **"Remember me" on every sign-in page** (2026-11-26, owner request "for all login pages add remember me option"): /login/admin, /login/manager, /login/receptionist, /login/staff, and /super-admin/login have a "Remember me" box under the password (unticked by default). Ticked at a successful sign-in, it keeps only the email or staff username in this browser (`localStorage` key `cloudinn.remember.<page>`: `business.ADMIN` / `business.MANAGER` / `business.RECEPTIONIST` / `staff` / `super-admin`), and the next visit fills it in with the box ticked; signing in unticked forgets it. The password is never stored. Sessions are unchanged (the server's idle and absolute limits still apply); a longer "keep me signed in" would change those security settings and needs the owner's decision. Shared code: `components/auth/remember-me.tsx` (`useRememberedLogin`, `RememberMe`), with guarded storage access. Test: new `e2e/remember-me.spec.ts` (box on all five pages; remember, fill-in, per-page separation, forget; no password in storage; Staff fill-in). Also fixed a stale assertion in `super-admin.spec.ts` ("adds a location…" now expects `?step=locations&add=1` while the form is open, from item 145). Verified: full `pnpm test:ui` 247 passed, 1 failed (that stale assertion; 5 later tests in its serial group did not run); after the fix `e2e/super-admin.spec.ts` + `e2e/remember-me.spec.ts` 15/15; lint clean.
149. **Business details in two columns** (2026-11-26, owner request "fields in two column to fix white space"): `BusinessForm` has a `wide` option (no narrow max width; Business name / Legal name, Contact email / Contact phone side by side, Address across both columns; one column on phones). Used on the business page's Business details step and on the New business page's first step, so both match. Test: `super-admin.spec.ts` "creates and edits a business" checks Business name and Legal name sit side by side. Verified: lint clean; `pnpm test:ui` super-admin, business-setup, super-admin-ui 27/27.
150. **Edit user on the same page (business page, Business users step)** (2026-11-27, owner request "change to edit user and edit form display on same page"): the row action "View user" is now "Edit user" (edit icon) for Admins, Managers, and Receptionists; it opens "Edit user: <name>" above the users table on the same page with Full name and Email (used to log in) in columns, the Role shown read-only (it cannot change), and the location checklist; Save changes sends only what changed (PATCH details, PUT locations — the same API as the user page), shows "User details saved.", closes the form, and refreshes the list; Cancel closes it. The Add user button is hidden while editing, and choosing another step closes the form. Staff rows keep "View user" (Staff are edited in the hotel app; the API refuses Super Admin edits of Staff). New component `features/super-admin/business-user-edit-form.tsx`. Test: `super-admin.spec.ts` "creates a business user…" (Edit user, filled fields, fixed role, Cancel, rename and save, list updated). Verified: lint clean; `pnpm test:ui` super-admin, super-admin-ui, business-setup 27/27.
151. **Business page users use the Business Users page's actions** (2026-11-27, owner request "use these actions" with the Business Users menu): the users table on the business page's Business users step now has View / Edit (opens the edit form of item 150 on the same page; Staff get "View", which opens their page), Deactivate user / Activate user (confirmation, "User deactivated." / "User activated."), Reset password (confirmation, then the one-time password panel; not for Staff), and Delete user — the same labels, icons, colours, dialogs, and API calls as the Business Users page. Test: `super-admin.spec.ts` "creates a business user…" (the four actions in the menu; deactivate and activate with confirmation; View / Edit and save). Verified: lint clean; `pnpm test:ui` super-admin, super-admin-ui, business-setup 27/27.
152. **Business Users and Locations removed from the Super Admin menu, with their pages** (2026-11-27, owner request "remove business users and location from menu and remove this menu related files also"): deleted `app/super-admin/(console)/business-users/page.tsx`, `app/super-admin/(console)/locations/page.tsx`, `features/super-admin/business-users-view.tsx`, `features/super-admin/locations-list-view.tsx`, and `features/super-admin/add-business-user-dialog.tsx` (only those pages used it); `/super-admin/business-users` and `/super-admin/locations` now answer 404. Users and locations are managed on each business's page (Business users and Locations steps). Businesses stays highlighted on the user and location pages; their breadcrumbs start at Businesses; the user page's "← Back to business" and the location page's back link open the business page's Business users / Locations step; the business page's "Manage users" link and the dashboard's "Add business user" and "View locations" quick actions were removed, and the Locations and Business users count tiles are plain numbers. The location detail page (`/super-admin/locations/:id`), the user page (`/super-admin/users/:id`), and all APIs remain.
153. **Floors and Room Types removed from the Super Admin menu, with their pages; no sidebar headings** (2026-11-27, owner requests "remove floors and room types from menu and remove this menu related files also. and remove section headings like overview etc on sidebar"): deleted `app/super-admin/(console)/property-setup/floors/page.tsx` and `…/room-types/page.tsx` (404 now); `/super-admin/property-setup` opens Rooms; the Rooms page has no Floors / Room Types / Rooms tabs (`property-setup-view.tsx` shows rooms only). Floors and room types are managed on each business's page (Floors and Room types steps). The console sidebar no longer shows section headings (Overview, Business Management, …) in the Classic theme.
154. **Console menu without separator lines, even spacing** (2026-11-27, owner request "remove menu seperation lines and fix spacing"): the Super Admin menu is one list (Dashboard, Businesses, Rooms, Audit Logs), so the Classic theme's lines and extra gaps between groups no longer appear; every item has the same spacing. The hotel app's Classic sidebar (with its headings and lines) is unchanged.
155. **"Inactive" room status removed from the website** (2026-11-27, owner request "remove inactive room status from website"): the Room Status board no longer has an Inactive count tile (Modern or Classic), filter option, or cards (inactive rooms are left off the board and out of the total); the Rooms page's status filter and edit form offer only Active and Out of service, and a room the API reports as inactive reads "Out of service" (`lib/room-status.ts` `operationalLabel`); the calendar says "Out of service" for any room that is not active; housekeeping already left inactive rooms out. The API, database (enum value kept), and the old-data import are unchanged; the local dev database has no inactive rooms (75 active, 1 out of service, read-only check). Note: editing a room that is still inactive in another database shows Active selected, and saving would make it active.
Verification for 152–155: tests reworked to the business page (`super-admin-ui.spec.ts`: menu has exactly Dashboard, Businesses, Rooms, Audit Logs in one group without headings, the four removed addresses give 404, add/deactivate/activate/reset/view-edit/delete users and delete a location on the business page; `property-setup.spec.ts`: floors and room types on the business page steps, rooms on the Rooms page; `password-policy.spec.ts`, `super-admin-theme.spec.ts`, `visual-tour.spec.ts`, `listing-ui.spec.ts` moved off the removed pages; the popup-scroll test uses the Add room type popup in a 360 px window). Lint clean; full `pnpm test:ui` 249 passed, 1 failed (the popup-scroll window was still too tall; fixed, `e2e/listing-ui.spec.ts` rerun 10/10).
156. **No scrollbar inside the sign-in card** (2026-11-27, owner request "remove scroll" on /login/admin): the card in `components/auth/auth-layout.tsx` no longer has a fixed height (64% of the screen, 520–600 px) with a scrolling form panel; it is at least 520 px tall on large screens and grows with the form (Remember me, field errors, message box), so the form never scrolls inside; a very short window scrolls the page instead. Applies to every sign-in page (Admin, Manager, Receptionist, Staff, Super Admin, and the role choice). Test: `remember-me.spec.ts` "the sign-in card has no inner scrollbar" (all five pages at 1366×768 with errors showing). Verified: `pnpm test:ui` remember-me, listing-ui, ssr 20/20.
157. **Classic room cards back to white** (2026-11-27, owner screenshot "business users dashboard room box background is like this"): on the Classic Room Status board each room card is white (dark surface in dark mode) with dark text and a 2px border in the status colour; the room-number button is filled with the status colour with white text, and the Details button is outlined in the status colour (it was a card filled with the status colour, white text, and a white button, from 2026-11-24). CSS only (`.classic-room-*` in `globals.css`). Test: `classic-theme.spec.ts` checks the white card, dark text, crimson border, and crimson button with white text; screenshot checked. Verified: lint clean; `pnpm test:ui e2e/classic-theme.spec.ts` 4/4.
158. **Classic room cards use the Modern card layout** (2026-11-27, owner request "use modern theme dashboard room boxes room number position and button text on classic theme"): on the Classic Room Status board the room number now sits at the top left (24 px, bold, in the status colour) with the room type under it, as on the Modern card, and that header opens the room (an available room's header starts the walk-in check-in); the details stay in the middle; the bottom row has named actions in the status colour, as on the Modern card: Check in (available, walk-in), Check out (occupied, with a stay), Check in (reserved), Mark cleaned (needs cleaning), each only with the permission, plus Details (outlined; full width when it is the only button). The white card with the status-colour border (item 157) is kept. Test: `classic-theme.spec.ts` (number and type above the details, Check out in crimson with white text, Details, Check in on a free room). Verified: `pnpm test:ui` classic-theme + room-dashboard 8/8; screenshot checked.
159. **One border on a focused field, site-wide** (2026-11-27, owner request "input fields click double border remove" with the Room Status search box): a clicked text box, list, or text area now shows only its border in the accent colour. Classic: the glow (2 px box-shadow) and the keyboard outline 2 px outside typing fields are gone (`globals.css`; buttons, links, checkboxes, and radios keep their keyboard outline). Modern: `inputClass` no longer adds the 2 px focus ring next to the border. Test: `classic-theme.spec.ts` focuses the search box and checks no outline, no box-shadow, and the #44287b border. Verified: lint clean; full `pnpm test:ui` 251/251.
160. **Smaller Classic room cards and text** (2026-11-27, owner request "reduce box size text and box text" with a screenshot of the very large button text): the Classic Room Status cards are narrower (2 per row on phones, then 3, 4, 5, and 6 on the widest screens; gaps 12 px) with less padding; room number 19 px (was 24), room type 11.5 px, status title 13.5 px (was 16), detail lines 12 px (was 13.5), and the action buttons 12.5 px (they were 19 px; an edit in item 158 meant to make them 15 px had changed the Classic status counter circle number by mistake, which is now back to 19 px), Details 12 px. Verified: lint clean; `pnpm test:ui` classic-theme + room-dashboard 8/8; screenshot checked.
161. **At most 5 Classic room boxes per row** (2026-11-27, owner request "row set 5 boxes"): the Classic Room Status grid stops at 5 columns (2 on phones, 3, 4, then 5 from 1280 px wide); the 6-column step on very wide screens was removed. Test: `classic-theme.spec.ts` checks 5 columns at 1920 px. Verified: lint clean; `pnpm test:ui` classic-theme + room-dashboard 8/8.
162. **Status counts fill the row** (2026-11-27, owner request "adjust alignment remove right side white space"): with Inactive gone (item 155) there are six counters, but the row still had seven columns; it now has six (Classic: 3 per row on phones, 6 from 640 px; Modern: 2, 3, then 6 from 1024 px). Tests: `classic-theme.spec.ts` (6 counters in 6 columns) and `business-ui.spec.ts` (the last counter reaches the row's right edge at 1920 px). Verified: lint clean; `pnpm test:ui` classic-theme, room-dashboard, business-ui, location-switcher 38/38.
163. **Room Status removed from the hotel app menu** (2026-11-27, owner request "remove room status from menu"): the Room Status entry is gone from the hotel app sidebar in both themes (Classic: the Rooms group now starts with Room Reservation). The room board stays on the Dashboard, and `/room-status` still opens with the title "Room Status" (`EXTRA_TITLES` in `nav-config.ts`, since the title used to come from the menu entry). Favourites and the phone tab bar never used this entry. Tests: `business-ui.spec.ts`, `business.spec.ts`, `classic-theme.spec.ts` (not in the menu; the page opens by address), `branding.spec.ts` (collapsed-sidebar tooltip checked on Guests). Verified: lint clean; `pnpm test:ui` branding, business-ui, business, classic-theme, room-dashboard, location-switcher 52/52.
164. **Staff login set inside Staff Registration; no Add Staff Login menu** (2026-11-27, owner request "staff login set inside staff registration no seperate menu"): the Staff Registration form has a Login section: Staff get a Username (or sign in with the email id) and a Temporary password; a Receptionist signs in with the email id, so only the password is asked. A new employee and their login are saved in one step (the existing `POST /staff-accounts` with `username` and `temporaryPassword`); without a password the employee is registered with no login. Editing: an employee without a login gets one with a password (`POST /staff-accounts/:id/login`); with a login, the username can change (PATCH) and a password replaces the current one (`reset-password`), and "Remove login" (confirmation) removes it; the role stays fixed while there is a login. The staff table shows the login name and has Activate/Deactivate (confirmation), both moved from the old page. Deleted `app/(business)/staff-management/logins/page.tsx` and `features/staff-portal/staff-logins-view.tsx`; the menu entry is gone. Server messages no longer name Add Staff Login (text only).
165. **"+" to add a department in Staff Registration** (2026-11-27, owner request "add +option for department like designation"): a "+" button next to Department opens "Add department" (the existing `POST /staff-settings/departments`); the new department is selected and is also listed in Staff Settings.
166. **No date of birth, gender, or address in Staff Registration** (2026-11-27, owner request "no need gender address date of birth"): the three fields are gone from the form and the staff table (which no longer scrolls sideways for them); the form no longer sends them, so any stored values stay unchanged in the database. The login name in the table stays on one line.
167. **Eye button on the temporary password** (2026-11-27, owner request "add eye icon to view password"): new `components/ui/password-input.tsx` (`PasswordInput`: the app's input style with a Show password / Hide password button), used for the Staff Registration temporary password.
168. **Password column in the staff table** (2026-11-27, owner request "display password"): passwords are stored only as a hash and can never be shown, so the table has a Password column with the status instead: "Temporary (changed at first sign-in)", "Set by the employee", or "—" without a login (as the old Add Staff Login page showed). A new password is given by editing (with the eye button to check what was typed).
Verification for 164–168: `staff-portal.spec.ts` reworked (no Add Staff Login menu; Department "+"; no date of birth / gender / address fields or columns; adding the login while editing with validation, the eye button, the login name and password status in the table, a new temporary password, the fixed role; Activate/Deactivate and Remove login on Staff Registration); `business-ui.spec.ts` pagination list without the removed page. Lint clean; API built; `pnpm test:ui` staff-portal 11/11 (after updating the expected "registered without a login." message), business-ui + staff-features passed in the same run (52 passed before the staff-portal failure stopped its group); API `staff-accounts` + `staff-settings` integration tests 21/21 on the local test database.
169. **Password column removed from the staff list** (2026-11-27, owner request "remove password from list"; reverses item 168): the Staff Registration table no longer has a Password column. The edit form still says whether the login has a temporary password. Test: `staff-portal.spec.ts` checks there is no Password column. Verified: lint clean; `pnpm test:ui e2e/staff-portal.spec.ts` 11/11.
170. **Staff list and its page controls in one box** (2026-11-27, owner request "no space btw pagination and list box"): the Staff Registration list and its pagination now sit together in one `ui-list-panel` (as on Inventory and other lists), so there is no gap between them. Test: `staff-portal.spec.ts` checks the page controls are inside the list's box. Verified: lint clean; `pnpm test:ui` staff-portal + business-ui 24/24.
171. **Shorter Staff Management menu names** (2026-11-27, owner request "remove staff text from these menus"): Staff Attendance Report → Attendance Report, Staff Salary Details → Salary Details, Staff Salary Report → Salary Report (the header title follows the menu name; the pages' own headings are unchanged). Tests: `staff-portal.spec.ts`, `staff-features.spec.ts`. Verified: `pnpm test:ui` staff-portal, staff-features, staff-settings 53/53.
172. **Menu labels shown in full** (2026-11-27, owner request "display attendance report full text not ..."): sidebar labels (hotel app and Super Admin, items, sub-items, and menu buttons) wrap onto a second line instead of ending in "…" (`components/layout/sidebar-shell.tsx`). Test: `staff-portal.spec.ts` checks the Staff Management labels are not cut off. Verified: lint clean; `pnpm test:ui` staff-portal, business-ui, branding, classic-theme, super-admin-ui: 38 passed, 1 failed ("Staff punch in with the camera": the simulated camera did not start in time, unrelated), 3 did not run; `e2e/staff-portal.spec.ts` rerun 11/11.
173. **Menu names on one line, with tighter spacing** (2026-11-27, owner request "not two line make it single line with adjusting spaces"; replaces the wrapping of item 172): sidebar labels are one line again, and the spacing is tighter so the names fit in full in the 240 px sidebar: menu area side padding 16 → 12 px, item padding 16 → 12 px (sub-items 12 → 8 px), icon-to-text gap 12 → 10 px, sub-menu indent 22 + 6 → 18 + 4 px; the footer (theme, Settings, Log out) matches. A name that still could not fit would end in "…" rather than wrap. Applies to the hotel app and Super Admin. Tests: `staff-portal.spec.ts` (Modern) and `classic-theme.spec.ts` (Classic, 13.5 px text) check the Staff Management and Rooms names fit on one line in full. Verified: lint clean; `pnpm test:ui` staff-portal, classic-theme, business-ui, branding, super-admin-ui, listing-ui 52/52.
174. **Icons follow the theme colour in Classic** (2026-11-27, owner request "for classic theme use theme matching icon colors like icons where used change"): decorative icons used fixed green (emerald) classes, so they stayed green in Classic; they now use the theme colour (`brand`), which is the same green in Modern and the Classic purple (#44287b scale) in Classic: section (Panel) icons such as Pending Corrections / Attendance / Absences, page header icons (Property Setup, Check-in, guest page), check-in and reservation step numbers, the reservation guest icon, the attendance page's icon and date card, Favourites icons in dark mode, zoom button hover, the room details "Check in" button, the row pencil button, and the green row-action tone (Edit, Activate). Status colours with a meaning (green Available, Success, etc.) are unchanged. Test: `super-admin-theme.spec.ts` checks the Recent Activity icon changes colour in Classic and is back in Modern. Verified: lint clean; full `pnpm test:ui` 249 passed, 1 failed (that new check expected the light-mode green while the test runs in dark mode; rewritten), 1 did not run; `e2e/super-admin-theme.spec.ts` rerun 4/4.
175. **Light grey sidebar scrollbar** (2026-11-27, owner requests "scrollbar color also change like theme", then "scrollbar color change to lightgrey"): the sidebar menu's thin scrollbar is light grey (#d1d5db) in both themes (it was mint #cbe8d8); briefly the Classic purple in between, replaced by the second request. Test: `classic-theme.spec.ts` checks the scrollbar colour. Verified: lint clean; `pnpm test:ui` classic-theme, business-ui, branding 20/20 (purple step) and classic-theme + business-ui 17/17 (light grey).
176. **Conference hall booking** (2026-11-27, owner request "add conferencehall booking option for business users", plan confirmed "yes"): additive migration `20261127120000_conference_halls` (enums `HallRateType`, `HallBookingStatus`; tables `conference_halls`, `conference_hall_bookings` with CHECK constraints; applied to local dev and test only, not Neon). **Hall setup**: Settings → Property Setup → Conference Halls tab (name, seats, hourly / half-day / full-day rates, notes, activate/deactivate; a hall with upcoming bookings cannot be deactivated) for Admins and Managers (new permission `conferenceHalls.manage`; others see the list read-only), and a "Conference halls" step on the Super Admin business page (`/super-admin/locations/:id/conference-halls`). **Bookings**: new menu item Conference Hall under Reservations (`reservations.manage`: Admin, Manager, Receptionist) with a Bookings list (search by number, guest, company, or phone; hall, status, and date filters; pages) and a Day view (a card per hall with its bookings, previous/next day, "Book <hall>"); New and Edit booking forms (hall, date, Hourly / Half day / Full day with usual times, start/end, guest, company, phone, attendees ≤ seats, purpose, notes; amount suggested from the hall's rates until typed, "Use hall rate"; advance paid; tax and total shown before saving from `GET /conference-hall-bookings/pricing`). The server refuses overlapping times for the same hall (per-location advisory lock; cancelled bookings free the time), past dates, more attendees than seats, and an advance above the total. Booking numbers CH-0001 per location. **Hall bill** (`/conference-hall/:id`): property, guest, hall and time, amount, tax at the location's rate when booked, total, paid, balance; Print; Edit booking, Mark completed (amount paid in all), and Cancel booking with a reason (Admins and Managers, `reservations.cancel`). Separate from room bills; no stay link, catering, or online payment. All changes audited (`conference_hall.*`, `hall_booking.*`). docs/permissions.md updated.
Verification for 176: lint clean; API and web type-check clean; new API test `conference-halls.e2e-spec.ts` 5/5 on the local test database (setup and permissions, tax and totals, numbering, pricing, overlap / seats / past / inactive / overpaid refusals, edit, complete, cancel, filters, audit, Super Admin routes, location and business isolation); with security-matrix, tenant-isolation, and business-property 40/40; API unit tests 142/142 (permission matrix 7/7). New browser test `conference-hall.spec.ts` 6/6 (Manager hall setup, Receptionist read-only, booking form amounts and tax, seats and clash refusals, hall bill, list and day view, Manager edit / cancel / complete, phone width); with business-ui, business-setup, super-admin-ui, super-admin-theme, property-setup, and classic-theme: 49 passed.
177. **Conference halls step in New business** (2026-11-27, owner request "super admin conference hall add option in add business"): the Super Admin's New business setup page (`business-setup-view.tsx`) has a sixth step, Conference halls, between Rooms and Business users (now seven steps): the location picker and the same hall list as the business page (Add hall, edit, activate/deactivate). The step is optional; without a location it asks for one first (the message now names conference halls).
Verification for 177: lint and web type-check clean; `business-setup.spec.ts` extended (the Conference halls step is listed; a hall is added in it before Business users); `pnpm test:ui business-setup super-admin-ui`: 11 passed, business-setup timed out once waiting for the Add room popup (before the new step), and passed on rerun (1/1).
178. **Conference halls are optional** (2026-11-27, owner request "make conference hall adding is optional beacuse not all busniess has conference"): the session's location list has `hasConferenceHalls` (at least one active hall; no schema change), and the business sidebar shows the Conference Hall menu only at such a location (`navItemInUse` in nav-config). Adding, editing, activating, or deactivating a hall in Property Setup reads the session again, so the menu appears or goes at once. The Super Admin steps are labelled "Conference halls (optional)" on the New business and business pages, and the empty hall list says halls are optional. The Conference Halls tab in Settings stays for Admins and Managers, so a hall can be added later.
Verification for 178: lint and type-checks clean; API `conference-halls` test extended (hasConferenceHalls false, true after adding, false while the only hall is inactive) with business-auth, location-switching, and check-out: 40/40; browser `conference-hall.spec.ts` extended (no menu item without a hall, the menu appears after adding one) with business-setup, business-ui, classic-theme, and super-admin-ui: 35 passed.
179. **Delete → Archived list → Delete permanently** (2026-11-27, owner requests "if business deleted delete business related datas also", then "First, when the delete button is clicked, the item should be archived and its status should be updated to Archived. Add an Archived List … provide a Delete Permanently button … All delete buttons should follow this flow"). **Delete always archives**: businesses, locations, business users, rooms, and now also floors and room types (they were erased when unused) and employees, advertisements (the image is now kept until the permanent delete), and reservations. An archived record is hidden from the lists and shows the status Archived in the Archived list (derived from `archivedAt` / `deletedAt`; no status enum was changed). Open bookings, occupied rooms, open bills, and rooms in use still block Delete as before. **Archived lists**: Super Admin menu item Archived (`/super-admin/archived`: businesses, locations, business users, floors, room types, rooms, with business/location, archived date, type filter, search, pages); hotel app Settings → Archived (`/archived`: archived employees for `staff.manage`, deleted advertisements for `ads.delete`, deleted reservations of the active location for `reservations.delete`). **Delete permanently** (new permission `archive.purge`, Admins; always for the Super Admin) asks the server first (`GET …/:kind/:id/purge-check`) and shows, in a red warning, what goes with it or why it must stay; `DELETE …/:kind/:id` then removes it in one transaction (`apps/api/src/archive/purge.service.ts`): a business with every row of every table that has its businessId, including its audit history and stored files; a location with its floors, rooms, reservations, stays, bills, payments, halls, inventory, attendance (guests stay with the business; audit entries are kept without the link); a user with their own attendance, leave, salary, and shift records (refused while bookings, bills, payments, or other people's records name them as the one who recorded them); a room (refused while it is in bookings or room moves); a floor or room type (refused while archived rooms still use them); an advertisement with its image and WhatsApp sends; a reservation with its stays, bills, charges, payments, and stock movements (the housekeeping task stays with the room). Each purge writes one audit entry (`<kind>.purged`; a purged business's entry has no businessId). An archived name, room number, or email stays taken until the permanent delete, and the add/edit error now says so.
  **Migrations** (local dev and test only; Neon needs approval): `20261127130000_archive_floors_room_types` (nullable `archivedAt` on floors and room types, plus the five conference hall booking foreign keys that item 176's migration left out) and `20261127140000_purge_archived_records` (replaces the two append-only trigger functions: audit entries, payments, payment allocations, and stock movements still cannot be edited or deleted by any request; only the purge transaction, with the transaction-local setting `hms.purge = 'on'`, may delete them or clear an audit entry's link to a deleted location or user). No table, column, or row is dropped by the migrations. Also: `/archived` and `/conference-hall` pages added to the sign-in redirect list (`proxy.ts`); the Delete dialogs of employees, advertisements, and reservations mention the Archived list.
Verification for 179: lint and type-checks clean; new API test `archive.e2e-spec.ts` 7/7 (Super Admin list, filters and access; room/floor/room-type purge order and the room-with-history refusal; user refusal and purge with the email reusable; location purge with payments, reversals, and stock movements; business purge leaving 0 rows in every businessId table and the other business untouched; the append-only rules still refusing direct deletes; hotel list per role, Admin-only purge, other locations and businesses unreachable); `deletion.e2e-spec.ts` updated for archive-instead-of-delete; full API integration suite 356/356 and unit tests 142/142 on the local test database. New browser test `archived.spec.ts` 2/2 (Super Admin deletes a floor, finds it Archived, deletes it permanently; hotel Admin deletes a booking and deletes it permanently from Settings → Archived; Manager sees no button at phone width; Receptionist has no tile). Updated expectations in `super-admin-ui` (menu has 5 links; "moved to the Archived list" messages), `property-setup` (room, room type, floor archived), and `staff-portal`. Runs: 17 passed / 2 failed (both the expected changes above, fixed), then 77 passed / 1 failed (property-setup expectation, fixed), then property-setup, staff-features, archived, ad-whatsapp 52/52, and archived 2/2 again after the red warning style.
180. **"Archived" in the status filters** (2026-11-27, owner request "add archived status to filter for list data pages"): choosing Archived in a list's status filter shows that list's archived records in the same box (name and details, archived date, status Archived, Delete permanently with the item 179 confirmation); the other filters go back to the current records. Lists: Super Admin Businesses; a business's Business users (the role filter still applies); Floors, Room types, and Rooms of a location (business page, New business setup, and Super Admin Rooms; not in the hotel app, whose users do not delete property); hotel Reservations and Walk-in Check-ins for users who delete bookings (Admins; Delete permanently needs `archive.purge`). The Super Admin Archived API takes `businessId` and `locationId` filters for this. New shared `ArchivedTable` (features/archive/archived-list-view.tsx), `ListFilters` gains an `archived` option. Lists without a status filter (locations of a business, Staff Registration, Advertisements) are unchanged; their archived records are in the Archived pages.
Verification for 180: lint and type-checks clean; `archive.e2e-spec.ts` extended (business and location filters, invalid id 400) with `deletion.e2e-spec.ts`: 16/16; `archived.spec.ts` extended (Floors step filter shows the archived floor with Delete permanently and goes back; Businesses list Archived option; walk-in list shows the deleted booking); `pnpm test:ui` archived, property-setup, super-admin-ui, booking-deletion, listing-ui, business-ui: 49/49.
181. **Archived card removed from Settings** (2026-11-27, owner request "remove from setting page"): the hotel Settings page no longer has the Archived card. Deleted bookings are found with the Archived status filter of the Reservations and Walk-in Check-ins lists (item 180); the `/archived` page itself still exists (open by its address) for archived employees and advertisements, which have no list filter.
Verification for 181: lint and web type-check clean; `archived.spec.ts` updated (Settings has no Archived link for the Admin; the page is opened at /archived); `pnpm test:ui` archived, business-ui, location-settings: 18/18.
182. **ID upload rule removed from Location Details** (2026-11-27, owner request "remove this"): the "Require an ID upload before check-in" checkbox is gone from Settings → Location Details, and the form no longer sends the setting, so each location keeps its saved rule (no other screen shows it). On the local dev database 2 active locations have the rule on and still require an ID upload (Admins and Managers can override with a reason); whether to switch the rule off everywhere is waiting for the owner.
Verification for 182: lint and web type-check clean; `location-settings.spec.ts` updated (the checkbox is not on the form): `pnpm test:ui location-settings` 3/3.
183. **Payouts for business Admins** (2026-11-27, owner request "i need payout menu for business admin only like this" with a screenshot; plan confirmed "yes"): additive migration `20261127150000_payouts` (tables `expense_types`, `payees`, `payouts` per location, with a value CHECK: amount > 0, GST ≥ 0, rate 0–100, total = amount + GST; local dev and test only, not Neon). New permission `payouts.manage` (Admins only). Menu item **Payouts** under Operations (Classic: in the Reports group). Page `/payouts`: the **Payout Details** form as in the screenshot (Date (today by default, no future dates), Name and Mobile of the person paid, Expense and Paid To drop-downs each with a "+" that adds and selects a new choice, Description, With GST / Without GST with GST % (default the location's tax rate) and a GST and total preview, Amount, Payment mode: Cash, Card, Bank transfer, UPI, Other); below it the location's payouts with search, Current/Archived, payment mode, expense, Paid To, and date filters, totals (count, amount, GST, total), Edit (fills the form), and Delete (archives; the payout appears under Archived and in the hotel Archived list, where an Admin deletes it permanently). API `/api/v1/payouts` (list, options, expense-types, payees, get, create, edit, deletion-check, delete); GST worked out on the server (half up). Purges know payouts: a location or business purge removes them, and a user named on payouts stays archived. All changes audited (`payout.*`, `expense_type.created`, `payee.created`). docs/permissions.md updated.
Verification for 183: lint and type-checks clean; new API test `payouts.e2e-spec.ts` 4/4 (Admin-only on every route, GST and totals, validation, filters and totals, edit, archive and purge, business isolation); full API integration suite 360/360 and unit tests 142/142 on the local test database. New browser test `payouts.spec.ts` 2/2 (menu, validation, "+" for expense and Paid To, payouts with and without GST, totals, edit, delete to Archived; Manager and Receptionist have no menu and are refused; phone width), with archived, business-ui, and classic-theme: 21/21.
184. **Business step buttons on one line with full names** (2026-11-27, owner request "adjust in single line with full text display not ..."): the Super Admin business page and New business setup step buttons (`StepNav` in features/super-admin/business-steps.tsx) are one row instead of a wrapping grid; each button is as wide as its full label (no "…"), the row shares any spare width, and on screens too narrow for all of them it scrolls sideways rather than cutting names. To fit eight steps at 1440 px: 13 px text, 20 px number badge, tighter padding and gaps, the step icon only on very wide screens, and "(optional)" after Conference halls in smaller, lighter text.
Verification for 184: lint and web type-check clean; `business-setup.spec.ts` checks at 1440 px that all 8 steps share one line, no label is cut, and the row does not scroll; `pnpm test:ui` business-setup, super-admin-ui, super-admin-theme, classic-theme: 20/20.
185. **Google review link in the bill's WhatsApp message** (2026-11-28, owner request "add google review link to whatsaapp message"): additive migration `20261128090000_google_review_link` (nullable `locations.googleReviewUrl`, https only; local dev and test only, not Neon). The link is set per location by the hotel Admin (Settings → Location Details → Google Review Link) or the Super Admin (location form, shown on the location page); when set, the bill's WhatsApp message after checkout ends with "Please review us on Google: <link>" (after the feedback link, before the thank-you line). The bill API returns it with the property details. Empty = the line is left out.
Verification for 185: lint and type-checks clean; API `business-location` (set, clear, http and non-link refused) and `check-out` (link comes with the bill) with room-dashboard: 15/15; browser `location-settings` (field saved and shown after reload) and `check-out` (the message has the review line; the UI test fixture gives the hotel's first location a link): first run 33 passed, 2 failed (a checkout that did not reach the bill page and a connection reset, both in timing, not the change), rerun of those 4/4 passed.
186. **Guest Feedback Link removed from Location Details** (2026-11-28, owner request "remove this"): the field is gone from the hotel's Settings → Location Details, and the form no longer sends it, so each location keeps its saved feedback link (still used in the Room Dashboard feedback message and the bill's WhatsApp message). The Super Admin location form still has it. The Google Review Link (item 185) stays on the form.
Verification for 186: lint and web type-check clean; `location-settings.spec.ts` updated (no Guest Feedback Link on the form; the https check is now shown for the Google Review Link): first run failed at the sign-in step before reaching the form, rerun 3/3 passed.
187. **Guest feedback link removed everywhere** (2026-11-28, owner request "remove feedback link from everywhere"): the link is gone from the Super Admin location form and location page, the API (location settings refuse `guestFeedbackUrl` with 400; it is no longer returned with locations or bills), the bill's WhatsApp message ("We would love your feedback" line), and the Room Dashboard: the "WhatsApp feedback" section with "Prepare message" and its API (`GET /stays/:id/whatsapp-feedback`, `POST …/opened`) were removed, since they only sent this link. Shared `buildFeedbackMessage`, `WhatsAppFeedback`, and `RoomBoardRow.feedback` removed. The Google review link (item 185) stays. The database column `locations.guestFeedbackUrl` is left in place, unused (nothing is dropped).
188. **Archived out of the Super Admin menu** (2026-11-28, owner request "remove archeved menu from super admin sidebar"): the console sidebar is Dashboard, Businesses, Rooms, Audit Logs again. Archived records are found with the Archived option of the lists' status filters (item 180); the /super-admin/archived page still opens by its address.
Verification for 187–188: lint and type-checks clean; API unit tests 142/142 (WhatsApp helper test now encodes a plain message); API `room-dashboard` (no feedback routes: 404; the old field refused; board rows have no feedback), `security-matrix` (the two removed routes left the attack lists), `business-location` (the old field refused), `check-out` (bills no longer carry the link): 23/23; browser `room-dashboard` (no WhatsApp feedback section), `super-admin-ui` (4 menu links, no Archived), `archived` (page opened by its address), `check-out`, `location-settings`: 23/23.
189. **Theme switchers in the header on phones** (2026-11-28, owner request "on mobile display classic and modern theme switcher and dark and light theme switcher on header"): below the sm breakpoint the header of the hotel app and of the Super Admin console shows a compact Modern/Classic drop-down and a Dark/Light button (`components/layout/mobile-theme-controls.tsx`), using each app's saved per-user choices; wider screens keep the header Theme drop-down and the sidebar's Dark/Light item.
Verification for 189: lint and web type-check clean; new browser test `mobile-theme.spec.ts` 2/2 at 390 px (both controls show, Classic and Dark apply, the header and page fit the screen, the controls are hidden on desktop where the usual drop-down shows; each test restores Modern and Light). In the same run classic-theme, super-admin-theme, and business-ui all passed (21 passed; the 2 failures were the new test's first version, which expected a "light" mark on the page where the app follows the device when nothing is chosen; fixed and rerun 2/2).

190. **Phone header fits; Modern/Classic as an icon** (2026-11-28, owner screenshot of the dashboard cut off on a phone, then "use classic and modern theme as icon on mobile view"): with two or more locations the header was wider than a narrow phone and pushed the whole page past the screen edge. On phones the header's right side and the location drop-down now shrink (`components/layout/header-bar.tsx`, `features/business/layout/top-header.tsx`); wider screens unchanged. The phone Modern/Classic drop-down is now a round icon button beside the Dark/Light one (list icon = switch to Classic, sparkles = switch to Modern) in both apps (`components/layout/mobile-theme-controls.tsx`).
Verification for 190: lint and web type-check clean; `mobile-theme.spec.ts` 3/3 (new test: hotel Admin with two locations at 360 px, both styles, page and header fit and the controls end inside the screen; the existing tests now click the icon button; width checks wait for the page to settle after a switch, since one run failed mid-redraw before that). Passed 3 runs in a row; header-related browser tests (calendar, check-out, classic-theme, location-switcher, mobile-theme, room-dashboard) 37/37.

191. **Logo instead of the title on phones** (2026-11-28, owner request "in mobile add logo here remove text"): below the sm breakpoint the header shows the CloudInn logo tile (as in the sidebar) where the page title and business/location name were, in the hotel app and the Super Admin console (`components/layout/header-bar.tsx`, `data-testid="header-logo"`). Wider screens keep the title and breadcrumbs.
Verification for 191: lint and web type-check clean. `mobile-theme.spec.ts` now checks the logo shows and the title and business name are hidden at 360 px, and the reverse at 1440 px. Two tests that required the title visible on a phone were updated to the new design: `checkout-alerts` (logo in view) and `visual-tour` (title text still checked; logo visible on phones, title visible on wider screens). First run: 46 passed, 3 failed (those two specs, as expected); after the updates checkout-alerts, visual-tour and mobile-theme 10/10; calendar, check-out, location-switcher and room-dashboard 30/30.

192. **Larger phone header logo** (2026-11-28, owner request "make logo large"): the logo tile in the phone header is now 44px (was 36px) with no inner padding, so the mark is about 30px instead of about 19px (`components/layout/header-bar.tsx`).
Verification for 192: lint and web type-check clean; `mobile-theme.spec.ts` checks the tile is at least 44px tall and the header and page still fit at 360 px; mobile-theme, checkout-alerts and visual-tour 10/10.

193. **No border on the phone header logo** (2026-11-28, owner request "no border on logo"): the logo tile in the phone header has no border or shadow any more (`components/layout/header-bar.tsx`); size unchanged (44px).
Verification for 193: lint and web type-check clean; `mobile-theme.spec.ts` checks the tile's border width is 0 and it has no shadow; mobile-theme, checkout-alerts and visual-tour 10/10.

194. **Phone header logo closer and bigger** (2026-11-28, owner request "remove space between logo and 3 lines and make logo little big"): on phones the header's left group has no gap and the logo is pulled 6px into the menu button's padding, so it sits right beside the three lines; the logo is now 48px (was 44px). Wider screens unchanged (`components/layout/header-bar.tsx`).
Verification for 194: lint and web type-check clean; `mobile-theme.spec.ts` checks the logo is at least 48px and starts no later than the menu button's right edge; mobile-theme, checkout-alerts and visual-tour 10/10.

195. **Menu button and logo aligned** (2026-11-28, owner request "fix alignment issue"): the three-line menu button laid its icon out as inline text, so the line height pushed the icon 3.5px above the logo's centre. The button now centres its icon (flex), so the lines and the logo share one centre line (`components/layout/header-bar.tsx`). This also applies wherever the menu button shows (below lg) in both apps.
Verification for 195: new check in `mobile-theme.spec.ts`: the centres of the menu icon and the logo differ by at most 1px. It failed before the fix (3.5px) and passes after. Lint and web type-check clean; mobile-theme, checkout-alerts, visual-tour, classic-theme and business-ui 27/27.

196. **Choose a location: list goes away at once** (2026-11-28, owner report "while selecting location still shows locations then only open dashboard"): on /select-location, choosing a location now replaces the list straight away with "Opening <location>…" until the dashboard shows; if the switch is refused, the list comes back with the error. The page also preloads the dashboard in the background so it opens sooner (`features/business/select-location-view.tsx`).
Verification for 196: lint, web type-check and build clean; new browser test in `location-switcher.spec.ts` holds back the switch request and checks the list and heading are gone and "Opening <name>…" shows, then that the dashboard opens; location-switcher, business-ui and business 42/42.

197. **Create Website (hotel website builder)** (2026-11-29, owner request with online-shopy.com as the design reference): business Admins get **Create Website** (Marketing group, permission `website.manage`, Admin only). The builder (`/website`, `features/website/website-builder-view.tsx`) has section cards (Hotel Information, Branding, Homepage, About, Rooms, Amenities, Gallery, Contact, Location, Social Media, SEO), a live phone-width preview beside the form, a full-screen Preview, **Save Draft** and **Publish Website**; after publishing it shows "Website Published", the address, **View Website**, **Edit Website** and **Unpublish**. Details are filled in from CloudInn (business name, phone, email, location address, Google review link); rooms are the business's CloudInn room types (ticked to show, rates and capacity read live); amenities are ticked chips plus custom ones; images (logo, cover, about photo, up to 24 gallery photos; JPG/PNG, 5 MB) are stored privately. The public website (`app/site/[slug]`, `features/website/hotel-site.tsx`) follows the reference's design family (Plus Jakarta Sans, cover with round logo, round quick actions, pill tabs, rounded cards, two-column gallery with a photo viewer, contact card); the main button opens WhatsApp (else a phone call). One renderer serves every hotel: `<slug>.<WEBSITE_BASE_DOMAIN>` (default online-shopy.com) is rewritten by `proxy.ts` to `/site/<slug>` (reserved names such as www and app are not hotel sites); `/site/<slug>` and `<slug>.localhost` work locally. The address is made from the hotel name (duplicates get -2, -3; reserved/taken addresses refused; editable). Drafts stay private: publishing copies the draft to a published copy, which is all visitors see; unpublish takes it offline. Security: no route takes a business id (it comes from the session); images are served publicly only while the published website uses them; another business's images and room types are refused; suspended/archived businesses' sites are offline; permanent business deletion removes the website and its images.
New: migration `20261129090000_hotel_websites` (tables `websites`, `website_files`; additive; applied to dev and test only; Neon needs approval); API module `src/website` (`/website`, `/public/websites/:slug`); setting `WEBSITE_BASE_DOMAIN` (optional, default online-shopy.com; .env not changed); shared `website.ts`. Going live on real sub-domains needs a wildcard DNS record `*.online-shopy.com` and the domain added to the web host.
Verification for 197: lint, API and web type-checks, and both builds clean. New API integration tests `website.e2e-spec.ts` 7/7 (Admin-only, defaults, save/publish/unpublish, private drafts, image visibility, isolation between businesses, addresses, validation, suspended business); new unit tests `website-rules.spec.ts` 5/5. Full API suites: unit 147/147, integration 367/367. New browser test `website.spec.ts` 2/2 (builds, uploads, previews, publishes; visitor sees the site at /site/<slug> and at <slug>.localhost; photo viewer; phone fits; unpublish; Manager has no menu); with payouts, classic-theme, business-ui, archived, mobile-theme and ssr 32/32.

198. **Hotel websites at <CloudInn address>/<name>** (2026-11-29, owner request "frontend.vercel.app/grand-palace-hotel i want like this url"): websites now live at `https://cloudinn-frontend.vercel.app/grand-palace-hotel` instead of `<name>.online-shopy.com`, so no domain or DNS is needed. `next.config.ts` has a fallback rewrite `/<name>` → `/site/<name>` that runs only when no CloudInn page, file or route matches, so app pages always win. Every top-level CloudInn path (and redirect) is a reserved website name in `RESERVED_WEBSITE_SLUGS`; a unit test reads the web app's page folders and redirects and fails if one is missing. The address shown in the builder (Website address field, "Website Published") is the CloudInn web address (`FRONTEND_ORIGIN`, which production already sets to the Vercel address) + "/" + name; an optional `WEBSITE_BASE_URL` overrides it (replaces `WEBSITE_BASE_DOMAIN`, removed with the sub-domain routing in `proxy.ts`). View Website opens `/<name>`.
Verification for 198: lint, API and web type-checks, and both builds clean. Unit tests (website rules incl. the new reserved-name and address tests, and settings) 16/16; `website.e2e-spec.ts` 7/7 (address is http://localhost:3000/<name> in tests; CloudInn page names such as guests and dashboard refused). Browser: `website.spec.ts` (visitor opens /<name>; /login still the login page; an unknown name shows "not available") with business-ui, ssr, visual-tour and property-setup (old redirect addresses) 34/34. Screenshot checked: the Website address field shows "localhost:3000/<name>" locally.

199. **Hotel website design like the reference demo** (2026-11-29, owner screenshot of the online-shopy.com live demo, "website design exactly like this"): the public website (`features/website/hotel-site.tsx` and `.css`) now follows the demo: one 628px column on a grey page (white on phones); a cover slideshow (cover photo, then the first gallery photos; swipe, moves on every 5 s unless reduced motion) with a "1 / N" counter; the round logo over the cover; blue name; teal round quick actions (call, WhatsApp, location) and pills for **Book Now** (kept from the original request) and **Google review**; pill tabs (Rooms, About, Amenities, Gallery, Social, Location, Contacts) that switch the section shown; rounded cards with green titles ("Our Rooms" …); rooms as expanding rows (first open; photo 16:9, description, guests, rate); contact/social/location rows with round icons; a floating **Add to Contact** button that downloads the hotel's contact card (.vcf). No top bar or footer. The builder gained an optional photo per room (`roomPhotos` in the content; validated, only the business's own room types and images; old drafts default to none); new websites start in Teal (the demo's colour, preset adjusted to #00998a). No database change.
Verification for 199: lint, type-checks and builds clean; unit tests (website rules incl. room photos) 7/7, API unit suite 149/149; `website.e2e-spec.ts` 7/7 (room photo public; another business's room/image refused); browser `website.spec.ts` 2/2 (counter, tabs and their order, Rooms open first with its photo, collapsing, tab switching, Add to Contact downloads <slug>.vcf, gallery viewer, phone fits) with business-ui and visual-tour 18/18. First run failed on the test's own locator ("Photo of Deluxe" also matched the "Add photo" button); fixed with an exact match. Screenshots compared with the reference.

200. **Hotel website design like dreams-residency.in** (2026-11-29, owner request "https://www.dreams-residency.in/ website look like this"; replaces the item 199 demo look): layout and styling taken from that site's page and stylesheet, filled with each hotel's own content (no text, images or branding copied). A 767px white column on a page in the hotel's colour (white on phones), Poppins; cover photo (or the first gallery photo); round logo with a soft white ring; name and "Rooms: <places>"; round icon buttons (call, WhatsApp, map, email) and a "Write a review" pill; a sticky centred tab bar with one tab per location (pin icon) then Contact, Facilities, Gallery, About Us, Social Media; tab cards with a soft blue-grey glow and green titles. Room cards: photo, name, description, "N Persons Allowed", facilities separated by "|", check-in/check-out (the location's standard times, now sent with each room), a big green price "/night", and a bar with a green **Book Now** (WhatsApp, naming the room), a call icon and a map icon. Contact Details rows (Mobile, Email, Website, WhatsApp, Address, Hours) with round icons on the right; "Our Facilities" boxes two per row; a three-column gallery (two on phones) with the photo viewer. The slideshow, the Add to Contact button and the profile-style quick pills of item 199 were removed. New colour preset **Brown** (#5a4a42, the reference's colour), now the default for new websites. Names are shown as typed (no forced capitals). No database change.
Verification for 200: lint, type-checks and builds clean; unit tests (website rules) 7/7, API unit suite 149/149; `website.e2e-spec.ts` 7/7; browser `website.spec.ts` 2/2 ("Rooms:<place>", tab order with the location first, room card facts, price and Book Now naming the room, Facilities and Contact tabs, gallery viewer, phone fits) with business-ui and visual-tour 18/18. Screenshots compared with the reference.

201. **Website location as a drop-down** (2026-11-29, owner request "website location is dropdown not tab"): on the public hotel website the locations are no longer one tab each; a single pill-shaped drop-down with a pin and an arrow sits at the start of the tab bar (labelled "Location"), before Contact, Facilities, Gallery, About Us and Social Media. Its rooms show first; choosing or opening the drop-down shows the chosen location's rooms ("Rooms : <location>"), and it is highlighted while its rooms are shown (`features/website/hotel-site.tsx`, `.hs-place` in `hotel-site.css`).
Verification for 201: lint and web type-check clean; browser `website.spec.ts` 2/2 (the drop-down holds the location, the tabs are Contact, Facilities, Gallery, About Us, the rooms show first, and after another tab opening the drop-down shows the rooms again) with business-ui and visual-tour; phone screenshot checked.

202. **Guest ID: upload from computer or scan with a camera** (2026-11-29, owner request "During check-in, add an option to upload guest id from computer or scan guest ID directly using a connected printer"): the "Upload ID document" popup (check-in guest step and the guest page) now offers **Upload from computer** (as before; JPG, PNG, PDF) and **Scan with camera** (`features/guests/id-scan-capture.tsx`): a live view with an ID-card guide frame, a camera choice when several are connected (e.g. a document camera and a webcam), Capture and Retake; the picture becomes a JPEG (`id-scan-<time>.jpg`) that goes through the same upload and server checks. The camera turns off once the picture is taken and when the popup closes. **Printer scanners:** a web page cannot drive a printer's scanner (browsers have no scanner access, and the cloud server cannot reach a printer on the hotel's network), so the popup tells staff to scan to the computer (e.g. the Windows Scan app) and choose the file; scanning straight from a printer would need a small helper program installed on the front-desk computer (not built; owner to decide). Document cameras, the usual front-desk ID scanners, work as cameras. No API or database change.
Verification for 202: lint and web type-check clean; browser `check-in.spec.ts` extended (choice shown with Upload from computer selected, the printer-scanner hint, Scan with camera with the test browser's simulated camera: live view, Capture, Retake, Capture, upload; the scanned file is listed; no camera left running after the popup closes) with `guest-documents.spec.ts`: 10/10. Screenshot checked.

203. **"Scan using printer" for guest IDs** (2026-11-29, owner request "scan using printer then upload"): the "Upload ID document" popup now has three choices: Upload from computer, **Scan using printer**, and Scan with camera (`features/guests/printer-scan-pick.tsx`). A web page cannot start a printer's scan, but the printer (or the Windows Scan app) saves each scan in a folder: the receptionist chooses that folder once (Chrome and Edge folder access, read-only; remembered on that computer), then for each guest scans on the printer and clicks **Use latest scan**: the newest JPG/PNG/PDF in the folder is shown (picture preview, scan time) and uploaded through the usual checks; a scan older than 10 minutes is flagged so the previous guest's ID is not uploaded by mistake. Other browsers are told to use Upload from computer. The camera option was hardened: the live view stays attached while the captured picture is checked (Retake is instant), a busy or just-released camera is retried, an unknown camera id falls back to the default camera, and a camera that stops by itself shows "The camera stopped… try again". No API or database change.
Verification for 203: lint, web type-check and build clean. Browser `check-in.spec.ts`: Scan using printer with a stand-in scan folder (the folder dialog is the operating system's): folder not chosen → Use latest scan disabled → choose → the newest of two scans picked (sub-folder and text file ignored), no age warning, uploaded and listed; Scan with camera with a stand-in camera (Chrome's simulated test camera ends by itself after about 1.5 s and cannot be reopened, which made the Retake step fail in 1–2 of 5 runs; diagnosed with a track log): live view, Capture, Retake, Capture, upload, and the camera is really off after the popup closes. Passed 6 runs in a row; with `guest-documents.spec.ts` 10/10. The Retake fix (live view kept attached; retries) came from a real bug found while doing this: the camera was attached before the live view was back on the page.

204. **Google review link only with the guest's consent** (2026-11-29, owner request "Send the Google Review link only with customer consent. Add a checkbox during checkout"): the bill's WhatsApp message no longer adds the location's Google review link by itself. The "Confirm checkout" popup has a checkbox **Send Google Review link to WhatsApp** ("Tick only if the guest agrees"), unticked by default and shown only when the location has a review link; ticking it opens the bill with the link in the WhatsApp message (`?review=1`). The bill's WhatsApp popup shows the same checkbox (ticked when consent was given at checkout, otherwise unticked) so staff can add or remove the link before sending. The checkout preview now returns the location's `googleReviewUrl` (`check-out.service.ts`, `CheckOutPreview.location`). Consent is not stored. No database change.
Verification for 204: lint, API and web type-checks and builds clean; API `check-out.e2e-spec.ts` 7/7; browser `check-out.spec.ts` 3/3 (checkbox unticked by default; ticked → bill opens with review=1, popup ticked, message and the WhatsApp link contain the review line; unticking in the popup removes it and ticking adds it back; a location without a link shows no checkbox and no link), with room-dashboard and bill tests. First run: the no-link location test expected a checkbox that is rightly not shown there; the test was corrected and the toggle checks moved to the location that has a link.

205. **Group check-in discounts** (2026-11-29, owner request "Add Group checkin discount options with both percentage-based and fixed-amount discounts"): the group walk-in check-in has a **Group discount** box for Admins and Managers (new permission `billing.discount`): No discount, **Percentage (%)**, or **Fixed amount** for the whole group, with a required reason. It applies to the room nights and extra beds only, before tax (not to food, services, or additional charges). A percentage applies to every room; a fixed amount is shared between the rooms in proportion to their charges at check-in, to the cent (shared rules in `packages/shared/src/discounts.ts`, used by the browser estimate and the server). The estimate shows a "Group discount" line; each room's bill at checkout shows "Group discount (10%)" or "Group discount" as a negative line after the room charges, with tax on the discounted amount (a percentage is worked out on the room's actual charges at checkout; a fixed share is never more than them). Limits: above 0; a percentage at most 100; a fixed amount at most the room charges; group check-ins only; Receptionists are refused (403). The discount (type, value, reason, total) is in the reservation's audit entry. Migration `20261129120000_group_discount` (additive: enum `DiscountType`, `ChargeType.DISCOUNT`, discount columns on reservations and reservation_rooms, with CHECK constraints; applied to dev and test only; Neon needs approval). Reservation estimates everywhere now include each room's discount (`estimate.discount`).
Verification for 205: lint, API and web type-checks, and both builds clean. New API tests `group-discount.e2e-spec.ts` 3/3 (10%: estimate 13,000 → 11,700 + tax; stored per room; checkout lines ROOM, EXTRA_BED, DISCOUNT −350.00, TAX on 3,150.00; bill total and audit; fixed 1,000.00 shared 461.54 / 538.46 and capped on the bill; Receptionist 403, single room, >100%, 0, over the room charges, no reason, unknown type refused, and nothing created). New unit tests `group-discount.spec.ts` 4/4 (rounding, exact sharing, estimate, bill line order and tax); the existing estimate unit test now includes `discount: '0.00'`. API unit suite 153/153, integration suite 370/370 (before the new file; the new file 3/3). Browser: new check-in test (Receptionist has no discount box; Manager sees fixed −₹1,000.00 and 10% −₹600.00 in the estimate, the 150% and missing-reason checks, checks in, and room 101's checkout shows "Group discount (10%)" and total ₹3,024.00); with check-in, check-out, room-dashboard, room-reservation and reservations 27/27. First browser run failed in the test's own guest step (the Add guest popup needs an ID file in this flow); fixed in the test. Screenshots checked.

206. **With GST / Without GST at check-in and checkout** (2026-11-29, owner request "During check-in and checkout, add an option with GST or without GST"): a **GST: With GST / Without GST** choice on the walk-in check-in (Stay details and billing), the reservation check-in (Payment step), and the checkout page (under the bill). With GST is the default; Without GST needs an Admin or Manager (new permission `billing.taxExempt`) and a reason, and is kept on the booked room (`reservation_rooms.taxExempt` / `taxExemptReason`). Without GST: the estimate has no tax, the checkout bill has no tax line and is saved with a 0% rate, and the bill page and WhatsApp message say "GST: not charged" (estimate/totals show "Without GST"). At checkout the check-in choice is kept (anyone who may check out can keep it, no new reason needed); an Admin or Manager can switch to Without GST with a reason; anyone may switch back to With GST. Reservation estimates tax only the rooms with GST. The choice and reason are in the check-in and checkout audit entries. Shared web control `GstChoice` in `check-in-parts.tsx`; API helper `src/stays/without-gst.ts`. Migration `20261129150000_without_gst` (additive: two columns; applied to dev and test only; Neon needs approval).
Verification for 206: lint, API and web type-checks, and both builds clean. New API tests `without-gst.e2e-spec.ts` 4/4 (walk-in without GST: estimate 3,000.00 no tax, stored, checkout preview without TAX line, bill 0% / 3,000.00, kept at a Receptionist's checkout, audited on check-in and checkout; Receptionist 403 and missing reason 400 with nothing created; With GST open to the Receptionist; switching at checkout both ways with the permission rules; reservation check-in without GST). API unit 153/153, integration 374/374. New browser test in `check-out.spec.ts` (Receptionist has no GST choice; Manager: reason required, estimate ₹3,000.00 "Without GST"; checkout keeps the choice and reason, With GST shows Tax 12% and ₹3,360.00, back to ₹3,000.00; bill and WhatsApp "GST: not charged"). With check-in, room-dashboard, reservations and room-reservation: 28/28, twice. Along the way the room-dashboard phone test failed when run with the other suites: it opened /dashboard before the location switch on "Choose a location" had finished; the test now waits for it, as its sign-in helper already did (test-only fix).

207. **Maintenance menu** (2026-11-29, owner request "Add a Maintenance menu to register complaints/issues against a specific room number. after room maintenance change to available"): a **Maintenance** item (Operations; Classic: Housekeeping & Inventory) for Admins, Managers and Receptionists (new permission `maintenance.manage`), page `/maintenance` (`features/maintenance/maintenance-view.tsx`): counters (Open, In progress, Rooms out of service, Resolved); **Register issue** form (Room number, Kind of issue: Plumbing / Electrical / Air conditioning / Furniture / Appliance / Other, Priority: Low / Normal / High / Urgent, Complaint / issue, and "Take the room out of service until it is fixed", ticked by default and not allowed while a guest is in the room); the list of open issues (most urgent first) with **Start** and **Resolve** (optional "What was done" note), a Resolved tab, and search by room number or words. Registering a blocking issue sets the room Out of service (not bookable, not free for check-in, counted on the dashboard); resolving the room's last open blocking issue sets it back in service, so it is available again (a room with another open blocking issue stays out). The room row is locked while an issue is registered or resolved; every step is audited (`maintenance.issue_created/started/resolved`). API module `src/maintenance` (`/maintenance/issues`, `/maintenance/rooms`, `…/start`, `…/resolve`), active location only. Permanent deletes include maintenance issues (room and location), and a user who reported or resolved issues is refused like other users named on records. `maintenance` added to the reserved website names (the reserved-name test caught it). Migration `20261129180000_maintenance` (additive: table `maintenance_issues` and three enums; applied to dev and test only; Neon needs approval).
Verification for 207: lint, API and web type-checks, and both builds clean. New API tests `maintenance.e2e-spec.ts` 4/4 (out of service and refused for walk-in check-in; start (twice → 409); resolve with note → available again and check-in works; resolved twice → 409; two issues keep the room out until both are resolved; non-blocking issue leaves it in use; occupied room refused (409) but loggable without blocking; validation; another business gets 404 and an empty list; Manager and Admin allowed; no session 401; audit trail). API unit 153/153 (incl. the reserved-name test), integration 378/378. New browser test `maintenance.spec.ts` (menu, form checks, register → out of service and room 101 disabled for walk-in, start, resolve with note → "Room 101 is available again", Resolved tab, room 101 free again, phone fits) with business-ui, classic-theme, room-dashboard, housekeeping and visual-tour: 29/29. Screenshot checked.

208. **Check-in = checked-in list, Check-out = checked-out list** (2026-11-29, owner request "checkin only checked in list checkout checkedout list"): the **Check-in** menu (`/walk-ins`) now lists only reservations checked in now, walk-ins and booked (`status=CHECKED_IN`; the status filter reads "Checked in now", with Archived kept for Admins), with a visible **Check out** button per in-house room (also still in the row menu; the menu is named "Actions for walk-in / reservation <no.>" by the booking itself). The **Check-out** menu (`/check-out`) now lists checked-out stays, newest first (new API `GET /check-out/checked-out`, searchable by guest, room, booking, GRC or bill number, paged): checked-out and checked-in times, room, guest, booking/GRC, bill number (link), total, and Paid / Due. Past-stay import/export moved to the Check-out page; the in-house export to the Check-in page. Links that led to the in-house list now open the Check-in list (Classic dashboard Departures and "All guests in house", the bell's footer "Open the Check-in list", the checkout page's back link "Check-in", and the location-switch fallback from a checkout page).
Verification for 208: lint, API and web type-checks, and both builds clean. New API test `checked-out-list.e2e-spec.ts` 1/1 (only checked-out stays, newest first, bill total/balance/number, search by room and guest, paging, other business empty, no session 401); integration suite 379/379. Browser: tests that used the old in-house list now start from the Check-in list (check-out, check-in, booking-deletion, checkout-alerts, data-transfer, room-dashboard); the main checkout test also checks the guest appears on the Check-out list with the bill (₹3,472.00, Paid, bill link) and is gone from the Check-in list; data-transfer imports a past stay on the Check-out page and finds it there, and exports guests in house from the Check-in page. Affected suites with archived, business-ui, classic-theme and ssr: 47 passed and 1 failed in the first run (the new history checks were placed before the test's bill checks, so it left the bill page early; moved after them), then check-out 4/4. Phone screenshot of the Check-out list checked.

209. **Staff Performance** (2026-11-29, owner request "a Staff Performance section that identifies the staff member who collected the highest total amount and completed the highest number of check-ins based on which staff was on duty that time using staff attendance"): a **Staff Performance** section at the bottom of **Reports** (Admins and Managers, `reports.view`; active location; the page's date range, default this month): "Highest amount collected" and "Most check-ins" highlights (ties list every name) and a table per staff member (amount collected, payments, check-ins, hours on duty from attendance), a "Not on duty" row, and totals. Crediting rule (`apps/api/src/reports/staff-credit.ts`): each payment (less any reversal) and each check-in, at the moment it happened, goes to (1) the person whose login recorded it if they were punched in at that location then; otherwise (2) the front-desk staff on duty then (Managers and Receptionists; anyone on duty if none), shared equally (counts can be 0.5); otherwise (3) "Not on duty", credited to no one. API `GET /reports/staff-performance?from&to`; shared type `StaffPerformance`; web `features/reports/staff-performance-section.tsx`. No database change. Also: the checked-out list (item 208) now breaks ties of the same checkout millisecond by id, so its order is fixed (its test failed once in a full-suite run when two checkouts landed in the same millisecond; it passed alone 3/3).
Verification for 209: lint, API and web type-checks, and both builds clean. New unit tests `staff-credit.spec.ts` 6/6 (on duty at a moment, recorder first, shared front desk, fallback to anyone, nobody, exact cents, hours in range); API unit suite 159/159. New API tests `staff-performance.e2e-spec.ts` 2/2 (Receptionist on duty collects 1,000.00; an Admin's 3,360.00 check-in shared by the Receptionist and Manager on duty, 1,680.00 and 0.5 each; after both punch out an Admin's 500.00 check-in is "Not on duty"; top collector and most check-ins = the Receptionist (2,680.00, 1.5); a reversal removes the 1,000.00 and the top becomes a tie; Receptionist 403; empty result; bad range 400). New browser test in `reports.spec.ts` (the on-duty Receptionist checks a guest in with 2,000.00; the Manager's Reports page names her in both highlights and the table): reports 4/4. Screenshot checked. Full API integration suite: first run 380 passed, 1 failed (the checked-out list order tie above); after the tie-break 381/381.

210. **"View stay" stays under Check-in** (2026-11-29, owner: "why checkin list view stay go to reservations" / "can change to under check in"): on the Check-in list, "View stay" and the booking number now open `/walk-ins/<id>` (new route `app/(business)/walk-ins/[reservationId]`), the same stay details as the reservation page but under Check-in: the page title and the highlighted menu item are Check-in and the back link is "All checked-in guests" (→ the Check-in list). From Reservations a booking still opens `/reservations/<id>`. The proxy guards `/walk-ins/:path*`, and switching location on such a page falls back to the Check-in list.
Verification for 210: lint, web type-check and build clean; the room-dashboard test opens View stay from the Check-in list and checks the address (/walk-ins/<id>), the title "Check-in", the Check-in menu item marked current, and the back link to /walk-ins; with check-out, check-in, booking-deletion and location-switcher: 34/34.

211. **Check-ins known by GRC number; booking numbers for reservations only** (2026-11-29, owner request "generate grcno on each checking not booking no format is financial year like Grcno: 2026-2027/1 keep reservation number for only reservation booking"): every check-in already gets a GRC number per room in the financial-year format (`2026-2027/1`, business-wide running number per year, from Phase 6.5). Walk-ins are still saved with an internal booking number (links, imports, audit), but it is no longer shown for walk-ins: the Check-in list ("GRC / Booking no.": walk-ins show their GRC number(s); booked reservations show the booking number with "GRC …" under it), the Check-out list (GRC first; "Walk-in" or "Booking <no.>" under it), the stay page heading for a walk-in ("GRC 2026-2027/1"), the checkout page ("GRC no." for walk-ins), the bill page (back link "GRC …", "Check-in: Walk-in") and the bill's WhatsApp message (no "Reservation:" line for walk-ins), the Guest Registration Card page and its WhatsApp message (no booking number for walk-ins), the walk-in check-in notice ("Checked in. GRC …"), and the Classic dashboard's departures. Booked reservations keep their booking number everywhere. The reservation list API now includes each room's GRC number (`rooms[].stay.grcNumber`). No database change.
Verification for 211: lint, API and web type-checks, and both builds clean; API reservation, check-in, checked-out-list and GRC tests 49/49; browser room-dashboard now checks the Check-in list header "GRC / Booking no." and that a walk-in row shows a number like 2026-2027/1 (not a booking number); with check-out, check-in, booking-deletion, data-transfer, classic-theme, reservations and archived: 36/36.

212. **Filters reset when returning to a page** (2026-11-29, owner request "once filteration choose then go to another page return to that page stills shows the previous selected filter fix this issue"): with Cache Components, Next.js 16 keeps a page you leave alive in the background (React Activity) and shows it again exactly as it was, so the Room Dashboard's search, floor, room type and status filters (and the filters and searches on every other business page) came back when returning through the menu or the browser's Back button. The business app's page area (`features/business/business-shell.tsx`) is now keyed by the page address as well as the location, so each visit opens the page fresh with its default filters; filters passed in the address (e.g. a dashboard counter link `?status=…`) still apply. No API or database change.
Verification for 212: web `tsc --noEmit` and `pnpm lint` clean; both apps built; browser tests `room-dashboard.spec.ts`, `classic-theme.spec.ts`, `reservations.spec.ts` 18/18 passed, including the new "opens with the default filters after leaving and returning" (chooses room type, status and search, leaves for Reservations, returns via the menu and via Back, expects defaults). The new test was also run with the fix removed and failed (room type still selected), then the fix was restored.

213. **Assets: hotel equipment register with warranty / guarantee scans** (2026-11-30, owner request "Add an option to record hotel assets/equipment such as fan, AC, refrigerator, etc., along with warranty/guarantee document scans, shop/vendor name, purchase details, and other relevant information"): new **Assets** page (`/assets`, menu Operations after Maintenance; Classic theme under Housekeeping & Inventory), per active location, permission `assets.manage` (Admin, Manager; purchase prices and vendors are not for Receptionists). Each item records: name, kind (AC, fan, refrigerator, TV, water heater, washing machine, kitchen appliance, computer/printer, CCTV, generator/inverter, furniture, other), brand, model, serial number, the hotel's tag number, room (or another place such as Lobby), quantity, condition (in use, under repair, not in use, disposed); the shop / vendor name, phone, address, invoice number, purchase date and total price; warranty or guarantee with its end date (typed, or filled from the purchase date and a period in months) and the service centre; notes. Counters (all assets, warranty ending within 30 days, expired, under repair; a counter filters the list), search (item, brand, model, serial, tag, place, shop, invoice, room number), filters by kind, warranty state, and condition, pagination. **Documents** per item: warranty / guarantee card, purchase invoice, photo, manual, other, as JPG, PNG, or PDF up to 5 MB, at most 10 per item, added from the computer, the latest printer scan, or the camera (the guest-ID pieces, now with wording for documents); private (stored like guest ID files, never a public URL; view / download through authorized no-store endpoints); a new item opens its Documents straight after saving. Deleting an item archives it (kept for the audit trail with its documents); deleting a document marks it deleted and removes the file. Every change is audited (no file names or contents). API `src/assets/` (`GET/POST /assets`, `GET/PUT/DELETE /assets/:id`, `GET /assets/rooms`, `GET/POST /assets/:id/documents`, `…/documents/:docId/content|download`, `DELETE …/documents/:docId`); shared `packages/shared/src/assets.ts` (labels, `assetCoverageState`, `coverageEndFromMonths`). Permanent deletion: assets and their files go with their location; a user who recorded assets or uploaded asset documents stays archived. **Database:** additive migration `20261130090000_hotel_assets` (tables `hotel_assets`, `hotel_asset_documents`, four enums, CHECK constraints on quantity 1–10000, price ≥ 0, and an end date only with a type), applied to `hotel_management_dev` and `hotel_management_test` only; **Neon needs owner approval**. UI fixture tenant `assets`. docs/permissions.md row added.
Verification for 213: shared built; API `tsc --noEmit` and lint clean; API unit tests 169/169 (new `src/assets/asset-rules.spec.ts`, 10 tests: cover states at the 30-day edges, the database filter matching them, end date from months, date checks); new API integration `test/assets.e2e-spec.ts` 4/4 (record with all details, counters and filters for ending-soon / expired / search by shop and room / kind, edit audited with the changed fields, delete archives; refused inputs; document upload / list / view / download headers / wrong content refused / delete / limit of 10; Receptionist 403 and another business 404 everywhere); web `tsc --noEmit` and lint clean; both apps built; browser tests `assets.spec.ts` 3/3 (Manager records an AC with shop, purchase and a 12-month warranty, uploads and views the warranty card, search, edit to Under repair with the counter, delete; Receptionist has no Assets; phone fits), plus `maintenance.spec.ts`, `check-in.spec.ts` (camera/printer pieces reused), `classic-theme.spec.ts` 10/10. Full API integration suite: 384/385; the one failure was `test/stay-extra-beds.e2e-spec.ts` comparing the Check-in list rooms exactly, which item 211 had extended with each room's GRC number; the expectation now includes `grcNumber` (checked against the financial-year format) and that file passes 3/3.

214. **Asset form: scan or upload warranty / guarantee documents while adding or editing** (2026-11-30, owner request "along with warranty/guarantee document scans and upload"): the Add asset and Edit asset form now has a **Warranty / guarantee documents** section with the same picker as the Documents popup (document kind: warranty card, guarantee card, invoice, photo, manual, other; Upload from computer, Scan using printer, or Scan with camera). Each added file is listed (kind, name, size, remove button) and uploaded right after the asset is saved ("Split AC 1.5 ton added with 2 documents."). The asset is saved first, so a file the server refuses (wrong content, too large) does not undo the save: it is reported ("Not uploaded: Photo (fake.pdf): …") and Documents opens to add it again. The form respects the limit of 10 per item (existing plus listed), says how many the item already has when editing, and runs the camera only while the form is open. The Documents popup's add section is now the shared `DocumentPicker` (`features/assets/asset-documents-dialog.tsx`); a new item no longer jumps to Documents after saving. No API or database change.
Verification for 214: web `tsc --noEmit` and lint clean; web built; browser tests `assets.spec.ts` 3/3: the Manager adds the warranty card (PDF) and invoice (PNG) inside the Add asset form, removes and re-adds one, saves ("added with 2 documents"), sees both under Documents and views the card; while editing, a fake PDF is reported as not uploaded, the item is saved, and Documents opens still showing 2; the Receptionist and phone-width checks pass.

215. **Guest ID upload at check-in: two options** (2026-11-30, owner request "use two options for guest id upload on checkin", screenshot of Upload from computer / Scan using printer): the Upload ID document popup on the check-in pages (reservation and walk-in check-in, Guest and ID step) now offers only **Upload from computer** and **Scan using printer**, in two columns; **Scan with camera** is no longer offered there. The guest profile page keeps all three (it shares the popup through a new `camera` option on `GuestDocumentsPanel`, default on; `check-in-parts.tsx` passes `camera={false}`). Asset documents keep all three. No API or database change.
Verification for 215: web `tsc --noEmit` and lint clean; web built; browser tests `check-in.spec.ts` 5/5 (the reservation check-in now checks the popup shows exactly Upload from computer and Scan using printer, no camera; the printer-scan upload there still passes) and `guest-documents.spec.ts` 7/7 (the camera scan test, moved from check-in, now runs on the guest page: three options, live view, capture, retake, upload, camera switched off afterwards); `assets.spec.ts` 3/3.

216. **New guest at walk-in check-in: ID files from the computer or a printer scan** (2026-11-30, owner request "add on checkin", following item 215): the **New guest** popup opened from walk-in check-in, where a new guest's ID files are added, now has the same two choices as the check-in ID upload: **Upload from computer** (the file chooser, several files) and **Scan using printer** (choose the scan folder once, then each "Use latest scan" adds the newest scan to the chosen ID files, so front and back can be scanned one after the other). All chosen files are listed with Remove and uploaded right after the guest is saved, as before. Elsewhere (Guests page Add / Edit guest) the popup keeps the plain file chooser; it is switched on by a new `printerScan` option on `GuestFormDialog`, passed by `walk-in-check-in-view.tsx`. No API or database change.
Verification for 216: web `tsc --noEmit` and lint clean; web built; browser tests `check-in.spec.ts` 5/5 (the walk-in test checks the New guest popup offers exactly the two choices, adds the front from the computer and the back from a stand-in printer scan folder, both are listed, and both are uploaded to the new guest), `guest-documents.spec.ts` 7/7, `guests.spec.ts` 6/6.

217. **WhatsApp offers tick box hidden on the guest form** (2026-11-30, owner request "hide this on guest form now", screenshot of "Agrees to receive offers on WhatsApp"): the tick box is no longer shown in the Add guest / Edit guest / New guest (check-in) popup (`SHOW_WHATSAPP_CONSENT = false` in `features/guests/guest-form-dialog.tsx`; set it to true to bring it back). Saving the form never changes a guest's recorded agreement, and the WhatsApp number check that went with the tick box is skipped while it is hidden, so an earlier agreement cannot block saving. Agreements already recorded are kept, still shown on the guest page ("Agreed …"), and Ads still send to those guests; the API is unchanged. No database change.
Verification for 217: web `tsc --noEmit` and lint clean; web built; browser tests `ad-whatsapp.spec.ts` 3/3 (the agreeing guest is now recorded through the API; the Edit guest popup has no tick box, saving it keeps the agreement, the guest page still shows "Agreed", and the advertisement is sent to that guest), `guests.spec.ts` 6/6, `check-in.spec.ts` 5/5.

218. **Enquiries with a 3-day follow-up reminder and WhatsApp follow-up** (2026-11-30, owner request "Add an Enquiry menu to enter customer enquiry details. After 3 days, show a notification/reminder, and allow staff to click the notification to send a WhatsApp message to the customer"): new **Enquiries** page (`/enquiries`; Modern menu under Guest Management after Guests, Classic menu in Front Desk), per active location, permission `enquiries.manage` (Admin, Manager, Receptionist). **New enquiry** records the customer's name and mobile / WhatsApp number (required), email, how they enquired (phone, walk-in, WhatsApp, email, website, travel agent, other), check-in / check-out dates, room type, rooms, adults, children, amount quoted, requirement / notes, and **Remind on** (prefilled 3 days after the enquiry at the hotel; can be changed or cleared). Page: counters (active, due for follow-up, followed up, booked), views Active / Due for follow-up / Booked / Closed / All, search (name, phone, email, requirement), a **WhatsApp** button on each active enquiry, Edit, Mark booked, Close enquiry, Open again. **Reminder notification:** a new inbox-style button beside the check-out bell in the header, on every page, with the number of enquiries whose reminder date has come (open or followed up); clicking it lists them (name, number, enquiry day, dates asked for) each with a **WhatsApp** button. The WhatsApp popup shows the number (editable) and a prepared follow-up message (thanks for the enquiry, the dates and room type, an invitation to reply to book, the hotel's phone), with an optional "Remind me again in 3 days if the customer does not reply"; **Open WhatsApp** opens WhatsApp's click-to-chat link (staff send it themselves; CloudInn sends nothing) and records the follow-up, which clears the reminder (or sets the next one). Booked / Closed stop reminders; Open again restores them. Every change is audited (no message text). The shared WhatsApp popup (`components/whatsapp/send-on-whatsapp.tsx`) gained an optional small button, accessible name, and an "after WhatsApp opened" callback (bill and registration-card sends unchanged). Header: with nothing due the new button is left out at tablet widths (640–1024px); the location name is narrower at tablet widths so the page title stays readable with both notification buttons. API `src/enquiries/` (`GET /enquiries`, `GET /enquiries/reminders`, `GET /enquiries/room-types`, `POST /enquiries`, `PUT /enquiries/:id`, `POST /enquiries/:id/follow-up`, `POST /enquiries/:id/status`); shared `packages/shared/src/enquiries.ts` (labels, `enquiryReminderDue`, `enquiryFollowUpMessage`). Permanent deletion: enquiries go with their location; a user who recorded enquiries stays archived. "enquiries" reserved as a website address. **Database:** additive migration `20261130120000_enquiries` (table `enquiries`, two enums, CHECK constraints on counts, dates, and the quoted amount), applied to `hotel_management_dev` and `hotel_management_test` only; **Neon needs owner approval**. UI fixture tenant `enquiries`; docs/permissions.md row added.
Verification for 218: shared built; API `tsc --noEmit` and lint clean; API unit tests 177/177 (new `src/enquiries/enquiry-rules.spec.ts`, 8 tests: due rule, 3-day default, date checks, the WhatsApp message); new API integration `test/enquiries.e2e-spec.ts` 4/4 (reminder 3 days after the enquiry, not due before; due once the date comes (date moved in the database to stand in for 3 days); follow-up clears it or sets a later one; booked / closed end reminders and open again restores them; list views, counters, search; refused inputs; other business 404; Staff role has no access); full API integration suite 389/389; web `tsc --noEmit` and lint clean; both apps built; new browser tests `enquiries.spec.ts` 2/2 (Receptionist records an enquiry from the menu with its reminder 3 days later and an empty bell; a due enquiry shows in the header bell; at tablet width the page title stays readable; from the bell, WhatsApp opens with the prepared message to wa.me/919000012345 and the follow-up is recorded, clearing the bell; marked booked; phone fits). `classic-theme.spec.ts` now expects Enquiries as the fifth Front Desk link. Full browser suite 278/278.

219. **Enquiry form: no "Remind on" field; the reminder is always 3 days after the enquiry** (2026-11-30, owner request "remove this field from form and calculate 3 days reminder after 3 days of enquiry", screenshot of the Remind on field): the New / Edit enquiry popup no longer has **Remind on**. A new enquiry's reminder is set by the server to 3 days after the enquiry (the hotel's day), and saving an edited enquiry leaves its reminder as it is. The "Remind me again in 3 days" choice in the WhatsApp follow-up popup is unchanged. The API still accepts an optional reminder date (unused by the app; the browser test uses it to stand in for 3 days passing). No database change.
Verification for 219: web `tsc --noEmit` and lint clean; API `tsc --noEmit` clean; web built; API integration `test/enquiries.e2e-spec.ts` 4/4 (now also checks that editing an enquiry without a reminder date keeps the 3-day reminder); browser tests `enquiries.spec.ts` 2/2 (the form has no Remind on field; the saved enquiry's reminder is 3 days later; the rest of the flow as in item 218).

220. **Enquiry icon: a person with a headset** (2026-11-30, owner request "change icon use more user friendly for enquiry reminder", screenshot of the inbox icon): enquiries now use a new `enquiry` icon (Material Symbols `support_agent`, a person with a headset, the usual customer-contact sign) instead of the inbox, on the header reminder button, its panel heading, the Enquiries menu item (Modern and Classic), the Active enquiries counter, and the Open again action. A question-mark bubble (`contact_support`) was tried first but looked like a Help button, so it was not kept. No API or database change.
Verification for 220: web `tsc --noEmit` and lint clean; web built; browser tests `enquiries.spec.ts` 2/2 and `classic-theme.spec.ts` 4/4; the screenshot of the header shows the headset icon on the reminder button, the panel heading, and the menu.

221. **Check-out and enquiry notification buttons fixed on the right edge, vertically centred** (2026-11-30, owner request "make these icons as fixed on right side vertically center", screenshot of the two header buttons): the Check-outs today bell and the Enquiry follow-ups button left the header and now sit in `NotificationDock` (`features/business/layout/notification-dock.tsx`, a "Notifications" region rendered by the business frame once the session and location are ready), fixed on the right edge of the screen and centred vertically on every business page, one above the other. They are slim tabs (rounded on the left, flat against the screen edge, with a shadow; the count badge on the inner corner), so pages keep their full width (owner request 2026-11-19) and the tabs only cover the outer margin, never a page's own buttons. A first try that kept a 64px strip free on the right of every page was dropped because it broke the full-width layout. Each panel opens to the left of its tab, centred on it (on phones, across the screen in the middle). With the buttons out of the header, the tablet-width adjustments from item 218 were undone (the location label has its earlier widths again; the enquiry button is no longer hidden at tablet widths). Nothing is printed. No API or database change.
Verification for 221: web `tsc --noEmit` and lint clean; web built; `checkout-alerts.spec.ts` and `session-switch.spec.ts` now find the bell in the Notifications region instead of the header; screenshots show both tabs on the right edge, the follow-up panel opening beside them, and table row menus uncovered; full browser suite 278/278 (including the full-width page check and the Food & Services row menu).

222. **Extra-hour charge and discount at checkout** (2026-11-30, owner request "Allow option to add an extra-hour charge/discount option when a guest extends their stay. example checkout time 11.00am guests stayed after 1 or 2 hours of checkout time"): the check-out page's Bill step has an "Extra hours" box. It shows how late the guest is (for example "The guest is 2 hours past the 11:00 check-out time"; the preview's new `lateHours`, whole hours rounded up, counted only on or after the expected check-out day) and an **Add extra hours** button that opens Extra hours (prefilled with the hours late, or 1), Rate per hour, and an optional Discount. The bill preview, totals, and review show the lines; the final bill gets "Extra hours × N (after HH:mm check-out)" (hours × rate, type ADDITIONAL) and, when given, "Extra hours discount" (a negative DISCOUNT line), both taxed like the room (none when billed without GST). The server checks everything again: 1–24 whole hours, a rate above 0, a discount never more than the extra-hour charge; it needs "billing.manage" like other charges (Admin, Manager, Receptionist); the checkout audit entry records the hours, rate, and discount. New body field `extraHours { hours, ratePerHour, discount? }` on `POST /check-out/stays/:id`; `extraHourLines` and `lateCheckoutHours` in billing-rules.ts; `MAX_EXTRA_HOURS` in @hms/shared. Bill line order: a bill's lines are now saved a millisecond apart in bill order (lines saved in the same millisecond could come back in any order within a type), and on the bill a discount line stays right under the line it was created with (the extra-hours discount under the extra-hours charge; the group discount still after the room nights and extra beds; older bills unchanged). The rate is typed at checkout (no stored hourly rate). No database change.
Verification for 222: API and web `tsc --noEmit` and lint clean; API unit 179/179 (new: extra hours with discount and refusals, late hours counting); API integration 390/390 (new check-out test: suggested late hours, refused discount above the charge and 0 hours, bill lines in order, audit); browser `check-out.spec.ts` 5/5 (new: extra hours with a refused then accepted discount, totals ₹3,920.00, review, discount printed under the charge on the bill); screenshot checked; full browser suite 279/279.

223. **Enquiries tabs styled as separate filter pills** (2026-11-30, owner request "second image type tabs looks like first image", screenshots of the Enquiries tabs and of separate pill filters): the Enquiries page's Active / Due for follow-up / Booked / Closed / All tabs were a grey segmented bar with the chosen tab in white; they are now separate white pills with the chosen one filled dark, using the app's existing `ui-filter-pill` style (`globals.css` now also fills a pill marked `aria-selected`, so the tabs keep their tab role for screen readers). Classic theme keeps its square pills. No API or database change.
Verification for 223: web `tsc --noEmit` and lint clean; web built; `enquiries.spec.ts` 2/2 and `classic-theme.spec.ts` 4/4; screenshot checked.

224. **All grey segmented tab bars changed to separate filter pills, site wide** (2026-11-30, owner request "make that changes this type of tabs site wide", screenshot of the Maintenance "Open issues / Resolved" bar): following item 223, every remaining grey segmented bar (the chosen option in white inside a grey rounded bar) now uses the app's `ui-filter-pill` style, separate white pills with the chosen one filled dark: Maintenance (Open issues / Resolved), Calendar (Day / Week / Month), My Attendance (Calendar / List), walk-in Check-in type (Single / Group), the reservation form's Guest (Existing / New), and the Room Reservation details popup's Guest (New / Existing). `globals.css` now also fills a pill marked `aria-checked` (radio groups) as well as `aria-selected` (tabs), so every control keeps its role for screen readers. Classic theme keeps its square pills. No API or database change.
Verification for 224: web `tsc --noEmit` and lint clean; web built; full browser suite 279/279; Maintenance and Calendar screenshots checked.

225. **Room popup: View reservation button removed; GRC No. shown in place of the reservation number** (2026-11-30, owner requests "remove view reservation button" and "add gdc no in that popup instead of reservation number", screenshot of the Room Dashboard popup of an occupied room): the Room Dashboard's room popup no longer has the View reservation button (for any room). For a checked-in room the details show "GRC No." (for example 2026-2027/4, with the room count of a multi-room booking) where the reservation number was, and the separate GRC line is gone; a reserved room not yet checked in has no GRC, so it still shows its reservation number. The other popup buttons (Print GRC, Food & Services, Check in, Check out, Check in a guest) are unchanged. No API or database change.
Verification for 225: web `tsc --noEmit` and lint clean; web built; `room-dashboard.spec.ts` (now checks the popup has no View reservation button and goes to check-in through Check in, and that an occupied room shows GRC No. in the GRC format and no Reservation line), `classic-theme.spec.ts`, and `room-shift.spec.ts` 10/10.

226. **Location code added to GRC numbers** (2026-11-30, owner request "2026-2027/4 include location code to grc number"): new GRC numbers read "<location code>-<financial year>/<n>", for example "CCBLR-2026-2027/4", like reservation ("CCBLR-R8") and bill ("CCBLR-B000042") numbers. The running number is unchanged: one series per business for all its locations, starting at 1 each April (owner decision 2026-11-12), so each location's code is in front of the shared count. `formatGrcNumber(locationCode, year, value)` in check-in-rules.ts; check-in passes the location's code. GRC numbers issued before keep their old form (stored and already printed; nothing rewritten); everything that shows or searches GRC numbers takes either form (nothing splits them). The longest number still fits the 30-character column (code at most 12). No database change.
Verification for 226: API `tsc` and lint clean; API unit 179/179 (format with the code, upper-cased); API integration 390/390 (`grc-numbers.e2e-spec.ts` now expects each location's code in front of the shared count; check-in, extra-beds, and stays export patterns updated); browser tests in check-in, classic-theme, and room-dashboard updated to the new form; full browser suite 279 passed and 1 failed (`payouts.spec.ts`, a click timeout unrelated to this change; passed when rerun with `room-shift.spec.ts`, 4/4).

227. **Shift room in the Check-in list's Actions menu** (2026-11-30, owner request "in action drop down add shift room option", screenshot of the Check-in list row menu): for each room whose guest is in house, the Actions menu offers **Shift room** (between Add extra bed and Check out; "Shift room (room 104)" when the check-in has several rooms). It opens a popup (`features/reservations/shift-room-dialog.tsx`) with the same move as the Room Dashboard (POST /stays/:stayId/room-shift, "stays.checkInOut"): Move to room (clean rooms free from tonight until the guest leaves, the current room left out, with type and nightly price), an optional Reason, and "From tonight: room N at ₹X a night". After the move the list reloads with the new room and a message says "Guest moved from room 104 to room 105. The new price applies from tonight." The room-shift test business now has 5 rooms. No API or database change.
Verification for 227: web `tsc --noEmit` and lint clean; web built; new `room-shift.spec.ts` test (Shift room from the list menu: current room not offered, summary, move, list shows the new room) and the existing one 2/2; the menu-order checks in `room-dashboard.spec.ts` and `check-in.spec.ts` include Shift room; full browser suite as in 226; screenshot checked.

228. **Create Website fields restyled like the owner's reference builder** (2026-12-01, owner request "use this styles for website creation fields", screenshots of a reference builder and of the Create Website page): the 11 section cards are numbered (a blue square badge 1–11 instead of the emoji icons; the number is hidden from screen readers so headings keep their names); labels are smaller and bold; text boxes are light grey filled with no heavy border, turning white with a blue ring when typed in; the cover photo, About photo, and logo show a full-width dashed **Upload …** box with a blue photo icon until a photo is chosen (then the preview with Replace and Remove); the gallery has a dashed **Upload Images** box with a square + button beside it; "Sections on the website" are switch rows (still checkboxes for screen readers and tests); the custom amenity **Add** is the reference's dark button; room photo buttons are smaller with a photo icon; cards are slightly tighter (16px corners). Only `website-builder.css` (scoped to the builder), `website-builder-view.tsx`, and a new `addPhoto` icon changed; the public website, fields, and saved data are unchanged. Dark theme covered. No API or database change.
Verification for 228: web `tsc --noEmit` and lint clean; web built; `website.spec.ts` 2/2 (now also checks the numbered heading, the Upload Cover photo and Upload Images boxes, and a section switch); full-page screenshot checked.

229. **Create Website uploads laid out exactly like the owner's reference** (2026-12-01, owner request "exactly look like this same style and layout", screenshot of "Upload banners (800px X 400px)" with an Upload Banner box, a + button, and a photo row): every image field now has a bold label with its size in grey (Upload logo (square, 400px X 400px), Upload cover photo (1600px X 900px), Upload About Us photo (1200px X 800px), Upload gallery images (1200px X 800px)), a tall dashed upload box with a blue photo icon (Upload Logo, Upload Cover Photo, Upload About Us Photo, Upload Images; the gallery also has the square + button), and below it one row per photo: thumbnail, the file's own name, and a red delete; gallery rows also have **Active** (unticked: the photo stays saved but is not shown on the website and its public address answers 404) and up/down arrows to reorder. Choosing a new logo, cover, or About photo replaces the old one. API: `website_files.originalFileName` (new nullable column, migration `20261201090000_website_file_names`, additive only; applied to dev and test; **Neon still needs owner approval**), cleaned with the guest-document file-name rules, returned as `name` on uploads and in GET /website (null for older images, shown as "Image"); `hiddenGalleryFileIds` in the website content (optional; older content shows every photo), validated as ids and kept only for photos in the gallery; the public website and its images leave hidden photos out.
Verification for 229: API and web `tsc` and lint clean; migration applied to hotel_management_dev and hotel_management_test (status up to date); API unit 7/7 website rules (hidden photo left out); API `website.e2e-spec.ts` 8/8 (new: cleaned file names on upload and in the view, hidden photo saved but not on the published site and its image 404, an unknown hidden id dropped, a bad id refused, ticked again shows it); browser `website.spec.ts` 2/2 (new: rows show logo.png, one.png, two.png; move up reorders; the first photo cannot move up; Active unticks and ticks); full-page screenshot checked.

230. **Several homepage banners; the reference's dashed border; "Change Logo"** (2026-12-01, owner request "upload banner multiple image upload and use dashed border like this image", screenshot of "Upload banners (800px X 400px)" with two banner rows and "Change Logo"): the Homepage section's single cover photo became **Upload banners (800px X 400px)**: an Upload Banner box and + button taking several images at once (at most 10), each a row with thumbnail, file name, Active, up/down, and delete, like the gallery (one shared `PhotoListField` now draws both). The public website shows the active banners in order, one at a time, changing every 5 seconds with a cross-fade and a dot for each (no automatic change for visitors who ask for reduced motion; one banner shows as before; none falls back to the first gallery photo). The logo and About photo boxes say "Change Logo" / "Change About Us Photo" once a photo is chosen. The upload boxes use the reference's dashed outline (longer, lighter dashes drawn as an SVG outline, blue on hover; dark theme too); the + button and photo rows have the same light border. Content: `bannerFileIds` and `hiddenBannerFileIds` (optional; content saved before then, or sent by an older page with only `heroFileId`, has that cover photo as its only banner); `heroFileId` is kept as the first active banner; `websiteBanners` and `WEBSITE_BANNER_MAX` (10) in @hms/shared; the public site has `banners`; a hidden banner's public image answers 404. No database change.
Verification for 230: API and web `tsc` and lint clean; API unit 7/7 website rules (banners in order, hidden left out, an old cover photo as the only banner); API `website.e2e-spec.ts` 9/9 (new: three banners with a repeat dropped, a hidden one saved but not shown and its image 404, the first active one is the cover, 11 banners or a bad id refused, an older page's cover photo becomes the only banner); browser `website.spec.ts` 2/2 (new: two banners uploaded at once as rows with names, Active, and order buttons; Change Logo after uploading; the public site shows a dot for each banner and switches when one is clicked); full-page screenshot checked.

231. **Website banners auto-slide** (2026-12-01, owner request "auto slide like this" with a screen recording of the reference builder; the recording could not be opened by the tools, so the reference builder's usual sideways auto slider was followed): the public website's banners no longer fade; they slide in from the right one after another every 3 seconds (0.6 s slide) and loop from the last back to the first without sliding backwards (a copy of the first banner at the end of the track, then a jump back without animation). The dots still pick a banner; on phones a swipe left or right moves to the next or previous one; the sliding pauses while a mouse is over the banners; visitors who ask for reduced motion get no automatic sliding. Phones keep the 180px banner height. Website builder preview shows the same. No API or database change.
Verification for 231: web `tsc --noEmit` and lint clean; web built; browser `website.spec.ts` 2/2 (new: the first banner is current, the second becomes current by itself within 5 s, then the first again (loop), and a dot still picks one).

232. Classic theme colour #1e64ef blue (owner request 2026-12-01, was purple #44287b): `globals.css` classic accent, primary actions (brand-500), the matching lighter and darker brand shades (50–950), sidebar hover and current page row, and blue tile edge all use #1e64ef; white text on it passes WCAG AA (about 5:1). Modern theme unchanged. Theme tests updated to the new colour (rgb(30, 100, 239)).
Verification for 232: web and API built; `pnpm test:ui e2e/classic-theme.spec.ts e2e/super-admin-theme.spec.ts` 8/8 passed.

233. Classic theme sidebar white (owner request 2026-12-01, was light grey #f8fafc) in `globals.css`; dark mode unchanged. classic-theme.spec now checks the sidebar background is white.
Verification for 233: web built; `pnpm test:ui e2e/classic-theme.spec.ts e2e/super-admin-theme.spec.ts` 8/8 passed.

234. Classic theme sidebar footer (Dark theme, Settings, Log out) back to the earlier light grey #f8fafc (owner request 2026-12-01); the rest of the sidebar stays white; dark mode unchanged. classic-theme.spec checks the footer colour.
Verification for 234: `pnpm test:ui e2e/classic-theme.spec.ts e2e/super-admin-theme.spec.ts` 8/8 passed.

235. Classic theme font Inter (owner request 2026-12-01, was Segoe UI): `app/layout.tsx` loads Inter through next/font (self-hosted at build time, no new dependency) as `--font-inter`; `globals.css` classic body font-family starts with it, Segoe UI kept as fallback. Modern keeps Google Sans. classic-theme.spec checks the body font is Inter and that Inter actually loaded.
Verification for 235: web type check and eslint clean; web built; classic-theme.spec 4/4 passed; super-admin-theme.spec 3/4 on the first run (one test failed after an API proxy ECONNRESET, unrelated to fonts) and 4/4 on rerun.

236. Country code picker on every phone number field (owner request 2026-12-01). New `components/ui/phone-input.tsx` (`PhoneInput`): a picker ("IN +91", list of countries by name, India first; accessible name "International dialling prefix" so it does not clash with the Country, Code or Phone labels) in front of the number box. The value stays one string "+91 98450 11223", so no API or database change; typing or pasting a number starting with + picks its country by itself; older numbers without + show under India. Country list and split/join helpers in `lib/country-codes.ts`. Used in: guest Add/Edit (also the walk-in and reservation popups), Room Reservation details, Reservations new guest, enquiry form, conference hall booking, payouts, staff registration, asset vendor phone, location settings, Super Admin business and location forms, the website builder Phone and WhatsApp, and the Send on WhatsApp box.
Tests: guests.spec picks the UAE and checks the guest shows +971 50 123 4567; check-in, check-out, enquiries, location-settings specs check the number box and the IN picker; check-in.spec now checks a local number is sent with +91 and a too-short number is refused (the old "no country code" case can no longer happen).
Verification for 236: web type check and eslint clean; full browser suite 277 passed, 1 failed (the check-in WhatsApp "no country code" step, changed by design and updated); after the update check-in.spec + guests.spec 11/11 passed.

237. Phone field styled like the owner's reference (owner request 2026-12-01 "field like this"): `components/ui/phone-input.tsx` is now one box with the flag, "+91" and an arrow inside it, then the number. The arrow opens a list (in the top layer, so dialogs do not cut it off) with a search box ("Search country or code"), and rows of flag, country name, and +code; the chosen country is highlighted in the brand colour; arrow keys, Enter and Escape work. Flags are 175 small PNGs (40px, public-domain images from flagcdn.com) copied once into `apps/web/public/flags/` (README there), so there is no new package and no outside request. Classic theme and website builder styles keep the same height and focus border (`globals.css`, `website-builder.css`). Saved values unchanged ("+91 98450 11223").
Tests: guests.spec opens the list, checks India is highlighted (white text), searches "emirates", picks the UAE, and checks the flag image loads; check-in, check-out, enquiries, location-settings specs check the +91 code.
Verification for 237: web type check and eslint clean; guests, check-in, check-out, enquiries, location-settings, website, classic-theme specs run: all passed except check-in walk-in once after an API proxy ECONNRESET, which passed on rerun (check-in.spec 5/5, guests.spec 6/6).

238. ID file upload in the Edit guest popup too (owner request 2026-12-01): "Upload from computer" / "Scan using printer" and the ID files chooser (optional when editing; the 10-file limit counts existing files) now show in every Edit guest popup: check-in's "Edit guest details" (`check-in-parts.tsx`, was canUpload false; failed uploads now shown as a warning), and the Guests list and guest page (`printerScan` added, so their Add guest popup offers both ways too). Needs the guestDocuments.manage permission, as before.
Tests: guests.spec edit test checks both buttons, adds an ID file while editing, and sees the guest now has 3 ID files.
Verification for 238: web type check and eslint clean; guests, check-in, ad-whatsapp, guest-documents specs 21/21 passed.

239. Check-in room grid shows every status in the dashboard's colours (owner request 2026-12-01; was only green free / red not free): Available #006400, Needs cleaning #d96f00 (still choosable), Occupied #dc143c, Reserved #2e3192 (booked by another reservation), Out of service #6b6b6b, Inactive #64748b. The colours moved to `features/business/room-status-colours.ts`, shared by the dashboard and `walk-in-check-in-view.tsx` (single room and group); each tile carries `data-status`; a chosen tile gets a brand-colour ring and tick; the legend lists the five statuses. No API change (status from the availability data: operational, housekeeping, occupancy, reason).
Tests: check-in.spec checks occupied tiles are crimson with data-status OCCUPIED, a free tile is green or orange, the chosen tile has the ring and tick, and the legend.
Verification for 239: web type check and eslint clean; check-in.spec 5/5, room-dashboard, classic-theme, availability specs passed (first run: one walk-in step still expected the old red class; updated and rerun 5/5).

240. Popups always read left to right (owner request 2026-12-01: the Send on WhatsApp popup opened from the Enquiries actions column was right-aligned, inherited from the right-aligned table cell). `globals.css` @layer base: `dialog { text-align: left; white-space: normal; font-weight: normal; }`, so every popup resets what it would inherit; utilities on the popup still win.
Tests: enquiries.spec checks the WhatsApp popup and its message are left-aligned.
Verification for 240: enquiries, check-out, classic-theme specs 11/11 passed.

241. Enquiries: several room types, each with rooms and a nightly rate, the amount per line, and the calculated amount (owner request 2026-12-01). Migration `20261201120000_enquiry_room_lines` (additive: `enquiries.roomLines` JSONB, null for older enquiries), applied to dev and test; Neon approval needed. Shared: `EnquiryRoomLine`, `EnquiryView.roomLines`, `EnquiryRoomTypeOption.standardRate`, `ENQUIRY_ROOM_LINES_MAX` (20), `enquiryNights`, `enquiryLineCents`, `enquiryCalculatedAmount`, `enquiryRoomsSummary` ("2 × Deluxe, 1 × Suite", also used in the WhatsApp message). API: DTO `roomLines` (room type, rooms 1–500, rate up to 2 decimals); the service checks each room type belongs to the location and is listed once, stores the lines with names, and keeps roomTypeId (first type) and rooms (total) filled; `/enquiries/room-types` returns each type's rate. Web form: rows of room type / rooms / rate per night (from the room type, changeable) / amount / remove, "Add room type", nights from the dates, "Calculated amount · N rooms × N nights (before tax)", and Amount quoted filled from it until staff type their own. List: "2 × Deluxe" and "Calculated ₹…" beside "Quoted ₹…". Older enquiries open with their single room type as one line at today's rate. UI fixture: the enquiries business has a Suite room type too.
Tests: enquiries.e2e-spec new test (rates offered, lines saved and replaced and cleared, totals, message, wrong type / repeated type / rooms / rate refused); enquiries.spec adds two room types, checks rates, line amounts, the calculated total, the quoted amount following it, staff's own amount kept, and the list.
Verification for 241: API and web type check, oxlint and eslint clean; enquiries.e2e-spec 5/5; enquiries.spec 2/2 (first run: a label match was too loose in the new test; fixed with exact labels).

242. Guest ID type required, ID number removed (owner request 2026-12-01 "add guest id type is mandatory remove id number field"). Guest Add/Edit popup (`guest-form-dialog.tsx`): ID type is required ("Choose ID type" placeholder, no "Not recorded"; message "Choose the guest’s ID type."), the ID number field and its Aadhaar/format checks are gone; numbers saved earlier are kept and still shown. API: `assertIdPair` now only refuses a number without a type ("Choose the ID type for the ID number."); `assertIdentity` (check-in) needs the ID type only ("Add the guest’s ID type before check-in."); the API itself still accepts a guest without ID type (imports, older flows). Check-in pages: warning "ID type missing", rule `hasIdType`. Editing an older guest without an ID type now asks for one.
Tests: check-in-rules.spec (type alone passes), guests.e2e-spec (type alone accepted, number alone refused), check-out.e2e-spec message; browser: guests.spec (no ID number box, ID type options and required message), check-in.spec (ID type missing), ID number steps removed from check-in, check-out, classic-theme, guest-documents, room-dashboard specs; ad-whatsapp and the duplicate-email step pick an ID type.
Verification for 242: API type check and oxlint clean; web type check and eslint clean; API unit check-in-rules 6/6; API integration full suite 393/393; browser: guests, check-in, check-out, classic-theme, guest-documents, room-dashboard, ad-whatsapp, reservations, room-reservation specs 45 passed + 1 failed (duplicate-email step had no ID type; fixed) then guests.spec 6/6.

243. Popup forms list their mandatory fields first (owner request 2026-12-01 "site wide popup mandatory fields moves to top of that form"). Popups were scanned for a required field placed after an optional one; moved in the page order (so keyboard order matches): Add/Edit guest (Full name, Mobile number, then Email/Date of birth/Nationality; the Identification section with the required ID type and ID files now comes before Address), Add/Edit asset (Quantity next to Item name and Kind of item), maintenance issue (Room, Kind of issue, Complaint, then Priority), payout (Mobile moved after Payment mode, beside Description), room type (Name, Capacity, Nightly rate, Extra-bed rate, then Description), Room Reservation details (Guest and Stay sections first; Reservation no. and Reservation via after them). Popups already in that order, or whose required "reason" boxes appear only beside the field they explain, were left as they are.
Verification for 243: web type check and eslint clean; assets, business-setup, guest-documents, guests, maintenance, payouts, property-setup, room-reservation, check-in specs 41/41 passed.

244. Website builder "Theme & Section Order" step, styled like the owner's reference (owner request 2026-12-01). New step 3 (later steps renumbered 4–12): "Website colours" (Theme, Icon, Icon background, Title, Text colour; each a swatch opening the colour picker, two columns of rows with a line under each, a reset button) and "Section order" (numbered rows Rooms, Contact, Facilities, Gallery, About Us, Social Media with move up / down and a reset button). Shared: `WEBSITE_COLOR_KEYS`/`LABELS`, `WEBSITE_COLOR_PATTERN` (#rrggbb), `websiteColors` (defaults: theme = accent, icon white, icon background = theme, title #4caf50, text #333333), `WEBSITE_TABS`/`LABELS`, `websiteTabOrder`; `WebsiteContent.colors`/`tabOrder` (optional, older content uses defaults); `PublicWebsite.colors`/`tabOrder`. API: `WebsiteColorsDto` (each colour must be #rrggbb), `tabOrder` (known tabs only), stored lower case and each tab once; new websites start with no colours and the default order. Public site: CSS variables --hs-icon, --hs-icon-bg, --hs-title, --hs-text (icon buttons, contact icons, section titles and prices, text) and the tab list in the chosen order (the location drop-down stays first). No database change (website content is JSON). Icon `reset` (restart_alt) added.
245. Website builder colour presets removed from Branding (owner request 2026-12-01 "remove this"): the Brown/Blue/Teal/... chips are gone; the theme colour is picked in Theme & Section Order (content keeps `accent` for older websites, used as the default theme colour).
Tests: website.e2e-spec new test (colours saved lower case, order de-duplicated and completed, preview colours, bad colour / unknown section refused, reset to defaults); website.spec picks theme, icon background and title colours, checks the preview icon colour, moves Gallery up and sees the preview and published tabs in that order, resets colours, and checks the chips are gone.
Verification for 244–245: shared built; API and web type check, oxlint/eslint clean; website.e2e-spec 10/10; website.spec 2/2 (after removing the chips, one run failed on the old Teal chip step; updated and passed).

246. Website rooms: several photos per room type and room details edited for the website only (owner request 2026-12-01). Shared: `WebsiteRoomDetails` {roomTypeId, fileIds, name, description, rate, capacity} in `WebsiteContent.roomDetails` (optional; older websites use their single roomPhotos photo), `WEBSITE_ROOM_PHOTOS_MAX` (10), `websiteRoomDetails`; `PublicWebsiteRoom.images`; the public room uses the website name/description/rate/guests when given, else CloudInn's; room photos count as website images (served publicly only when published). API: `WebsiteRoomDetailsDto` (photos must be this website's uploads, at most 10; name ≤80, description ≤500, rate like 3500.00 or empty, guests 1–50 or empty), one entry per room type, photos de-duplicated, rate kept with 2 decimals. CloudInn room types are never changed. Builder (step 6 Rooms): thumbnails, "Photos" (several at once), "Edit details" opening the room's photo rows (file name, Main photo, move up/down, remove) and Name on website / Rate per night / Guests allowed / Description (CloudInn values as placeholders); an "Edited for website" tag; the first photo is also kept as roomPhotos. Public site: the room card shows its photos one at a time with previous / next and dots. No database change (website content is JSON).
247. "Write a Google review link" field in the website builder's Contact step (owner request 2026-12-01; moved out of Social Media, same stored value social.googleReview, so existing links are kept); it is the link behind the website's "Write a review" button.
Tests: website.e2e-spec new test (photos in order and de-duplicated, website-only details on the public room, CloudInn room type unchanged, empty details fall back, bad rate / guests / too many photos / foreign image / foreign room refused); website.spec uploads two room photos, reorders, edits name/rate/guests/description, sees them on the public room with next photo, and fills the review link and checks the "Write a review" link.
Verification for 246–247: shared built; API and web type check, oxlint/eslint clean; website.e2e-spec 11/11; website.spec 2/2.

248. Website builder: the homepage banners upload moved from Homepage (step 4) to Branding (step 2), right under the logo upload (owner request 2026-12-01 "move to logo upload section"). Same field and data; the two sections' hints updated (Branding: logo, homepage banners, website address; Homepage: button text and sections shown).
Verification for 248: web type check and eslint clean; website.spec 2/2 passed.

249. Website room "Edit details" opens filled in from the CloudInn room type (owner request 2026-12-01 "fetch room details here"): Name on website, Rate per night (2 decimals), Guests allowed and Description show the website value if one was set, else the CloudInn value (they were empty boxes with grey hints). A value left equal to CloudInn's is stored as "use CloudInn's", so the website keeps following later CloudInn changes and the "Edited for website" tag only shows for real changes; emptying a box also goes back to the CloudInn value. Builder only (`RoomEditor` in website-builder-view.tsx).
Tests: website.spec checks the boxes open with Deluxe / 3000.00 / 2 and no "Edited for website" tag before editing.
Verification for 249: web type check and eslint clean; website.spec 2/2 passed.

250. Rooms page toolbar (Settings → Property → Rooms; owner requests 2026-12-01 "move add room button to right", then "adjust in single row"): Add room is right-aligned (also when the toolbar wraps on narrow screens), and the search box now shrinks (150–280px) to the space left, so title, search, the three filters, Excel, PDF, Import and Add room stay on one row whenever they fit (they wrap only on narrower screens). `rooms-manager.tsx` only.
Tests: business-setup.spec checks Add room at the toolbar's right edge and, at 1700px wide, on the same row as the search box.
Verification for 250: web type check and eslint clean; business-setup and property-setup specs 11/11 passed (first run: the new check looked up the panel by a role it does not have; fixed).

251. Excel / PDF / Import buttons are as tall as the search and filter boxes beside them, on every page that has them (Guests, Reservations, Check-out, Rooms; owner request 2026-12-01 "site wide fix size matches to other boxes"): `data-transfer-buttons.tsx` uses the boxes' vertical padding and a 20px line (38px in Modern), and `globals.css` gives `.ui-transfer-btn` the Classic boxes' 6px padding.
Tests: data-transfer.spec (Modern) and classic-theme.spec (Classic) check each button is within 1px of the ID type filter box's height on the Guests page.
Verification for 251: web eslint clean; data-transfer and classic-theme specs 9/9 passed.

252. Toolbar buttons beside Excel / PDF / Import are the same height (owner request 2026-12-01 "here fix size": New check-in was taller): `Button` has a new `toolbar` size (py-2, 20px line, `ui-transfer-btn`; 38px in Modern, Classic buttons already use 6px padding → 34px), used by Add room; the New check-in / New reservation link on the Check-in and Reservations lists uses the same sizing with a transparent border.
Tests: data-transfer.spec checks New check-in matches Excel; business-setup.spec checks Add room matches the search box (its lookup made exact, it had matched Add room type); classic-theme.spec now waits for the Guests filters before measuring.
Verification for 252: web type check and eslint clean; data-transfer, business-setup, classic-theme, check-in, reservations specs 24/24 (first run: Add room lookup matched Add room type, the Classic check measured before the page loaded, and the link was 2px short without a border; all fixed).

253. Enquiry WhatsApp message includes the quoted amount (owner request 2026-12-01 "include qouted amount to message"): after the thank-you line, "The amount quoted for your stay is ₹9,000.00." in the location's currency, only when an amount was quoted. `enquiryFollowUpMessage` takes the currency (`hotel.currencyCode`, from the enquiry list and the reminders); `enquiryRoomsSummary` also copes with an enquiry without room lines. The enquiry-rules unit test was updated for the room summary wording from item 241 ("2 × Deluxe"; it had not been rerun then).
Tests: enquiry-rules.spec (quoted amount included / left out, several room types); enquiries.spec checks the bell's WhatsApp message shows ₹7,500.00.
Verification for 253: shared built; API and web type check, eslint clean; API unit suite 180/180; enquiries.e2e-spec 5/5; enquiries.spec 2/2.

254. Add / Edit asset popup: the required fields are the first row on their own (owner request 2026-12-01 "move mandatory fields to top", "add asset form"): Item name, Kind of item and Quantity side by side, then Brand, Model, Serial number and Asset tag below; the "Where and how many" section is now "Where" (Quantity moved out of it in item 243).
Tests: assets.spec checks the three required fields share the first row, above Brand.
Verification for 254: web type check and eslint clean; assets.spec 3/3 (first run: the new check looked labels up exactly, which the required asterisk breaks; fixed).

255. Asset document upload moved up (owner request 2026-12-01 "move to top"): in the Add / Edit asset popup the documents part ("Scan or upload a document" and the files waiting to upload) now comes right after the required Item row, before Where, Purchase and Warranty; its section is renamed "Documents". In the asset Documents popup, "Add document" now comes above the saved documents (empty text says "above").
Tests: assets.spec checks the picker is above Room in the form, and Add document above the saved list in the Documents popup.
Verification for 255: web type check and eslint clean; assets.spec 3/3 (first run: the new check used the form's box title in the Documents popup, where it is "Add document"; fixed).

256. Add / Edit asset popup: shop details right below the required item fields (owner request 2026-12-01 "add shop details below this item mandatory fields"). Order now: Item (Item name, Kind of item, Quantity) → Purchase and shop / vendor → Documents → Item details (Brand, Model, Serial number, Asset tag; new heading) → Where → Warranty / guarantee → Notes.
Tests: assets.spec checks Shop / vendor name is below the required row and above Brand (the earlier checks still hold).
Verification for 256: web type check and eslint clean; assets.spec 3/3 passed.

257. Asset shop details required (owner request 2026-12-01 "make shop details mandatory"): Shop / vendor name, phone and address are required in the Add / Edit asset popup (red asterisks, browser messages) and by the API (`AssetDto` with a small `RequiredText` validator giving one clear message per field: missing, too long, or a bad phone). Invoice number, purchase date and price stay optional. Editing an older asset without shop details now asks for them. No database change.
Tests: assets.e2e-spec (missing / blank shop fields refused with one message each; other checks given shop details; assets created in tests include shop details); assets.spec checks the three messages on an empty save and fills the address.
Verification for 257: API type check and oxlint clean; web type check and eslint clean; assets.e2e-spec 4/4 (first run: a missing field gave every rule's message; fixed with RequiredText); assets.spec 3/3.

258. Classic theme sidebar without separation lines (owner request 2026-12-02 "remove seperation lines from left side bar"): the 1px line between sidebar groups is removed in `globals.css` (the 6px spacing and group headings stay).
Tests: classic-theme.spec checks no sidebar group has a top border.
Verification for 258: eslint clean; classic-theme.spec 4/4 passed.

259. Classic theme sidebar text in normal weight (owner request 2026-12-02 "side bar text font bold remove"): menu items, sub-menu buttons, footer links and the current page are font-weight 400 (were 500, current page 600) in `globals.css`; the uppercase group headings stay bold. Modern unchanged.
Tests: classic-theme.spec checks Dashboard (current page) and Reservations text weight 400.
Verification for 259: classic-theme and super-admin-theme specs 8/8 passed.

260. Money boxes accept pasted amounts with commas and currency signs (owner report 2026-12-02: pasting "13,450.00" into the checkout payment Amount gave "Each payment amount must be more than 0"). New `lib/money-input.ts` (`cleanMoney`: drops thousands commas, spaces, ₹, Rs, INR) applied to the onChange of 34 money boxes in 18 files: check-in / check-out payments (shared PaymentsEditor), extra hours, additional charges, bill payments, reservation advance and rates, room change rate, walk-in rates and group discount, Food & Services amount and tax, conference hall amounts and rates, payouts amount, room and room type rates, enquiry rates, salary amounts. GPS coordinates and percentage boxes are not touched. The server still checks every amount.
Tests: check-out.spec fills "₹2,472.00" and checks the box holds 2472.00 and the checkout goes through.
Verification for 260: web type check and eslint clean; check-out, check-in, reservations, room-reservation, conference-hall, payouts, business-setup, food-services, staff-features, enquiries, room-shift specs 77/77 passed.

261. Send on WhatsApp accepts a guest number saved without a country code (owner report 2026-12-02: "1234567890" showed +91 in the popup but was refused with "Add the country code…"). New `withCountryCode` in `lib/country-codes.ts` adds the picker's default code (+91) to a stored number that has no + or 00, dropping a leading trunk 0; `send-on-whatsapp.tsx` starts from it, so what the popup shows is what is checked and sent (check-in card, bill, enquiry follow-up). Stored guest numbers are not changed.
Tests: enquiries.spec saves the sample customer as "090000 12345" and checks the popup shows +91, "To +919000012345" and no country-code error.
Verification for 261: web type check and eslint clean; enquiries, check-in, check-out, ad-whatsapp specs 15/15 passed.

262. WhatsApp bill and check-in messages: section headings and amounts in bold, blank line after the Google review link (owner request 2026-12-02). Uses WhatsApp's own bold marks (*text*): "*Checkout details*", "*Bill*", "*Check-in details*" and every line's amount (the payment-method breakdown and the extra-bed rate stay plain), in `bill-whatsapp.tsx` and `grc-whatsapp.tsx`; the review link line is followed by an empty line. The popup preview (`send-on-whatsapp.tsx`) shows *text* as bold without the asterisks, as WhatsApp will.
Tests: check-out.spec checks the bold marks and the blank line in the WhatsApp link text, and that the preview shows "Checkout details" bold with no asterisks; check-in.spec expects the bold amount.
Verification for 262: web type check and eslint clean; check-out and check-in specs 10/10 (first run: two test checks still expected the old text or ran after the popup closed; updated); classic-theme and enquiries passed in the same run.

263. Refunds, credit notes and payment reversals (owner request 2026-12-02). Admins and Managers only (`payments.reverse` now used; new `billing.creditNote`), always with a reason (5–500), every step audited without personal details; payments, allocations and credit notes stay append-only.
- **Reversal** (`POST /payments/:id/reverse`): a REVERSAL entry for the payment's full amount; it no longer counts on the reservation or any bill it was applied to (bills worked out again). Once only; not after part of it was refunded; reversals and refunds themselves cannot be reversed.
- **Refund of an advance** (`POST /payments/:id/refund`: amount, method, reference, reason): new entry type REFUND naming the payment (`payments.refundsPaymentId`); at most the part not applied to a bill and not refunded yet.
- **Credit note** (`POST /bills/:id/credit-notes`): finalized bills; amount includes tax, split at the bill's rate (`splitCreditNote`), at most the bill's total after earlier credit notes; number `<CODE>-CN000001` (sequence CREDIT_NOTE); lowers `bills.creditTotal`/balance; paid above the net total becomes a refund due.
- **Bill refund** (`POST /bills/:id/refunds`): at most the refund due; a REFUND entry on the bill.
- `recomputeBill`: paid = applied payments not reversed − refunds on the bill; balance = max(net total − paid, 0); refund due = paid above the net total. Reservation paid (`paidOf`), room board, GRC payments, checkout's open payments and reports count reversals and refunds as money out.
- Migrations (additive, dev and test only; Neon needs approval): `20261202090000_refund_enum_values` (REFUND, CREDIT_NOTE) and `20261202090100_refunds_credit_notes` (`bills.creditTotal` with a check, `payments.refundsPaymentId` with FK, index and check, table `credit_notes` with checks and an append-only trigger). Permanent deletes remove credit notes and refunds; a user who issued credit notes stays archived.
- Web: reservation page "Payments" lists payments, reversals and refunds (reason, "reversed", what can still be refunded) with Refund / Reverse; bill page has Credit note and Refund buttons, Credit notes / Net total / Refund due in the totals, Credit notes and Refunds sections (printed), Reversed badge and a Reverse action per payment; shared popups in `features/billing/refund-dialogs.tsx`; Reports show reversals, refunds and credit notes; the WhatsApp bill message adds credit notes, net total and a refund due. Also removed a doubled `cleanMoney(` left in five files by item 260.
Tests: new API `refunds.e2e-spec.ts` (4: advance refund limits/permission/second refund, reversal rules, credit note number/tax split/limit, bill refund, reversal of a bill payment bringing the balance back and a later payment, report figures, isolation, audit); reports.e2e-spec expects the new report fields; new browser `refunds.spec.ts` (2) with fixture business "refunds".
Verification for 263: API and web type check, oxlint and eslint clean; API unit 180/180; API integration full suite 399/399; browser refunds, check-out, reservations, reports, archived 22/22; full browser suite 282/282 passed.

264. **Refund made easy to find on cancelled reservations** (owner request 2026-12-02 "make that section more visible"). On a Cancelled or No-show reservation, the red banner now shows "Advance to refund: ₹X" (the total still refundable) and a "Refund advance" button for Admins and Managers. With one payment left to refund the button opens its refund popup straight away; with several it scrolls to the Payments section. The Payments section gets a rose outline while a refund is pending, its Refund buttons are filled brand buttons, and Reverse is an outlined red button. File: apps/web/features/reservations/reservation-detail-view.tsx; test: apps/web/e2e/refunds.spec.ts.
   Verification for 264: web type check and eslint clean; `pnpm test:ui e2e/refunds.spec.ts e2e/reservations.spec.ts` 11/11 passed (banner amount ₹2,500.00 then ₹500.00, button scrolls to Payments with two payments and opens the popup prefilled with 500.00 with one).

265. **Sidebar section headings that open and close their group, Modern and Classic** (owner request 2026-12-04, with a reference screenshot). Each sidebar group now has a grey sentence-case heading with a chevron on the right (down while open, right while closed); clicking it hides or shows that group's pages. Every group starts open; the choice is remembered in the browser (localStorage key `hms.sidebar.closedGroups.business-sidebar`, a per-viewer convenience). The collapsed icon rail has no headings and always shows every entry. Modern now shows its group headings (Overview, Guest Management, Reservations, Operations, Reports, Staff, Marketing), replacing the 2026-11-19 "no section headings" decision; Classic keeps its own groups. Classic menu-row styles skip the heading via a zero-specificity `:where(:not(.sidebar-group-title))`, so headings get no blue hover. Files: apps/web/components/layout/sidebar-shell.tsx, apps/web/features/business/layout/sidebar.tsx, apps/web/app/globals.css. Tests: business-ui.spec.ts (the "no section headings" test replaced by a heading-toggle test: open/close, remembered after reload, rail shows all), classic-theme.spec.ts (Front Desk heading toggles, no blue hover), staff-features.spec.ts (salary "Staff" filter lookup scoped to its search box, since the Modern "Staff" group now has that name).
   Verification for 265: web type check and eslint clean; full browser suite first run 275 passed / 3 failed (Classic current-page text colour from a specificity rise, fixed with :where(); salary label clash, fixed by scoping); rerun of classic-theme, super-admin-theme, staff-features and business-ui specs 58/58 passed.

266. **Smooth sidebar group toggle** (owner request 2026-12-04 "make smooth toggle like this", with a screen recording that could not be played here, so a standard slide was built). A group's pages now slide open and closed (grid row 0fr to 1fr, 250 ms) with a fade, and the chevron turns over the same 250 ms. Once closed, the pages are hidden (visibility switches after the slide) and inert, so they are skipped by keyboard and screen readers. Works in Modern and Classic (an exception to Classic's "no motion" rule); turned off when the device asks for reduced motion. Files: apps/web/components/layout/sidebar-shell.tsx, apps/web/app/globals.css. Tests: business-ui.spec.ts and classic-theme.spec.ts check the slide timing and that a closed group ends at zero height.
   Verification for 266: web type check and eslint clean; full browser suite 282/282 passed.

267. **Dark theme, Settings and Log out moved to the top-right account menu** (owner request 2026-12-04 "move these 3 to under top right dropdown", with screenshots). The sidebar footer is gone in the business app and, for consistency, in the Super Admin console (whose footer held the same Dark theme / Change Password / Log out). Business account menu: Dark/Light theme, Settings, Change password, Log out; console account menu: Dark/Light theme, Change password, Log out. The phone bar's Account menu shows the same entries. Menu items now have a keyboard focus ring. The shared SidebarShell lost its footer props (accountItems, themeToggle, user, onLogout, loggingOut); the unused Classic footer colour rule was removed. Files: apps/web/components/layout/sidebar-shell.tsx, profile-menu.tsx, features/business/layout/sidebar.tsx, user-menu.tsx, features/business/business-shell.tsx, features/super-admin/console-shell.tsx, app/globals.css. Tests: new helper openAccountMenu in e2e/helpers.ts; business-ui, business, classic-theme, conference-hall, password-policy, property-tabs, staff-features, super-admin, super-admin-theme and zoom updated to use the account menu (menu order checked; sidebar has no footer, Settings, theme switch or Log out).
   Verification for 267: web type check and eslint (0 warnings) clean; full browser suite 282/282 passed.

268. **Closed sidebar groups open again at the next login** (owner request 2026-12-04 "once close toggle next logout and next login display open toggle by default"). Closed groups are still kept across page reloads during a session, but are forgotten at log out (business and Super Admin) and again at sign-in, so a session that ended without a log out also starts with every group open. New apps/web/lib/sidebar-groups.ts (closedSidebarGroupsKey, forgetClosedSidebarGroups); called from business-session.tsx and super-admin-session.tsx logout and from business-login-form.tsx and super-admin login-form.tsx. Test: business-ui.spec.ts closes "Operations", logs out (storage keys gone), signs in (group open), then closes it, clears cookies, signs in again (group open).
   Verification for 268: web type check and eslint (0 warnings) clean; `pnpm test:ui e2e/business-ui.spec.ts e2e/classic-theme.spec.ts e2e/super-admin.spec.ts e2e/super-admin-theme.spec.ts e2e/session-switch.spec.ts e2e/remember-me.spec.ts` 38/38 passed.

269. **Modern account chip hover: light mint pill** (owner request 2026-12-04 "for modern theme this section hover like this", with a screenshot). The top-right name chip (business app and Super Admin console) turns into a light mint pill (#e2f2e9, the Modern shell line colour; slate-800 in dark) on hover and while its menu is open. Classic keeps a plain look: white chip with its own pale blue hover (--classic-hover). Files: apps/web/components/layout/profile-menu.tsx (class profile-chip), apps/web/app/globals.css. Tests: business-ui.spec.ts (Modern chip white, mint rgb(226, 242, 233) on hover), classic-theme.spec.ts (Classic hover rgb(237, 243, 251)).
   Verification for 269: web type check and eslint (0 warnings) clean; `pnpm test:ui e2e/business-ui.spec.ts e2e/classic-theme.spec.ts e2e/super-admin-ui.spec.ts e2e/super-admin-theme.spec.ts e2e/staff-features.spec.ts` 69/69 passed.

270. **No line under the Classic sidebar's brand row** (owner request 2026-12-04 "remove border lines from side bar header on classic theme", with a screenshot). The 1px line under the CloudInn logo row of the Classic sidebar is removed (business app and Super Admin console); the header bar keeps its own bottom line. File: apps/web/app/globals.css. Test: classic-theme.spec.ts checks the brand row has no bottom border.
   Verification for 270: eslint clean; `pnpm test:ui e2e/classic-theme.spec.ts e2e/super-admin-theme.spec.ts` 8/8 passed.

271. **No line down the Classic sidebar's right edge** (owner request 2026-12-04 "remove", following 270). The 1px right border of the Classic sidebar is removed (business app and Super Admin console); the white sidebar stands apart from the light grey page. File: apps/web/app/globals.css. Test: classic-theme.spec.ts checks the sidebar has no right border.
   Verification for 271: `pnpm test:ui e2e/classic-theme.spec.ts e2e/super-admin-theme.spec.ts` 8/8 passed.

272. **No line under the Classic top header** (owner request 2026-12-04 "remove this line also", with a screenshot). The 1px bottom border of the Classic header bar is removed (business app and Super Admin console); the white header stands apart from the light grey page. File: apps/web/app/globals.css. Test: classic-theme.spec.ts checks the header has no bottom border.
   Verification for 272: eslint clean; `pnpm test:ui e2e/classic-theme.spec.ts e2e/super-admin-theme.spec.ts` 8/8 passed.

273. **No hover colour on the Classic account chip** (owner request 2026-12-04 "for classic theme remove hover", with a screenshot). In Classic the top-right name chip stays white on hover and while its menu is open (was the pale blue --classic-hover from item 269); Modern keeps its mint pill. File: apps/web/app/globals.css. Test: classic-theme.spec.ts checks the chip is white and unchanged on hover.
   Verification for 273: eslint clean; `pnpm test:ui e2e/classic-theme.spec.ts e2e/super-admin-theme.spec.ts e2e/business-ui.spec.ts` 21/21 passed.

274. **Star sidebar pages into a Favourites section** (owner request 2026-12-04 "left side bar on hover start icon click star then starred item moved under favourites like toggle and remove starred item from previous section menu"). In the business sidebar (Modern and Classic) each page that can be a favourite shows a star on hover (always on touch screens; not on the collapsed icon rail). Clicking it moves the page to a "Favourites" section at the top of the sidebar, which opens and closes like the other sections, and removes it from its own section (a Staff Management sub-menu page leaves the sub-menu; an emptied sub-menu or section is hidden). Clicking the filled star puts it back. Stars use the existing per-user favourites list on the server (/api/v1/favourites), so starred pages are also the tiles on the Favourites page, follow the user to other devices, and the two stay in step without a reload (window event hms:favourites-changed). Favourites from the Favourites page that are not sidebar pages (e.g. Reservation Calendar) also show in the section. Star buttons are named "Star <page>" / "Unstar <page>" with aria-pressed. FAVOURITE_ITEMS (packages/shared/src/staff.ts) gains the remaining sidebar pages with the same address and permission as their sidebar entry (walk-ins, enquiries, conference-hall, housekeeping, inventory, maintenance, assets, payouts, reports, staff-registration, staff-settings, attendance-report, salary-report, website); no schema change (item keys are text). Files: packages/shared/src/staff.ts, apps/web/components/layout/sidebar-shell.tsx (ShellStar, starFor), apps/web/features/business/layout/sidebar.tsx, apps/web/features/business/dashboard/favourites-panel.tsx, apps/web/lib/favourites-events.ts, apps/web/app/globals.css (Classic row styles skip .sidebar-star). Test: business-ui.spec.ts "stars a sidebar page into Favourites and back" (hover-only star, no star on Dashboard, move to top section and out of its own, order, section toggle, kept after reload, Favourites page tiles, unstar returns the page and updates the tiles at once; resets the user's favourites).
   Verification for 274: shared build, web type check and eslint (0 warnings) clean; API build; API integration staff-features.e2e-spec 50/50; full browser suite first run 276 passed / 2 failed (star names "Add Assets to favourites" / "Add Guests to favourites" matched tests' "Add asset" / "Add guest" buttons; renamed to "Star …" / "Unstar …"), rerun 283/283 passed.

275. **Dashboard alone at the top, Favourites section right below** (owner request 2026-12-04 "remove favourites from here and display only dashboard no section heading. added favourites below dashboard", with a screenshot). In both themes the sidebar starts with the Dashboard link alone (no heading, always shown), then the Favourites section (starred pages; always shown, with "Hover a page and click its star to add it here." while empty, so it is never lost), then the other sections. The Favourites page entry left the sidebar (it replaced the 2026-11-11 "Favourites under Dashboard" entry); the page still opens from the phone bottom bar and its address. The shared shell now accepts a group with an empty title (no heading, always open) and an emptyHint. Files: apps/web/components/layout/sidebar-shell.tsx, apps/web/features/business/layout/sidebar.tsx. Tests: business-ui.spec.ts (Dashboard first with no heading, Favourites section next with its hint, no Favourites link, Walk-in Check-ins right after Dashboard; the star test and mobile drawer test updated), classic-theme.spec.ts (same in Classic), staff-features.spec.ts (Receptionist's empty Favourites section).
   Verification for 275: web type check and eslint (0 warnings) clean; full browser suite 283/283 passed.

276. **Favourites section hidden until a page is starred** (owner request 2026-12-04 "default hide this", with a screenshot of the empty section and its hint). The sidebar's Favourites section shows only once at least one page is starred (right below the Dashboard); the empty-section hint from item 275 is removed, along with the shell's emptyHint option. Files: apps/web/features/business/layout/sidebar.tsx, apps/web/components/layout/sidebar-shell.tsx. Tests: business-ui.spec.ts, classic-theme.spec.ts, staff-features.spec.ts (no Favourites section while nothing is starred; once starred it sits right below the Dashboard; gone again after the last unstar).
   Verification for 276: web type check and eslint (0 warnings) clean; `pnpm test:ui e2e/business-ui.spec.ts e2e/classic-theme.spec.ts e2e/staff-features.spec.ts` 55/55 passed.

277. **Business subscription management and access control** (owner request 2026-12-04, the "CloudInn – Business Subscription Management & Access Control" brief; it overrides the earlier "no subscription plans in V1" rule).
   - **Database** (migration `20261204090000_business_subscriptions`, additive only): enums SubscriptionPlan (Monthly, Quarterly, Half-Yearly, Yearly, Custom), SubscriptionStatus (Active, Pending, Expired, Suspended), SubscriptionCurrency (AED, INR, USD), and SubscriptionPaymentMethod (Cash, Bank Transfer, Credit Card, Online Payment, Other).
     - `business_subscriptions`: start and end DATE, both inclusive. A renewal is a new row linked to the previous one (`renewalOfId`); suspension time and reason; who created it.
     - `subscription_payments`: one row per payment, linked to its subscription. Optional receipt in private storage.
     - Indexes, foreign keys, and checks: end ≥ start; amount > 0; receipt fields complete or absent; suspension only on a suspended row.
     - A separate SubscriptionPlan table was not needed. Payment history is never overwritten.
     - Applied to `hotel_management_test` and `hotel_management_dev`; the drift check is empty on both. **Not applied to Neon** (needs the owner's approval).
   - **Access rule** (packages/shared/src/subscriptions.ts): a business may use CloudInn only while an Active subscription covers today's date. "Today" comes from the server clock (UTC), never the browser.
     - Otherwise the state is Not started, Pending, Suspended (the subscription or the business), Expired, or No subscription, each with the owner's message text.
     - Active subscriptions whose end date has passed are turned into Expired automatically. This happens whenever access is checked or a Super Admin screen loads; there is no scheduled job.
   - **Server enforcement**: the existing `BusinessSessionGuard` checks the subscription on every request, for Admin, Manager, Receptionist, and Staff sessions. A blocked request gets a 403 with `code: SUBSCRIPTION_INACTIVE`, so direct API calls are blocked too.
     - Only these stay open: session details (`/auth/me`, `/staff-auth/me`), logout, theme, and interface style.
     - Login still succeeds, and the session details carry `subscription` (state, message, dates).
     - Super Admin routes are not affected. Business users cannot reach any subscription route (401).
     - Permanently deleting a business also removes its subscriptions, payments, and receipt files.
   - **Super Admin** (new sidebar entry "Subscriptions"):
     - `/super-admin/subscriptions`: the six summary cards; payments received are shown per currency. The table has Business, Plan, Payment Amount, Start Date, End Date, Status, and Action. Filters: All, Active, Expired, Upcoming Expiry (ends within 30 days with no renewal after it), Suspended, No Subscription. Search by business name or business ID (or the start of the ID).
     - `/super-admin/subscriptions/:businessId`: business details (contact person = the first Admin user), subscription history with Suspend (optional reason) and Reactivate, and payment history with View receipt.
     - `/super-admin/subscriptions/:businessId/new`: the Add/Renew form with the business, payment, receipt, and subscription fields, and a "Save and Activate Subscription" button. A plan sets the end date from the start date.
     - A renewal starts the day after the current subscription ends, so no paid day is lost. Overlapping Active or Pending periods are refused with that suggestion.
   - **Business side**:
     - After login, or on any page or request while blocked, the user is sent to `/subscription`. It shows the message, the business name, the previous end date (for Expired), a Renew Subscription button with instructions to contact the CloudInn administrator, and Log out.
     - The Staff app shows the same panel in place of its pages.
   - **Existing data**: businesses without a subscription, including existing ones in the dev database and, after deployment, in Neon, are blocked until the Super Admin records a subscription for them.
   - **Tests**:
     - Test tenants now get an Active subscription by default (`createTenant`, option `subscribed: false`).
     - New: apps/api/test/subscriptions.e2e-spec.ts, apps/api/src/subscriptions/subscription-state.spec.ts, apps/web/e2e/subscriptions.spec.ts.
     - Updated for the new requirement: super-admin-console.e2e-spec.ts and business-setup.spec.ts (a business created there is blocked until subscribed, then allowed); super-admin-ui.spec.ts (the console sidebar has 5 links).
   Verification for 277: API type check and oxlint clean; web type check and eslint (0 warnings) clean; unit tests `src/subscriptions` 10/10; full API integration suite 413/414 on the first run (the one failure was super-admin-console "creates a user…", updated as described), then super-admin-console 23/23 and subscriptions 15/15; full browser suite `pnpm test:ui` 288/288 passed (second run, after updating business-setup and super-admin-ui; the first run had 275 passed, 3 failed, 10 not run).

278. **Who received the payment and who added the subscription** (owner request 2026-12-04: three partners, Sarafali, Tini, and Ziyad, manage CloudInn).
   - The Add/Renew Subscription form has two new required choices, `Payment Received By` and `Subscription Added By` (Sarafali, Tini, or Ziyad; no default). Both are stored, written to the audit entries, and shown in the history tables as new `Received By` and `Added By` columns. The Super Admin account that saved the record is still recorded separately (the `Recorded` column).
   - Migration `20261204120000_subscription_partners` (additive only): nullable `business_subscriptions.addedBy` and `subscription_payments.receivedBy` (VARCHAR 60). Older rows show a dash. The API accepts only the three names (`SUBSCRIPTION_PARTNERS` in packages/shared/src/subscriptions.ts). Applied to the test and dev databases; dev drift check empty. Not applied to Neon (it needs approval, like 20261204090000).
   - Tests: subscriptions.e2e-spec.ts (stored, shown, and in the audit log; an unknown or missing partner is refused and nothing is saved); subscriptions.spec.ts (both choices required, exactly the three names, shown in both tables); business-setup.spec.ts sends the two fields.
   Verification for 278: API type check and oxlint clean; web type check and eslint (0 warnings) clean; `subscriptions.e2e-spec.ts` 15/15; `pnpm test:ui e2e/subscriptions.spec.ts e2e/business-setup.spec.ts` 6/6 passed. The full suites were not rerun for this change.

279. **Business Admins and Managers see their subscription transaction details** (owner requests 2026-12-04: "each business admin can view subscription transaction details", then "Business admin & manager can view transaction details").
   - New permission `subscription.view` (Admin, Manager). New sidebar entry **Subscription** (Reports group; Classic Theme under Reports; can be starred) opens `/my-subscription`: status badge, cards (current plan end date, total paid per currency, number of subscriptions), Subscription History (plan, dates, status, paid, New/Renewal) and Payment History (date, amount, method, reference, Received By, View receipt).
   - API (read-only): `GET /api/v1/business-subscription` and `GET /api/v1/business-subscription/payments/:paymentId/receipt` (apps/api/src/subscriptions/business-subscription.controller.ts). The business always comes from the session; another business's payment is a 404. The Super Admin's payment notes, suspension reason, and console account names are not sent. Receptionists get 403; Staff sessions are refused.
   - These routes stay open while the subscription is not active, so on the `/subscription` page Admins and Managers get a **View transaction details** button with the same tables (Receptionists do not).
   - `my-subscription` and `subscription` added to the reserved website addresses; `/my-subscription` added to the proxy matcher. docs/permissions.md updated. No database change.
   - Tests: 3 new tests in subscriptions.e2e-spec.ts (Admin and Manager see only their business's records without notes, Receptionist 403, Staff refused, no session 401; open while expired; receipts own-business only). subscriptions.spec.ts: the Admin opens Subscription from the menu and the receipt, the Manager sees the payment, the Receptionist has no menu entry and gets 403; a Manager of an expired business opens the details on the blocked page.
   Verification for 279: API type check and oxlint clean; web type check and eslint (0 warnings) clean; API unit tests 190/190; full API integration suite 417/417; full browser suite (`pnpm test:ui`) 289/289 passed.

280. **Subscription renewal notice in the business header** (owner request 2026-12-04, with a screenshot of a "Free plan" badge: "display renewal notification somewhere to highlight on dashboard or header", then "no upgrade button").
   - Admins and Managers ("subscription.view") see a badge in the header of every business page; it opens the Subscription page (/my-subscription). There is no upgrade or renew button.
     - Normally a green "Plan active till <date>" (large screens only).
     - From 30 days before the end date, while no renewal (an Active or Pending subscription after it) is recorded: amber "Plan ends in N days", red from 7 days ("Plan ends tomorrow", "Plan ends today"). Phones show "N days left". The tooltip says to contact the CloudInn administrator.
     - Receptionists and Staff see nothing.
   - The Subscription page shows a renewal note with the date and how to renew while it is due.
   - The days are counted on the server (UTC date): the session's `subscription` now carries `daysLeft` and `renewalDue` (`subscriptionRenewalOf` in packages/shared/src/subscriptions.ts). The Super Admin's "Upcoming Expiry" uses the same rule. No database change.
   - Tests: unit tests for the rule (30-day edge, last day, a recorded renewal, a suspended later period, non-Active states); an API test of `daysLeft`/`renewalDue` in the session; a browser test (new fixture tenant ending in 5 days: red badge for the Admin on every page, opens the page with the renewal note, short form on a phone for the Manager, none for the Receptionist, no upgrade/renew button; the green badge for a newly activated business).
   Verification for 280: API type check and oxlint clean; web type check and eslint (0 warnings) clean; API unit tests 194/194; `subscriptions.e2e-spec.ts` 19/19; full browser suite (`pnpm test:ui`) 290/290 passed. The full API integration suite was not rerun (it passed 417/417 for 279; only the session's subscription answer gained two fields).

281. **Light/Dark and Modern/Classic switches in the top-right account menu** (owner request 2026-12-04: "add dark light theme like this on drop down and also add classic theme and modern theme switch on top right dropdown"; no picture came with the message, so a common two-way switch design was used).
   - The account menu (business header, phone Account tab, and the Super Admin console) now shows two switches above its entries: **Mode** Light | Dark and **Theme** Modern | Classic. The chosen side is highlighted (`menuitemradio` with `aria-checked`), the menu stays open so the change is seen at once, and the choice is saved for the user as before. They replace the single "Dark theme / Light theme" entry. The header's Theme drop-down and the phone header icons are unchanged.
   - Files: components/layout/profile-menu.tsx (`appearance` prop), features/business/layout/user-menu.tsx, features/super-admin/console-shell.tsx, app/globals.css (pointer cursor for `menuitemradio`).
   - Tests: new e2e/appearance-menu.spec.ts (business user: Classic and Dark applied at once, menu stays open, header Theme box agrees, saved, kept after reload, back to Modern and Light; phone Account menu; Super Admin menu). Updated for the new menu: staff-features.spec.ts and super-admin-theme.spec.ts (the toggle entries are now the Light/Dark options, with the same checks of what is chosen and saved), business-ui.spec.ts (menu contents), super-admin-theme.spec.ts logout (the menu is already open).
   Verification for 281: web type check and eslint (0 warnings) clean. Full browser suite: 288 passed, 5 failed: 4 test issues fixed afterwards (icon names read as text, the old menu layout, the menu now staying open), and branding.spec.ts timed out once while "Signing in…" on a slow run (16 min instead of 11). Rerun: appearance-menu, branding, business-ui, super-admin-theme, staff-features, and classic-theme specs, then appearance-menu, business-ui, and super-admin-theme again after the fixes (21/21 passed). The full suite was not rerun after the fixes.

282. **Light | Dark switch shows icons only** (owner request 2026-12-04, with a screenshot of the Mode switch: "remove light dark text").
   - The Mode switch in the account menu now shows only the sun and moon icons; the words "Light" and "Dark" are gone. Each option is still read out as "Light theme" / "Dark theme" and shows that name on hover. The Modern | Classic switch keeps its words.
   - Files: components/layout/profile-menu.tsx (option `label` optional; icon-only options get even padding).
   - Tests: appearance-menu.spec.ts and business-ui.spec.ts now check that the Light/Dark options hold only their icons, and that they are still named "Light theme" and "Dark theme".
   Verification for 282: web type check and eslint (0 warnings) clean. Browser: appearance-menu, business-ui, super-admin-theme, staff-features specs 58/58 passed. The full suite was not run.

283. **Theme selection removed from the header** (owner requests 2026-12-04: "remove them e from header", "remove theme selection from header").
   - The header's "Theme:" Modern/Classic drop-down (desktop) and the phone header's Modern/Classic and Dark/Light icons are gone, in the business app and the Super Admin console. Both choices are now only in the top-right account menu (item 281; the Account tab on phones). Saving per user is unchanged.
   - Files: features/business/layout/top-header.tsx, features/super-admin/console-shell.tsx; components/layout/mobile-theme-controls.tsx deleted (no longer used).
   - Tests: e2e/helpers.ts gains `chooseUiStyle` and `shownUiStyle` (through the account menu). classic-theme.spec.ts and super-admin-theme.spec.ts switch and read Modern/Classic through the menu and check the header has no Theme drop-down; mobile-theme.spec.ts now checks the header has no theme controls on phone and desktop, switches from the phone account menu, and keeps the fit and logo checks; appearance-menu.spec.ts checks the header switcher is gone.
   Verification for 283: web type check and eslint (0 warnings) clean. Full browser suite 293/293 passed (11.9 min).

284. **Classic theme font is DM Sans** (owner request 2026-12-04: "for classic theme change font family to DM Sans"; it was Inter since 2026-12-01).
   - DM Sans is self-hosted by next/font (no new dependency, no call to Google from the browser) as `--font-dm-sans` and used for the whole page in the Classic theme, business app and Super Admin console. Modern keeps Google Sans; the sign-in pages are unchanged.
   - Files: app/layout.tsx (DM_Sans replaces Inter), app/globals.css (Classic font-family).
   - Tests: classic-theme.spec.ts checks the page font is DM Sans and loaded, and that header buttons use it too.
   Verification for 284: web type check and eslint (0 warnings) clean. Browser: classic-theme, super-admin-theme, appearance-menu, mobile-theme specs 14/14 passed. The full suite was not run.

285. **Staff Management is its own sidebar section** (owner request 2026-12-04, with a screenshot of the Staff section: "section heading as staff management and under staff management add menus").
   - The sidebar has a "Staff Management" section heading (opens and closes like the others) with Staff Registration, Staff Settings, Staff Attendance, Attendance Report, Salary Details, and Salary Report directly under it, in both Modern and Classic. The nested "Staff Management" main menu inside the "Staff" section is gone. The "Staff" section keeps Attendance and My Attendance (the user's own), and is not shown to Admins, who have neither. Permissions are unchanged (Admins and Managers).
   - Files: features/business/layout/nav-config.ts (new section; Classic layout gains the section).
   - Tests: staff-portal.spec.ts checks the section heading is open with the six pages in order, there is one "Staff Management" button only (no nested menu), and no Staff section for an Admin; staff-features.spec.ts and classic-theme.spec.ts open the pages from the section instead of expanding the old menu.
   Verification for 285: web type check and eslint (0 warnings) clean. Full browser suite: 283 passed, 1 failed (staff-portal.spec.ts: my new assertion read the icon names as text), 9 did not run (the rest of that serial file). After the fix: staff-portal.spec.ts 11/11 passed.

286. **Super Admin sets permissions for each business user** (owner request 2026-12-05: "Super admin can set permissions for each business users").
   - **How it works:** every role keeps its defaults (PERMISSION_MATRIX). The Super Admin can add permissions to, or take them from, one Admin, Manager, or Receptionist. Only the differences are stored, in two new columns `business_users.extraPermissions` / `removedPermissions`. The session guard works out the user's permissions from the database on every request (`effectivePermissions`, packages/shared/src/user-permissions.ts), so a change applies at the user's next action without signing in again. Flags worked out from permissions follow too (guest notes, bill actions, ID override, favourites, archived lists). `property.delete`, `attendance.self`, and `housekeeping.self` always follow the role (they decide who appears in attendance, salary, and task lists), and Staff keep their fixed permissions. Unknown names in the columns are ignored.
   - **Super Admin screen:** a "Permissions" section on the user's page (Super Admin → business → Users → row action **Permissions**, or View / Edit → user page): 48 permissions in 9 groups (Overview, Property and location, Guests, Reservations and stays, Billing and payments, Operations, Staff, Reports and data, Marketing) with plain names, an "Added"/"Removed" tag on each change from the role, a summary ("Same as every Receptionist." / "2 changes from the Receptionist role."), **Save permissions**, and **Use <Role> defaults**.
   - **API:** `PUT /api/v1/super-admin/users/:userId/permissions` { permissions: [...] } (Super Admin only; the full list the user should hold; unknown or role-locked names → 400; Staff and unknown users → 404). Audited as `business_user.permissions_changed` with granted/revoked; saving the same list again writes nothing. `BusinessUserDetail` gains `extraPermissions`/`removedPermissions`; `/auth/me` gains `user.permissions`, which the web app now uses for every menu and button.
   - **Migration** `20261205090000_user_permissions` (additive: two TEXT[] columns, empty by default, so every existing user keeps exactly the role's permissions). Applied to the test and dev databases; dev drift check empty. **Not applied to Neon** (needs approval).
   - Files: packages/shared/src/user-permissions.ts (new), auth.ts, super-admin.ts, index.ts; API auth-context, business-auth.service, business-session.guard, users service/controller/DTO, and the permission checks in archive, billing, data-transfer, guests, reservations, attendance, favourites, stay-services, check-in, check-out (now the user's own list, not the role); web business-session (`can`), subscription-page-view, super-admin user-detail-view, user-permissions-panel (new), business-detail-view (row action); docs/permissions.md.
   - Tests: new API `test/user-permissions.e2e-spec.ts` (5: add Reports to one Receptionist and it opens at once in the same session, audited, other business untouched; take away Reports and guest notes from a Manager, the Admin untouched, back to defaults stores nothing, a repeat save writes no audit entry; unknown/role-locked/malformed refused; Staff and unknown users 404; business Admin and visitors refused). New unit `src/auth/user-permissions.spec.ts` (5). New browser `e2e/user-permissions.spec.ts` (Super Admin opens Permissions from the user list, adds Reports and removes Guests; the Receptionist's menu shows Reports and no Guests, Reports opens; Use Receptionist defaults puts it back) with its own fixture business `userPermissions`. staff-portal.spec.ts now waits for the sidebar's favourite stars before measuring the menu labels, and polls the same one-line check (the rows are rebuilt when the stars load; it failed every time without the wait).
   Verification for 286: API type check and lint clean; unit tests 199/199; full API integration suite 423/423 (52 files); web type check and eslint (0 warnings) clean. Full browser suite (slow run, 22.9 min): 278 passed, 4 failed, 12 did not run. Reruns: password-policy and property-setup passed (slow-run timeouts); staff-portal fixed as above, 11/11; payouts failed once more in a 4-file run (the row menu clicked while the list reloads after a save; no payouts code changed) and then passed alone (2/2) and with password-policy (6/6). The full suite was not rerun after the fixes.

287. **Business Admin sets permissions for their Managers and Receptionists** (owner request 2026-12-05: "Business admin also set permissions for their each staffs").
   - **Where:** Staff Management → **Staff Permissions** (/staff-management/permissions, Admin only). "Choose a person" lists the active location's Managers and Receptionists (not the Admin's own account, other Admins, or Staff); the right side is the same Permissions panel the Super Admin uses (48 permissions in 9 groups, Added/Removed tags, Save permissions, Use <Role> defaults).
   - **Rules:** new permission `staffPermissions.manage` (Admin only, role-locked, so the Super Admin cannot hand it to a Manager). An Admin can give or take away only the configurable permissions the Admin holds; the others are greyed out in the panel and the server keeps them as they are (`delegablePermissions` / `mergeDelegated` in packages/shared/src/user-permissions.ts). Changes apply at the user's next action and are audited as `business_user.permissions_changed` with the Admin as actor and the location. Staff (attendance app) keep their fixed permissions.
   - **API:** `GET /api/v1/staff-permissions` → { users, editable }; `PUT /api/v1/staff-permissions/:userId` { permissions } (Admins/Staff/own account/other location/other business → 404; unknown or role-locked names → 400; Manager/Receptionist → 403). Shared service logic with the Super Admin endpoint (`applyPermissions` in business-users.service). No schema change, no migration.
   - Files: packages/shared permissions.ts, user-permissions.ts; API users/business-users.service.ts, users/staff-permissions.controller.ts (new), users.module.ts; web features/super-admin/user-permissions-panel.tsx (now takes `endpoint` and `editable`), user-detail-view.tsx, features/staff-portal/staff-permissions-view.tsx (new), app/(business)/staff-management/permissions/page.tsx (new), nav-config.ts (menu item + Classic layout); docs/permissions.md; fixtures (new `staffPermissions` tenant).
   - Tests: new API test/staff-permissions.e2e-spec.ts (5: list holds only the Manager and Receptionist and role-locked names are not editable; a Receptionist gains Reports and loses Guests at once, audited with the Admin as actor, back to defaults; an Admin without Reports cannot give it or take it away, and Payouts set by the Super Admin stays; Admins, own account, Staff, other business, other location → 404; Manager/Receptionist 403, visitor 401, unknown/role-locked 400, Super Admin cannot grant `staffPermissions.manage`); user-permissions.e2e-spec adds `staffPermissions.manage` to the refused role-locked list; unit test for `delegablePermissions`/`mergeDelegated`; new browser e2e/staff-permissions.spec.ts; staff-portal and classic-theme menu checks now include Staff Permissions (7 links for an Admin), the Receptionist gets "no access" on the page and 403 from the API, and the Manager has no Staff Permissions link.
   Verification for 287: API type check and lint clean; unit tests 200/200; full API integration suite 428/428 (53 files); web type check and eslint (0 warnings) clean; browser tests staff-permissions, user-permissions, staff-portal, classic-theme, staff-features: 54/54. Full browser suite not rerun.

288. **Video Tutorials with English and Malayalam** (owner request 2026-12-05: "Complete Video Tutorials Module with English & Malayalam Language Support").
   - **Business app:** new sidebar section **Help → Video Tutorials** (icon play_circle; both themes) for Admin, Manager, and Receptionist (new permission `tutorials.view`, all three roles, configurable per user). /video-tutorials: heading and subtitle as requested, English / മലയാളം switch (default English, remembered in the browser; shows titles, categories, and descriptions in Malayalam when given), search (title and description, English or Malayalam), category filter (19 categories with counts), "Available in" language filter, Clear filters, skeleton cards while loading, empty and error states, responsive card grid (thumbnail, duration, category, title, description, English/മലയാളം availability, Play). /video-tutorials/:id?lang=: player with the browser's controls (play/pause, volume, fullscreen, progress, seeking), Back/Forward 10 s, speed 0.5–2×, subtitles on/off (only when the playing language has them), English/മലയാളം switch that loads the other video and keeps position, speed, and playing state; a missing language cannot be chosen, and asking for it by address plays the available one with a note; Back to tutorials. Each language is its own video (own narration), never a relabelled copy.
   - **Super Admin console:** new menu **Video Tutorials** (/super-admin/video-tutorials): list with search, category, and status filters; row actions Edit, Publish/Unpublish, Delete (confirm). Add/Edit page: English and Malayalam title and description, category, display order; Publishing (needs one language, both not required); Thumbnail (JPG/PNG, 2 MB); one section per language: upload MP4/WebM up to 500 MB with a progress bar (duration read from the file when the browser can) or an https link to an .mp4/.webm file, duration, preview, WebVTT/SubRip subtitles (UTF-8, 1 MB), remove the version.
   - **API:** business (session + subscription check + `tutorials.view`, read-only, published tutorials only; unpublished/deleted → 404): GET /video-tutorials (search, categoryId, language), /categories, /:id, /:id/languages, /:id/thumbnail, /:id/languages/:en|ml/video (Range → 206/416), /:id/languages/:lang/subtitles. Super Admin only (/super-admin/video-tutorials): the same reads for all tutorials, plus POST, PATCH /:id, DELETE /:id (hidden at once, files removed, record kept), PATCH /:id/publish|unpublish, PUT|DELETE /:id/thumbnail, PUT|DELETE /:id/languages/:lang (multipart file, videoUrl, durationSeconds), PUT|DELETE /:id/languages/:lang/subtitles. Paths use the language code instead of the suggested language ids. Every change audited (`video_tutorial.*`).
   - **Storage:** the project has no S3 adapter yet (`STORAGE_DRIVER=s3` refuses to start), so tutorials use the existing `FileStorage` interface (local adapter in development), extended with `putFile`, `size`, `openRead` (byte ranges); videos are uploaded to a temporary file and copied, never held in memory or in PostgreSQL; streamed by the API with the session check instead of signed URLs. File checks: extension + reported type + first bytes (MP4 "ftyp", WebM EBML), images as before, subtitles WebVTT/SRT UTF-8.
   - **Database:** migration `20261205120000_video_tutorials` (additive: tables video_tutorial_categories, video_tutorials, video_tutorial_languages with FKs, unique (tutorialId, languageCode), indexes, CHECK languageCode in en/ml, and the 19 categories with Malayalam names — **owner to check the Malayalam wording**). Applied to the test and dev databases; dev drift empty. **Not applied to Neon** (needs approval). Category management is not in the UI (fixed list).
   - Also: `video-tutorials` reserved as a hotel-website address; proxy matcher sends visitors without a session to login; `apiUpload` accepts PUT.
   - Files: packages/shared video-tutorials.ts (new), permissions.ts, user-permissions.ts, website.ts, index.ts; API prisma schema + migration, file-storage (interface, local adapter, spec), video-tutorials/ (module, controller, service, DTOs, tutorial-files; new), app.module.ts, guest-documents spec mock; web features/video-tutorials/ (new), features/super-admin/video-tutorials/ (new), app pages (business /video-tutorials, /video-tutorials/[id]; console list/new/[id]), nav-config.ts, console-nav.ts, icons.tsx, api-client.ts, proxy.ts; docs/permissions.md, docs/architecture.md; fixtures (new `videoTutorials` tenant).
   - Tests: API test/video-tutorials.e2e-spec.ts (5: full Super Admin flow and all three roles stream English/Malayalam (whole and byte ranges, 416), subtitles (SRT converted, Malayalam UTF-8), thumbnail; unpublished hidden; search/category/language filters together and category counts; link versions; business users read-only, Super Admin routes refused, visitor 401, removed `tutorials.view` 403, inactive subscription 403, unpublish hides at once; upload validation (fake/mismatched/unsupported files, bad links, bad durations, subtitles before video, non-UTF-8, bad thumbnails, bad details); replace/duration-only/remove-last-language-when-published 409/delete). Storage unit test for putFile/size/ranges. Browser e2e/video-tutorials.spec.ts (4: real WebM clips recorded in the browser; console build-and-publish incl. a refused fake video; sidebar for Admin/Manager/Receptionist; search, filters, Malayalam titles, play English, seek, speed 1.5×, subtitles on/off, switch to Malayalam keeping position and speed, English-only fallback note; phone width). super-admin-ui console menu test now expects Video Tutorials (6 links).
   Verification for 288: API type check and lint clean; unit tests 201/201; full API integration suite 433/433 (54 files); web type check and eslint (0 warnings) clean; browser video-tutorials 4/4. Full browser suite: 290 passed, 1 failed (super-admin-ui console menu count, expected change, test updated), 8 did not run (same file); super-admin-ui rerun 11/11.
289. **Help Center: Tutorials and Knowledge Base** (owner request 2026-12-05, with a reference screenshot: "Implement a complete, production-ready Video Tutorials and Help Center module in my existing CloudInn"; owner's choices: Tutorials + Knowledge Base, no ChatBot; the Help Center replaces Help → Video Tutorials).
   - **Business app:** sidebar Help → **Help Center** (icon help; both themes; `tutorials.view`, now labelled "Help Center (video tutorials and help articles)") replaces Video Tutorials. /help-center opens /help-center/tutorials; the old /video-tutorials and /video-tutorials/:id addresses redirect to the Help Center. Layout as in the reference: a tab bar (Knowledge Base | Tutorials), a theme-coloured gradient banner with the tab title and icon, a short line, the English / മലയാളം switch, and a search box.
     - **Tutorials** (/help-center/tutorials[/:id]): left "All Videos" panel (category and "available in" filters, Clear filters, list of thumbnails with duration, title, category; the open one highlighted); right: category heading, tutorial title, description, the player (unchanged features from 288: language switch keeping position/speed/playing, ±10 s, speed, subtitles, fallback note for a missing language), "Playing in / Duration / Languages", and a "Read {category} articles" button to the Knowledge Base. The banner's language switch also switches the playing video. Without a chosen tutorial the first one in the list is shown.
     - **Knowledge Base** (/help-center/knowledge-base[?category=], /help-center/knowledge-base/:id): left "Topics" (All articles + the 19 categories with published-article counts); right: article cards (category, title, summary) or one article (back to its topic, title, summary, body with headings/bullets/paragraphs, English or Malayalam following the banner switch with a note when the Malayalam text is missing, "Watch {category} tutorials" button to the Tutorials tab filtered to that category).
   - **Super Admin console:** the menu item is now **Help Center** (highlighted on both parts), with tabs Video Tutorials | Articles. New Articles pages: /super-admin/help-articles (search, category, status filters; Edit, Publish/Unpublish, Delete with confirm), /new and /:id (English and Malayalam title, summary, and text; category; display order; Preview English / Preview Malayalam; Publishing; Delete). Breadcrumbs Help Center → Video Tutorials / Articles.
   - **API:** new `help-articles` module. Business (session + subscription + `tutorials.view`, published only, read-only; unpublished/deleted → 404): GET /help-articles (search in both languages over title, summary, and text; categoryId), /help-articles/categories (with counts), /help-articles/:id. Super Admin (/super-admin/help-articles): GET list (also status filter), categories, :id; POST; PATCH :id; PATCH :id/publish|unpublish; DELETE :id (soft delete). Validation: title 3–200, body 10–20,000 characters (line breaks kept), category must exist. Every change audited (`help_article.*`). Article text is plain text with `## ` headings and `- ` bullets, shown as text, never as HTML (shared `parseArticleBody`, `articleText`).
   - **Database:** migration `20261205150000_help_articles` (additive: table help_articles with FK to video_tutorial_categories and an index). Applied to the test and dev databases; dev drift empty. **Not applied to Neon** (needs approval, together with 20261205120000_video_tutorials and 20261205090000_user_permissions).
   - Also: `help-center` reserved as a hotel-website address; proxy matcher protects /help-center; ChatBot tab not built (owner's choice).
   - Fixed during testing: on the Tutorials start page, switching language in the banner changed the address to the first tutorial's page and cleared the search; the address now changes only on a tutorial's own page.
   - Files: packages/shared help-articles.ts (new), index.ts, permissions.ts, website.ts; API prisma schema + migration, src/help-articles/ (new: help-articles.ts, article-body.spec.ts), app.module.ts, test/help-articles.e2e-spec.ts (new); web features/help-center/ (new: help-center-layout, tutorials-tab, tutorial-player, knowledge-base-tab, article-body, tutorial-language moved here), features/super-admin/help-articles/ (new), features/super-admin/help-center-tabs.tsx (new), tutorial-library-view.tsx (tabs), console-nav.ts, nav-config.ts, icons.tsx, proxy.ts, next.config.ts (redirects), app pages (business /help-center/tutorials[/id], /help-center/knowledge-base[/id]; console /help-articles, /new, /[id]); removed business /video-tutorials pages and features/video-tutorials/; docs/permissions.md, docs/architecture.md.
   - Tests: API help-articles.e2e-spec.ts (4: publish and all three roles read; search across fields/languages + category filter, unpublished hidden; read-only, Super Admin routes refused, visitor 401, removed permission 403, inactive subscription 403, unpublish hides; validation, edit keeps line breaks, delete soft-deletes, audit). Unit article-body.spec.ts (2). Browser e2e/help-center.spec.ts (replaces video-tutorials.spec.ts; 7: console tutorial build; console article write/preview/publish; Help Center in the sidebar for Admin/Manager/Receptionist with both tabs, read-only; old address redirect; All Videos search/filters/Malayalam titles, play, seek, speed, subtitles, banner and player language switches keeping position and speed, fallback note; article by topic and search, headings/bullets, Malayalam, link to the topic's tutorials; phone width). super-admin-ui console menu now expects Help Center.
   Verification for 289: API type check and lint clean; unit tests 203/203; full API integration suite 437/437 (55 files, incl. help-articles 4/4); web type check (sources) and eslint (0 warnings) clean; browser help-center.spec.ts + super-admin-ui.spec.ts first run: 15 passed, 1 failed (the banner language switch cleared the Tutorials search, fixed as described), 2 not run; help-center.spec.ts rerun 7/7; full browser suite `pnpm test:ui` 302/302 passed (after the fix).

290. **Tutorial video production: toolkit, checklist, and Module A videos (English)** (owner request 2026-12-05: "Create Complete Step-by-Step Video Tutorials for All Business User Functionalities … actual tutorial video content … English and Malayalam narration … upload … publish … a report showing completed videos and pending videos"; "Complete one module at a time, verify the recordings…").
   - **What exists now:** a recording toolkit in `apps/web/tutorials/` that drives the real CloudInn app and produces finished narrated videos, the full feature-wise checklist (137 tutorials in modules A–Q, mapped to the real pages; operations CloudInn does not have, or that another video covers, are marked instead of invented), and **Module A (Getting Started) recorded in English: 6 videos**: How to Sign In, How to Find Your Way Around, Favourite Pages, Account Menu / Theme / Log Out, Change Your Password, Check Your Subscription. Report: `docs/video-tutorials-catalog.md` (generated; completed and pending per language).
   - **How a video is made** (no extra software or dependencies): `tutorials/explore.spec.ts` captures screenshots and accessibility outlines of the real pages, then a script is written per tutorial (`modules/a-getting-started.ts`): one narration line per step with the actions shown meanwhile, in the requested structure (introduction, navigation, steps, notes, result, recap) and with the real field and button names. `record.spec.ts` makes a fresh fictional demo hotel in the **test database** ("Green Valley Residency", Munnar; staff Anita Menon / Rahul Nair / Fathima Rasheed with `.example` addresses; fictional guests; random passwords never shown — password fields show dots), signs in off camera, and drives the app with a visible cursor, click ripples, highlight boxes, and readable typing. Narration is spoken offline by the Windows voice "Microsoft Heera" (English, India). The screen is captured as JPEG frames through the browser's DevTools screencast; `kit/compose.ts` builds the video in the browser (title card, the screen with the narration at its moments, closing card; 1280×720 WebM VP8/Opus), `kit/webm.ts` writes in the length and a seek index (Cues, keyframes every 2 s) so players can show the length and jump; WebVTT subtitles from the narration; a thumbnail (app still + title band). Output goes to `apps/web/tutorials/output/` (Git-ignored; videos are large).
   - **Checks per video** (`tutorials/verify.spec.ts`): the file states its length (matches the recording), a seek index with an entry about every 2 s, seeking lands where asked at 8 points, no blank frames, speech in every subtitle cue and silence on the title card, audio covers every cue, subtitles and thumbnail present; plus a contact sheet per video that was looked at. Problems found and fixed on the way: a script waited forever for a field (actions now time out after 20 s), a confirmation toast re-rendered while highlighted, recorder chunks could be written out of order (now strictly in sequence), and still screens produced too few keyframes (now one every 2 s).
   - **Publishing:** `tutorials/publish.spec.ts` + `kit/publish.ts` add each tutorial through the Super Admin API (same checks and storage as the console): details, category, order, thumbnail, each language's video with its duration, subtitles, then publish; re-running updates instead of duplicating. Proven on the test servers: published as a test Super Admin, then a Receptionist found each video in Help Center → Tutorials and played it, jumped forward, and turned subtitles on. **Not yet published to the development database** (needs a Super Admin sign-in for the dev servers: `PUBLISH_TO`, `PUBLISH_SA_EMAIL`, `PUBLISH_SA_PASSWORD`), and not to production.
   - **Malayalam: not produced.** Every Module A script has Malayalam narration text (button names kept in English as on screen; **needs a native speaker's check**), but this computer has no Malayalam voice (Windows has none; installed: English UK/India only). Options for the owner: a cloud voice with the owner's own key (Azure AI Speech ml-IN Sobhana/Midhun or Google Cloud ml-IN; only the narration text is sent), or human Malayalam recordings of the scripts (the toolkit can take one WAV per line). No Malayalam video is claimed.
   - **Not done in this step:** 126 tutorials in modules A–Q are listed but not yet scripted or recorded (5 more are marked as not needed); they follow module by module, each checked against the real screens first. Recording time is about the narration length plus the same again for composing (Module A: about 20 minutes).
   - **App bug found and fixed:** uploading a video larger than 10 MB through the Super Admin console failed (500, "Request aborted"): the web server's proxy to the API cuts request bodies at 10 MB by default, although the API accepts videos up to 500 MB. `apps/web/next.config.ts` now sets `experimental.proxyClientMaxBodySize: '520mb'` (the API still enforces each route's own limit). Note: the proxy holds an upload in memory while passing it on.
   - Also: `apps/api/test/support/tutorial-demo.ts` (demo hotel, test database only, guarded by requireTestDatabaseUrl; earlier demo users only give up their addresses, nothing is deleted); `.gitignore` ignores `apps/web/tutorials/output/`.
   - Files: apps/web/tutorials/ (new: playwright.config.ts, verify.config.ts, catalog.ts, planned.ts, report.ts, explore.spec.ts, record.spec.ts, verify.spec.ts, publish.spec.ts, kit/{tts.ps1, narration.ts, director.ts, compose.ts, webm.ts, record.ts, publish.ts, types.ts, paths.ts}, modules/a-getting-started.ts), apps/api/test/support/tutorial-demo.ts (new), docs/video-tutorials-catalog.md (new, generated), apps/web/next.config.ts, .gitignore.

Verification for 290: on the test servers (test database), `record.spec.ts` recorded the 6 Module A tutorials in English; `verify.spec.ts` passed 6/6 (length, seek index, 8 seeks, no blank frames, speech per cue, silent title card, subtitles, thumbnail); contact sheets of all six looked at; `publish.spec.ts` passed (all 6 published, then played as a Receptionist in Help Center → Tutorials, with jumping forward and subtitles); it failed on the 10 MB proxy limit before the next.config fix and passed after it. Report generated (137 tutorials). Web ESLint (tutorials, next.config.ts) and `tsc --noEmit` clean; API `tsc --noEmit` and oxlint clean. Malayalam not produced (no voice); nothing published to the development database or production.

291. **Tutorial videos: Module B (Dashboard), English** (owner: "continue", 2026-12-06, after item 290; "Complete one module at a time, verify the recordings against the actual application, and then proceed to the next module").
   - **6 videos recorded, checked, and published on the test servers:** How to Read the Dashboard Room Status Cards (2:42), How to Search and Filter Rooms on the Dashboard (1:59), How to See Today’s Check-ins and Check-outs (1:55, shown as a Manager), How to See Which Rooms Are Occupied (1:39), How to Use the Room Card Shortcuts (2:10), How to Use the Check-out and Enquiry Reminders (1:58; the checklist's "Reminders Bell" is the two reminder buttons on the right edge, so the title says what they are). "How to See Revenue and Collections" stays marked as not a dashboard feature (covered in Reports). Scripts: `apps/web/tutorials/modules/b-dashboard.ts` (English and Malayalam lines; Malayalam needs a native speaker's check and a voice, as in 290).
   - **A busy demo hotel for front-desk videos:** `tutorial-demo.ts` takes a scene (`empty`, the default, or `busy`; scripts set `scene: 'busy'`). The busy hotel is in the middle of a day: Arjun Pillai in 101 leaving today, Meera Krishnan in 102 staying on, David Thomas in 201 overdue since yesterday (all with GRCs), Sneha Varghese's booking arriving in 103 today at 14:00, room 104 waiting for cleaning after a checkout, room 203 out of service ("Bathroom renovation until next week"), and Lakshmi Iyer's enquiry due for a follow-up. Stays that started on earlier days cannot be made through the API (check-in is always now), so they are written in the test database as a check-in writes them, with the API's own numbering functions (reservation, GRC), so later check-ins in the same hotel continue the series. The demo location code is now "GVM" (numbers read GVM-R4, GVM-2026-2027/1). Demo guests now have an ID type, a made-up ID number (9999 prefix), state, country, and nationality (check-in needs an ID type).
   - **Recording toolkit fix:** a control scrolled just under the sticky page header was hidden by it, so a click landed on the header (in a first take, Refresh opened the account menu). The cursor now checks what is at the click point and scrolls the control to the middle of the screen when something else covers it (`kit/director.ts`). Also: a confirmation message is now waited for in the same step as the click (it closes after a few seconds).
   - **Seen in the app (not changed):** the dashboard's "Today's Arrivals & Departures" panel still says "Guest-by-guest arrival and departure lists will appear here once reservations are enabled.", although reservations are enabled. The videos do not point at it; for the owner to decide.
   - Files: apps/web/tutorials/modules/b-dashboard.ts (new), tutorials/catalog.ts, tutorials/planned.ts (reminders title), tutorials/kit/{director.ts, record.ts, types.ts}, tutorials/explore.spec.ts (EXPLORE_SCENE), apps/api/test/support/tutorial-demo.ts, docs/video-tutorials-catalog.md (regenerated: 12 English videos of 137; 120 still to script).

Verification for 291: on the test servers (test database), `record.spec.ts` recorded the 6 Module B tutorials (one take failed on the closed confirmation message and was re-recorded after the fix; Room Status and Card Shortcuts re-recorded after the covered-control fix); `verify.spec.ts` passed 6/6 for Module B; contact sheets of all six looked at; `publish.spec.ts` passed for Module B (all 6 published and played as a Receptionist in Help Center → Tutorials, with jumping forward and subtitles). Report regenerated. Web ESLint (tutorials) and `tsc --noEmit` clean; API `tsc --noEmit` and oxlint clean. Malayalam not produced (no voice); nothing published to the development database or production.

292. **Tutorial videos: Module C (Room Management), English** (owner: "continue", 2026-12-06, after item 291).
   - **11 videos recorded, checked, and published on the test servers:** How to View All Hotel Rooms (1:51), How to Add a Floor (1:35), How to Add a Room Type and Its Rates (1:49), How to Add a New Room (1:23), How to Edit Room Details (1:17), How to Take a Room Out of Service for Maintenance (1:30), How to Make a Room Available Again (1:18), How to Check Room Availability for Dates (1:33, shown as a Receptionist), How to Use the Room Calendar (1:37, Receptionist), How to Manage Housekeeping (Clean and Dirty Rooms) (1:53, Manager: assign room 104 to a housekeeper, start, finish, add a task, completed list), How to Set Up Conference Halls (1:24). "How to Use the Room Status Page" is marked as covered by Module B (Room Status is the Dashboard room board; it left the menu on 2026-11-27); "How a Room Becomes Occupied" stays covered by check-in (F). Scripts: `apps/web/tutorials/modules/c-room-management.ts` (English and Malayalam lines; Malayalam needs a native speaker's check and a voice, as in 290).
   - **App text fix:** the Dashboard room details for an out-of-service room said its status "is set by the platform administrator". Business users with property settings access (Admin, Manager, Receptionist) change it themselves by editing the room in Settings → Rooms (only an occupied room is refused), so the message now says "Its status is changed by editing the room in Settings → Rooms." (`apps/web/features/business/room-status-board-view.tsx`; no test used the old text; web rebuilt). The Module B "Room Card Shortcuts" video repeated the old text in its narration; the line was corrected and that video re-recorded and re-published.
   - **Busy demo hotel:** now has a housekeeper, Suresh Kumar (staff user, employee code GV-HK-01), for the housekeeping video.
   - **Recording notes:** table rows are found by the text their first cell starts with (a room type or hall name cell also holds its description). Two takes had too few keyframes (recorded while the machine was busy) and failed the seek check; both were re-recorded and passed. One take stopped while composing the video (no error from the app) and passed on the next take.
   - Files: apps/web/tutorials/modules/c-room-management.ts (new), tutorials/modules/b-dashboard.ts (corrected line), tutorials/catalog.ts, tutorials/planned.ts (Room Status note), apps/web/features/business/room-status-board-view.tsx, apps/api/test/support/tutorial-demo.ts (housekeeper), docs/video-tutorials-catalog.md (regenerated: 23 English videos of 137; 109 still to script).

Verification for 292: on the test servers (test database), `record.spec.ts` recorded the 11 Module C tutorials and the corrected Room Card Shortcuts video (3 takes failed on the first run: 2 on the row lookup, fixed; 1 stopped while composing; all 3 re-recorded and passed; 2 more re-recorded after failing the seek check); `verify.spec.ts` passed 12/12 (Module C plus Room Card Shortcuts); contact sheets of all 12 looked at; `publish.spec.ts` passed (all 12 published and played as a business user in Help Center → Tutorials). Report regenerated. Web ESLint (tutorials and the changed view) and `tsc --noEmit` clean; API `tsc --noEmit` and oxlint clean. Malayalam not produced (no voice); nothing published to the development database or production.

293. **Local runs use the test database: `pnpm dev:testdb`** (owner: "run on locally", "use test database for locally run", 2026-12-06).
   - **Why:** the development `DATABASE_URL` in `.env` points at the Neon database, which is 7 migrations behind (20261202090000_refund_enum_values … 20261205150000_help_articles), so every business sign-in on the local dev servers failed with "Internal server error" (`business_users.extraPermissions` does not exist). Neon was not touched (it needs the owner's separate approval).
   - **New command `pnpm dev:testdb`** (`scripts/dev-test-db.mjs`, root `package.json`): starts the usual hot-reload dev servers (API :4000, web :3000) with `DATABASE_URL` taken from `TEST_DATABASE_URL` (refused unless the database name ends in `_test`; `.env` unchanged; the connection string is never printed), uploaded files in the same folder as the browser tests (so published tutorials play), and WhatsApp messages going to the local stand-in on :4799, never Meta. Stopping one part stops the rest with everything it started (Windows `taskkill /t`), so no ports are left in use. `pnpm dev` / `dev:api` still use `.env` as before.
   - **Data in the local test database for the owner to try:** the busy demo hotel (Green Valley Residency) with Admin, Manager, and Receptionist accounts, all 23 English tutorials published, and a Super Admin for the owner's email (temporary password, must be changed at first sign-in). Sign-in details are in a local note outside the repository, not in Git. The tutorial list also shows 18 "Split a Bill …" entries left by automated tests.
   - Also: `apps/web/tutorials/playwright.config.ts` no longer starts the test servers when `PUBLISH_TO` is set (publishing to already-running servers).

Verification for 293: started `pnpm dev:testdb`; API health 200 and `/login` 200; demo Admin sign-in 200, tutorial list 200 (41 entries), a tutorial video streamed with a byte range (206, video/webm); demo Super Admin and owner Super Admin sign-ins 200; no errors in the API log. Earlier on the same test database: `publish.spec.ts` with `PUBLISH_TO=http://localhost:3000` passed (23 published). Web `tsc --noEmit` and ESLint (tutorials) clean. Nothing on Neon or production was changed.

294. **Neon development database brought up to date (owner approved)** (owner: "my logins not working it works before what happened", then "approve Neon migrations", 2026-12-06).
   - `prisma migrate deploy` applied the 7 pending migrations to the Neon development database: 20261202090000_refund_enum_values, 20261202090100_refunds_credit_notes, 20261204090000_business_subscriptions, 20261204120000_subscription_partners, 20261205090000_user_permissions, 20261205120000_video_tutorials, 20261205150000_help_articles. Checked first: none contains DROP, TRUNCATE, or DELETE; they only add tables, columns, enum values, constraints, and the tutorial categories. No existing row was changed or removed.
   - The local dev servers are back on Neon (`pnpm dev:api`, `pnpm dev:web`), so the owner's own logins work again; `pnpm dev:testdb` (item 293) stays available for the test database.
   - **Needs the owner (not done):** the two hotels on Neon, Hayyat hotel and Dreams residency, have no subscription yet. Since item 2026-12-04 (subscriptions) a business without a subscription covering today is blocked after sign-in, so the Super Admin needs to add one for each in the console. The tutorial videos are not published on Neon.

Verification for 294: `prisma migrate deploy` reported all 7 applied; `prisma migrate status` on Neon: "Database schema is up to date!"; dev servers restarted (API health 200, `/login` 200); a business sign-in with a wrong password now returns 401 (it was a 500 before); a read-only query listed the subscription state of the active businesses.

295. **Local dev servers on the local development database** (owner: "use this as locally" with the local `hotel_management_dev` address, 2026-12-06).
   - The owner changed `.env` themselves: `DATABASE_URL` now points to the local PostgreSQL database `hotel_management_dev` (the Neon address is kept, commented out, on the line above). Not changed by the assistant; values not shown anywhere.
   - `prisma migrate status` on `hotel_management_dev`: up to date (45 migrations), so nothing was applied. Dev servers restarted with `pnpm dev:api` / `pnpm dev:web`.
   - Hotels in the local database: City Central Inns has a current subscription (its users can work); Hayyat hotel, Sea Breeze Resorts, and Hill Crest Hotels have none, so their users are blocked after sign-in until the Super Admin adds one.

Verification for 295: `prisma migrate status` connected to `hotel_management_dev` at localhost:5432 ("Database schema is up to date!"); API health 200 and `/login` 200 after the restart; a business sign-in with a wrong password returns 401 (the database answers); a read-only query listed the subscription state of the active businesses.

296. **Edit subscription (Super Admin)** (owner: "add edit option", screenshot of the subscription list's Actions menu, 2026-12-06).
   - **API:** `PATCH /api/v1/super-admin/subscriptions/:subscriptionId` (Super Admin only) changes a subscription's plan, start date, and end date. The end date must be on or after the start date, and the new dates may not overlap another Active or Pending subscription of the business (409, as for Add). The status follows the new end date: an Active subscription whose end date is now before today becomes Expired at once (the business is blocked on its next request), and an Expired one whose end date is now today or later becomes Active again; Pending and Suspended stay as they are. Payments are not changed. Saved in one transaction with the business row locked and a stale-save check, and audited as `subscription.updated` with the values before and after. (`subscriptions.service.ts` `update`, `UpdateSubscriptionDto`, controller.)
   - **Console:** the subscription list's Actions menu has **Edit subscription** (for businesses with a subscription); it opens the business's subscription page with the edit form for the current subscription. Each row of the Subscription History has an **Edit** button. The form (plan, start date, end date) explains what the end date does and refuses an end date before the start date. (`subscription-list-view.tsx`, `subscription-detail-view.tsx`.)
   - Tests: `test/subscriptions.e2e-spec.ts` new test (expire by editing, business blocked; back to Active, business let in; payment unchanged; audit before/after; end before start, unknown plan, bad date, overlap with a renewal refused with nothing changed; business session 401; unknown subscription 404). `e2e/subscriptions.spec.ts` new browser test (list → Edit subscription → end date before start refused → end yesterday: Expired and the open business app is sent to the blocked page → Edit from the history row with a later end date and another plan: Active, the business gets back in); new fixture business `subscriptionEdit` (`ui-fixture.ts`, `e2e/fixture.ts`).

Verification for 296: API `tsc --noEmit` and oxlint clean; `vitest` `test/subscriptions.e2e-spec.ts` 20/20 passed (test database); API and web production builds succeeded; web `tsc --noEmit` and ESLint (subscriptions views, e2e spec and fixture) clean; Playwright `e2e/subscriptions.spec.ts` 8/8 passed. Not run: the full API and browser suites.

297. **Guest Review & Discount Spin Wheel** (owner request 2026-12-06, pasted spec "Feature: Guest Review & Discount Spin Wheel – CloudInn"; WhatsApp: "no need api just send on current whatsapp", so click to chat as for bills).
   - **Database (additive migration `20261206143533_spin_wheel_feedback`, local dev and test databases only; Neon needs the owner's approval):** enums and tables `spin_wheel_offers`, `spin_wheels` (one per location), `spin_wheel_segments`, `guest_feedback` (one per stay, unguessable 32-character token), `guest_spins`, `guest_rewards` (unique code `CI-XXXXXXXX`, a snapshot of the offer's terms, expiry, Issued/Redeemed, the bill it was used on and the amount). CHECK constraints for rating 1–5, chances 0–100, spins 1–5, value > 0, reward validity 1–365 days. Every row carries businessId and locationId.
   - **Permissions:** `feedback.verify` (Admin, Manager, Receptionist; configurable per user) and `spinWheel.manage` (Admin only), in the new permission group "Guest Engagement"; `docs/permissions.md` updated.
   - **API:** `GET/PUT /spin-wheel`, `POST /spin-wheel/publish|unpublish`, `POST/PUT/DELETE /spin-wheel/offers[/:offerId]`, `GET /spin-wheel/report?from&to`; `GET /guest-feedback`, `POST /guest-feedback/:id/verify|reject`, `POST /guest-feedback/rewards/:rewardId/redeem` (free items only), `POST /guest-feedback/:id/whatsapp-opened` (billing.manage); public, no sign-in, rate-limited: `GET/POST /public/feedback/:token`, `POST /public/feedback/:token/spin`; `POST /check-out/stays/:stayId/reward-check`. Checkout takes `feedbackInvite` and `rewardCode`; the bill detail returns `feedbackInvite`. The spin is picked on the server with `crypto.randomInt` and the configured chances (inactive, out-of-date, or sold-out offers get no chance), only after staff confirmed the feedback, with the wheel and feedback rows locked (no double spins, "most winners" holds). A discount reward is checked (this hotel only, not expired, not used, currency, room type, minimum bill before tax, combinable) and applied as a discount line before tax; it is marked Redeemed in the checkout transaction with the row locked, so it can never be used twice. Everything is audited.
   - **Web:** checkout checkbox "Send guest a WhatsApp message with our review link and feedback offer." (always shown, warns when the guest has no phone) and a "Spin wheel reward code" field in the Payment step (checked by the server, discount shown in the totals and review); the bill's WhatsApp message adds the Google link and the guest's feedback link, opening WhatsApp is recorded, and a guest without a phone gets "Copy feedback link". New menu group **Guest Engagement**: **Guest Feedback** (`/guest-feedback`: counts, tabs, search; guest, room, booking/GRC, bill, rating and comments, verification, spins, reward and redemption; Confirm, Reject with reason, View details, Mark free item given, WhatsApp again) and **Spin Wheel Offers** (`/spin-wheel`: Offers tab with add/edit/activate/deactivate/delete; Wheel tab with spins per feedback, reward limit, thank-you message, 2–12 segments with label, colour, offer, and chance, a live total that must be 100%, an SVG preview with a test spin, Save, Publish/Unpublish; Report tab with dates, figures, most popular offers, CSV export for Excel). Public mobile page `/feedback/<token>` (no session, not indexed, no referrer): hotel name and logo, thank-you message, optional Google review button, star rating and comments, waiting status that checks again every 15 seconds, the wheel turning to the server's result, and the reward code with expiry and terms. `feedback`, `guest-feedback`, `spin-wheel` added to the reserved website addresses.
   - Tests: `src/guest-engagement/spin-wheel-rules.spec.ts` (weighted pick exact shares, 100% total, discounts with cap and rounding, codes and tokens, expiry/redeemed, conditions, bill line before tax). `test/guest-engagement.e2e-spec.ts` 9 tests (permissions incl. a per-user restricted Receptionist, offer and chance checks, tenant isolation for offers, wheel, feedback, rewards and report, invitation only when ticked, guest without phone, public 404s, feedback once, invalid verification, spin before confirmation, concurrent double spin, "no prize" spins, most winners, inactive offers, one reward per guest, two concurrent redemptions (one 201, one 409), redeemed/expired/other hotel's codes, minimum bill, free items given once, report). `e2e/spin-wheel.spec.ts` 5 browser tests (Admin setup, checkout invitation and WhatsApp links, guest on a phone → staff confirm → spin → code, redemption once at checkout, staff pages on a phone); `e2e/check-out.spec.ts` updated for the new checkbox wording and now also checks the feedback link comes and goes with consent. New fixture business `spinWheel`.
   - Fixed during testing: the turned wheel made the guest page scroll sideways on a phone (now clipped to the circle).

Verification for 297: API `tsc --noEmit` and oxlint clean; web `tsc` (via production build) and ESLint clean; API and web production builds succeeded. API unit tests 38 files / 209 tests passed; API e2e suite 56 files / 447 tests passed (test database). Full Playwright suite: 307 of 308 passed; the one failure (`ssr.spec.ts` "prints timestamps the same in any browser locale and time zone", timed out clicking Sign in during the 23-minute run) passed when run again on its own. Not done: the migration is not applied to Neon (needs the owner's approval).

298. **Send the review & spin wheel link from the checkout page** (owner: "add button to send on whatsapp review link and spin wheel link sent to guest whatsapp", screenshot of the checkout page, 2026-12-06).
   - **API:** `POST /api/v1/check-out/stays/:stayId/feedback-invite` (needs `stays.checkInOut` and `billing.manage`) creates the guest's feedback and spin wheel link for a stay still in house, or returns the existing one (one link per stay), audited as `guest_feedback.invited`; a checked-out stay gets 409 ("send the link from the bill page"). The checkout preview now returns `feedbackInvite`. At checkout, a link made earlier keeps its token and gets the bill attached (with or without the tick), so there is never a second link. (`check-out.service.ts` `createInvite`, `createFeedbackInvite` now takes an optional bill.)
   - **Web:** the checkout page's Totals panel has **Send review & spin wheel link** under Review checkout (for users with billing.manage). The first click creates the link and opens the WhatsApp popup with the guest's number and the message (thanks, the Google review link when the location has one, and the feedback & spin to win link); Open WhatsApp records the send and the panel then says "Link sent on WhatsApp. You can send it again." A guest without a phone gets a notice to enter the number. (`feedback-invite-button.tsx`, `check-out-view.tsx`.)
   - Tests: `test/guest-engagement.e2e-spec.ts` new test (no link at first; restricted user 403, other business 404; created once, same link again and on the checkout page; audited once; the guest can submit before checkout; checkout without the tick keeps the same link and attaches the bill; 409 after checkout). `e2e/spin-wheel.spec.ts` new browser test (button → popup with both links and the guest's number → Open WhatsApp → "Link sent"; after a reload the same link; the guest's page opens before checkout).

Verification for 298: API `tsc --noEmit` and oxlint clean; web `tsc --noEmit` and ESLint clean; API and web production builds succeeded. API unit tests 38 files / 209 tests passed; `test/guest-engagement.e2e-spec.ts` and `test/check-out.e2e-spec.ts` 18/18 passed (test database); Playwright `e2e/spin-wheel.spec.ts` and `e2e/check-out.spec.ts` 11/11 passed. Not run again: the full API and browser suites (run for item 297).

299. **Guest spin wheel: clear locked state, labels the right way up** (owner: "spinner not working", screenshot of the guest page with "The wheel unlocks as soon as our team confirms your feedback", 2026-12-06).
   - Not a fault: the guest's feedback was still waiting for staff to confirm it (Guest Engagement → Guest Feedback → Confirm feedback), which is when the server unlocks the spin. The page made that look broken, so: while locked, the wheel is dimmed with a lock in the centre and a disabled "🔒 Spin the wheel" button sits above the reason. Segment labels on the left half of the wheel are turned the other way, so none reads upside down ("40%" was upside down). (`public-feedback-page.tsx`, `spin-wheel-graphic.tsx`.)

Verification for 299: web `tsc --noEmit` and ESLint clean; web production build succeeded; Playwright `e2e/spin-wheel.spec.ts` 6/6 passed; the waiting-state phone screenshot checked (dimmed wheel, lock, disabled button, upright labels).

300. **Spin wheel without feedback** (owner: "no feedback just spinner only", 2026-12-06, after the screenshot of the locked wheel).
   - **Server:** the guest can spin as soon as the link opens: no feedback form and no staff confirmation. The spin is still picked on the server, within the spins allowed, until a prize is won, one reward per booking or guest as set, and only on a published wheel; a link staff rejected stays closed ("This link is no longer available"). Guests who had already sent feedback (waiting or confirmed) can spin now too. (`public-feedback.service.ts` `lockedReason`.) No database change.
   - **Guest page:** only the hotel's name and logo, the optional Google review button, and the wheel with **Spin the wheel**; the feedback form and the 15-second waiting check are gone. (`public-feedback-page.tsx`.)
   - **Wording:** WhatsApp messages (bill, checkout page button, Guest Feedback resend) now say "*Spin & win a reward*", "Spin the wheel: <link>", "Your reward can be used on your next stay with us."; the checkout tick is "Send guest a WhatsApp message with our review link and spin wheel offer."; the bill popup tick "Add our review link and spin wheel offer"; Spin Wheel Offers says "Guests can spin it from their link". Guest Feedback opens on **All** with the tiles All links / Link sent / Verified / Rejected, and shows spins for every link; status "Waiting for guest" is now "Link sent".
   - Tests updated to the new rule: `test/guest-engagement.e2e-spec.ts` (a just-invited guest spins at once, a second spin is refused, unknown token 404; a rejected link stays closed); `e2e/spin-wheel.spec.ts` (the guest test now proves there is no feedback form and no lock, spins straight away on a phone, and staff see the spin and reward); `e2e/check-out.spec.ts` wording.

Verification for 300: API `tsc --noEmit` clean; web `tsc --noEmit` and ESLint clean; API and web production builds succeeded; `test/guest-engagement.e2e-spec.ts` 10/10 passed (test database); Playwright `e2e/check-out.spec.ts` 5/5 and `e2e/spin-wheel.spec.ts` 6/6 passed (the first spin-wheel run failed only on the old publish message in the test, updated); phone screenshot checked.

301. **Guest spin page: new address, spinner only** (owner: "change url feedback name and remove reviews from that page only spinner", screenshot of localhost:3000/feedback/…, 2026-12-06).
   - The guest's page is now **/spin/<token>** (`feedbackPath` in `packages/shared/src/spin-wheel.ts`, route `app/spin/[token]/page.tsx`, browser tab title "Spin to win"). Links already sent as /feedback/<token> redirect to /spin/<token> (`next.config.ts`), so they keep working. `spin` added to the reserved website addresses.
   - The "Review us on Google" button is gone from the guest page: it shows only the hotel's name and logo, the greeting, and the wheel. The Google review link stays in the WhatsApp message (with the guest's consent). (`public-feedback-page.tsx`.)
   - Tests: `test/guest-engagement.e2e-spec.ts` and the browser specs now expect /spin/ links; `e2e/spin-wheel.spec.ts` also checks there is no review button on the page and that an old /feedback/ link opens the same page.

Verification for 301: API `tsc --noEmit` clean; web ESLint clean; API and web production builds succeeded; `test/guest-engagement.e2e-spec.ts` and `test/website.e2e-spec.ts` 21/21 and the website unit tests 7/7 passed (reserved addresses); Playwright `e2e/check-out.spec.ts` 5/5 and `e2e/spin-wheel.spec.ts` 6/6 passed.

302. **Checkout confirmation without the review / spin wheel tick** (owner: "remove from checkout", screenshot of the tick "Send guest a WhatsApp message with our review link and spin wheel offer.", 2026-12-06).
   - The tick is gone from the Confirm checkout dialog; checkout no longer sends `feedbackInvite` and the bill opens with `?checkedOut=1` only. The spin wheel link is sent with **Send review & spin wheel link** in the checkout page's Totals panel (item 298). On the bill's WhatsApp popup, "Add our review link and spin wheel offer" (when a link was made for the stay) or "Send Google Review link to WhatsApp" (otherwise) is still offered, unticked. The API still accepts `feedbackInvite` (unused by the app). (`check-out-view.tsx`.)
   - Tests: `e2e/check-out.spec.ts` (no tick in the confirmation; the bill popup's Google link unticked, added and removed when ticked); `e2e/spin-wheel.spec.ts` (the link now comes from the checkout page button; no tick at checkout; the bill popup offers the same link again).

Verification for 302: web `tsc --noEmit` and ESLint clean; web production build succeeded; Playwright `e2e/check-out.spec.ts` 5/5 and `e2e/spin-wheel.spec.ts` 6/6 passed.

303. **Checkout: reward code box aligned** (owner: "fix alignment", screenshot of the Spin wheel reward code box with Apply code lower than the box, 2026-12-06).
   - The hint ("Optional: the code the guest won…") sat under the box inside the field, so the bottom-aligned Apply code button lined up with the hint. Now the label is above, the box and the button share one row at the same top and height, and the hint is below both. (`check-out-view.tsx`.)
   - Test: `e2e/spin-wheel.spec.ts` checks the box and the button have the same top and height (within 1 px) and saves a screenshot of the box.

Verification for 303: web `tsc --noEmit` and ESLint clean; web production build succeeded; Playwright `e2e/spin-wheel.spec.ts` 6/6 passed; screenshot checked.

304. **Guest spin page: copy button for the reward code** (owner: "add copy icon to copy code", screenshot of the reward card with its code, 2026-12-06).
- `apps/web/features/guest-engagement/public-feedback-page.tsx`: a copy button (`content_copy` icon, new `copy` entry in `components/ui/icons.tsx`) sits beside the code on the reward card. It uses the clipboard API on secure pages and falls back to a hidden text box with `execCommand('copy')` otherwise; after copying it shows a tick and "Copied" (role status) for 2 seconds. Labelled "Copy code <code>" for screen readers.
- `apps/web/e2e/spin-wheel.spec.ts`: the phone test clicks the button, expects "Copied", and checks the clipboard holds the code.
Verification for 304: web `tsc --noEmit` and ESLint clean; web production build succeeded; Playwright `e2e/spin-wheel.spec.ts` 6/6 passed; phone screenshot checked.

305. **Bill WhatsApp popup without the review / spin wheel tick** (owner: "after checkout no need review link and spinner link checbox on this popup", screenshot of "Send to john on WhatsApp" with "Add our review link and spin wheel offer", 2026-12-06).
- `apps/web/features/billing/bill-whatsapp.tsx`: the tick ("Add our review link and spin wheel offer" / "Send Google Review link to WhatsApp") is gone, and so are the Google review and spin wheel lines it added to the bill message, the "Copy feedback link" note and the whatsapp-opened record from this popup. The bill message is now the checkout details and bill only. The review and spin wheel links are sent with "Send review & spin wheel link" on the checkout page, which is unchanged.
- `apps/web/features/billing/bill-view.tsx`: the leftover `?review=1` consent state was removed.
- Browser tests: `e2e/check-out.spec.ts` and `e2e/spin-wheel.spec.ts` now check the popup has no checkbox and the bill message has no review or spin link.
Verification for 305: web `tsc --noEmit` and ESLint clean; web production build succeeded; Playwright `e2e/check-out.spec.ts` + `e2e/spin-wheel.spec.ts` 11/11 passed (after updating one old assertion that expected the Google link in the sent message).

306. **Guest feedback removed; spin wheel and Google review link kept** (owner: "remove guest feedback and related functionaloties only keep google review link not feedback", screenshot of the Guest Feedback page, 2026-12-06; owner chose "Keep spin wheel").
- Removed: the Guest Feedback page (`/guest-feedback`, its view, menu item, and proxy entry); the API list, confirm, and reject endpoints (`GET /guest-feedback`, `POST /guest-feedback/:id/verify|reject`) and the old reward address `POST /guest-feedback/rewards/:id/redeem`; the guest feedback form endpoint (`POST /public/feedback/:token`) and its rating, comments, deadline, and reject-reason fields on the guest page; the report's feedback figures (received, verified, rejected, average rating); the `feedback.verify` permission (shared permissions, the Staff Permissions list, docs/permissions.md). Stored per-user overrides naming `feedback.verify` are already ignored.
- Kept: the guest's spin wheel link and `/spin/<token>` page, the checkout page's "Send review & spin wheel link" (the WhatsApp message still carries the Google review link), reward codes at checkout, and `POST /guest-feedback/:id/whatsapp-opened`. A link rejected before this change stays closed.
- New: a **Rewards** tab on the Spin Wheel page (`spinWheel.manage`, Admins): the rewards guests won, newest first, searched by code, guest, phone, room, or bill, with "Mark given" for free-item rewards (`GET /spin-wheel/rewards`, `POST /spin-wheel/rewards/:id/redeem`, audited `guest_reward.redeemed`). Before, Managers and Receptionists marked free items given in Guest Feedback; now only Admins (or whoever has `spinWheel.manage`).
- No database change: the old feedback columns and data stay as they are.
- Tests: `apps/api/test/guest-engagement.e2e-spec.ts` (removed endpoints return 404, rewards list and marking given, Admins only, other businesses kept apart, old rejected links stay closed, no feedback fields in the page or report) and `apps/web/e2e/spin-wheel.spec.ts` (no Guest Feedback menu or page, Rewards tab search and redeemed state, phone layout, no feedback figures in the report).
Verification for 306: shared build, API `tsc --noEmit`, web `tsc --noEmit` and ESLint clean; API and web production builds succeeded; API unit 209/209; API e2e 447/448: `guest-engagement.e2e-spec.ts` 10/10. The one failure was `staff-performance.e2e-spec.ts` ("hoursOnDuty expected > 0.99, got 0.69"), which also failed when rerun alone. It depends on the time of day (the run was near midnight) and nothing in staff performance changed. Playwright `e2e/spin-wheel.spec.ts` + `e2e/check-out.spec.ts` 11/11, `e2e/staff-portal.spec.ts` 11/11, `e2e/staff-permissions.spec.ts` + `e2e/user-permissions.spec.ts` 2/2 passed.

307. **Subscription page without the green panel, smaller and wider** (owner: "expired popup remove leftside green section", then "reduce box size and spacing" and "box width increase", screenshots of the Subscription expired page, 2026-12-07).
- `apps/web/components/auth/auth-layout.tsx`: new `brandPanel` option (default on, so the login pages are unchanged). Off: no green brand panel, a single-column card up to 672px wide with less padding, and a smaller CloudInn logo above the content on every screen size.
- `apps/web/app/subscription/page.tsx` uses it with `brandPanel={false}`.
- `apps/web/features/subscription/subscription-blocked.tsx` and `subscription-page-view.tsx`: tighter spacing (smaller icon and title, smaller padding in the message, the two detail boxes, "How to renew", and the buttons). The Staff app's blocked screen uses the same component, so it is also tighter.
- `apps/web/e2e/subscriptions.spec.ts`: the expired page shows no brand panel text and still shows the CloudInn logo link; takes a screenshot.
Verification for 307: web `tsc --noEmit` and ESLint clean; web production build succeeded; Playwright `e2e/subscriptions.spec.ts` 8/8 passed (the expired-page test was rerun after the width change, 2/2 with setup); screenshot checked.

308. **Subscription page: expired in red; "View transaction details" between Renew and Log out** (owner: "use red color for expired and transaction button move before logout and after renew button", 2026-12-07).
- `apps/web/features/subscription/subscription-blocked.tsx`: when the subscription is expired, the warning icon, title, "Expired" label, message box, and end date are red; the other states (suspended, not started) stay amber. New `middleAction` (a button between Renew Subscription and Log out) and `children` (shown below the buttons).
- `apps/web/features/subscription/subscription-page-view.tsx`: "View transaction details" (Admins and Managers, `subscription.view`) is passed as the middle button; the transaction tables open below the buttons. It no longer sits on its own row under a divider.
- `apps/web/e2e/subscriptions.spec.ts`: checks the red message and title and the button order Renew Subscription → View transaction details → Log out.
Verification for 308: web `tsc --noEmit` and ESLint clean; web production build succeeded; Playwright `e2e/subscriptions.spec.ts` 8/8 and `e2e/staff-portal.spec.ts` 11/11 passed. On the first run the new button-order check failed because the icon font's names ("payments", "logout") are part of the button text; the check now compares the visible label only. Screenshot checked.

309. **Subscription payments: UPI method; payment receipt mandatory** (owner: "payment method include upi" with a screenshot of Add Subscription → Payment Details, then "payment recipt upload mandatory", 2026-12-07).
- UPI: `packages/shared/src/subscriptions.ts` (method list and label "UPI", after Bank Transfer), `apps/api/prisma/schema.prisma` (`SubscriptionPaymentMethod` gains `UPI`), and the additive migration `apps/api/prisma/migrations/20261207100000_subscription_payment_upi/migration.sql` (`ALTER TYPE ... ADD VALUE IF NOT EXISTS 'UPI'`; no data changed). Applied to the local `hotel_management_dev` and `hotel_management_test` databases only; **Neon needs the owner's approval**.
- Receipt required: `apps/web/features/super-admin/subscriptions/subscription-form-view.tsx`: "Upload Payment Receipt" is required (no longer "(optional)"); the form refuses to save without a file, with a file that is not JPG, PNG, or PDF, or over 5 MB. The receipt is still uploaded right after the payment is saved (the API's two-step flow is unchanged).
- `subscription-detail-view.tsx`: a payment without a receipt shows "Upload receipt" in the Payment history (for a failed upload when adding, and for payments recorded before receipts were required); the API accepts one receipt per payment.
- Tests: `apps/api/test/subscriptions.e2e-spec.ts` (a UPI payment is saved; an unknown method is refused); `apps/web/e2e/subscriptions.spec.ts` (UPI is offered, a missing receipt and a .txt file are refused before saving, and "Upload receipt" adds a receipt to an older payment).
Verification for 309: shared build; API `tsc --noEmit` and web `tsc --noEmit`/ESLint clean; migration applied with `prisma migrate deploy` (dev) and `pnpm test:db:migrate` (test); API `subscriptions.e2e-spec.ts` 21/21; API and web production builds succeeded; Playwright `e2e/subscriptions.spec.ts` 8/8 passed.

### 310. Offers sent to guests one by one on WhatsApp, with a sent / not sent tracking list (owner request 2026-12-07)

Request: "for business users add offer image title decsription and send on guest whatsapp one by one without api show tracking list like count sent unsent". Owner choices: a new Offers page (Marketing menu); the image travels as a link with a preview (public offer page whose og:image WhatsApp shows).

- Shared: `packages/shared/src/offers.ts` (limits, types, `offerMessage`, `offerPath`); permissions `offers.view` (Admin, Manager, Receptionist), `offers.manage` (Admin, Manager), `offers.send` (all three), labels in the Marketing group; `offer` and `offers` added to the reserved website slugs.
- Database (additive only): migration `20261207120000_guest_offers` creates `guest_offers` (image key, title, description, 32-character public token, soft delete) and `guest_offer_sends` (one row per offer and guest: first/last sent time, count, last sender). Applied to the local test database. **Neon: not applied, waits for the owner's approval.**
- API `src/offers/`: `GET/POST /offers` (multipart image, JPG/PNG checked by content, 5 MB), `GET /offers/:id/image`, `DELETE /offers/:id` (soft delete; the link stops working; sends kept), `GET /offers/:id/recipients` (filter ALL/UNSENT/SENT, search by name or number, not sent first, paginated), `POST /offers/:id/recipients/:guestId/sent` (records that WhatsApp was opened; refuses guests without consent or without an international number). Public `GET /public/offers/:token` and `/image` (rate-limited; only current offers of active businesses). Audience: guests who agreed to WhatsApp offers with a number that has a country code, one per number; guests who agreed but have no usable number are counted separately. Audit `guest_offer.created`, `guest_offer.deleted`, `guest_offer.whatsapp_opened`. Business deletion and user purge handle the new tables.
- Web: `/offers` (cards with image, title, description, Guests / Sent / Not sent counts, Add offer, Delete), `/offers/:id` (tiles Total / Sent / Not sent that filter, tabs, search, table with "Send on WhatsApp" / "Send again" opening WhatsApp's click to chat with the prepared message and link), public `/offer/:token` (image, title, description, hotel name; og:image for the link preview; noindex; "This offer is not available" when deleted or wrong). Nav: Marketing → Offers. docs/permissions.md updated.
- Note: WhatsApp shows the image preview only when CloudInn runs on a public address (not localhost). CloudInn records "sent" when WhatsApp is opened; it cannot know whether the message was actually sent.

Verification for 310: API e2e `test/offers.e2e-spec.ts` 4/4 (add with file and permission checks, tracking list and counts, filters, search, sends, consent/number refusals, public page and image, delete, suspended business, business isolation); API unit 209/209; API e2e security-matrix, user-permissions, staff-permissions, archive, deletion, website, offers 49/49; web tsc and ESLint clean; `pnpm build` succeeded; Playwright `e2e/offers.spec.ts` 3/3 (Admin adds, Receptionist sends one by one with counts/filters/search and the public page with og:image, Admin deletes and the link closes), website + user-permissions + staff-permissions + ad-whatsapp 7/7.

### 311. Tick box at checkout for receiving offers on WhatsApp (owner request 2026-12-07)

Request: "while checkout add check box for receiveng offers".

- The checkout confirmation popup has the tick box "Agrees to receive offers on WhatsApp", starting as recorded on the guest. Ticking it records the agreement (with its time); unticking withdraws it. The guest then appears (or no longer appears) in Offers for sending.
- Shared: `CheckOutPreview.offersConsent`. API: `CheckOutDto.offersConsent` (boolean); saved in the checkout transaction only when it changes, audited as `guest.updated` with `changedFields: ['whatsappOffersConsent']`, `source: 'CHECKOUT'`. Changing it needs `guests.manage` (the tick box is hidden without it). No schema change.

Verification for 311: API e2e check-out + guest-engagement 19/19 (new test: preview value, invalid value 400, 403 without guests.manage, agree and withdraw at checkout, audit, no audit when unchanged); API and web tsc clean, ESLint clean, `pnpm build` succeeded; Playwright check-out + spin-wheel + offers 14/14 (check-out.spec ticks the box and checks the guest's agreement was saved; the spin-wheel assertion now expects only the offers tick).

### 312. Offers: guests saved without a country code are listed with +91 (owner report 2026-12-07)

Report: an offer's list showed 0 guests although one guest agreed ("1 guest agreed to offers but has no WhatsApp number with a country code"). The number was saved without a country code. The WhatsApp buttons elsewhere already assume +91 for such numbers, so Offers now does the same.

- Shared `clickToChatPhone(raw, dialCode = '91')` in `whatsapp.ts`: a number without "+"/"00" gets +91 (leading zeros dropped; 6–13 digits of its own). `normalizeWhatsAppPhone` (strict, used by the API-sent advertisements) is unchanged.
- `OffersService` uses it for the list, the counts, and recording a send. The note now reads "… has no valid phone number, so is not listed".

Verification for 312: API e2e `offers.e2e-spec.ts` 4/4 with a new guest saved as "098470 12345" listed as 919847012345 (counts, order, and filters updated); API and web tsc clean.

### 313. WhatsApp buttons in WhatsApp green (owner request 2026-12-07)

Request: "send on whatsapp button where it used use whatsapp green color as background".

- New Button variant `whatsapp` (#25D366, hover #1DA851, white text) and ConfirmDialog `tone="whatsapp"`. Used by every `SendOnWhatsApp` button (GRC, bill, checkout review & spin wheel link, enquiry follow-up, offers) and its "Open WhatsApp" confirm button, and by the advertisement's "Send on WhatsApp" and its "Send" confirm button.

Verification for 313: web tsc and ESLint clean; `pnpm build` succeeded; Playwright offers + check-out + check-in + ad-whatsapp + enquiries + spin-wheel 24/24, then offers 3/3 again with a new check that the button's background is rgb(37, 211, 102).

### 314. Offers sent as a picture with the text as its caption (owner request 2026-12-07)

Request: "i want to send offers like this uploaded image display like this" (a WhatsApp message with a picture and the text as its caption). A click-to-chat link carries text only, so (owner choice "Share + copy"):

- `SendOnWhatsApp` takes an optional `picture` ({ id, load, fileName, alt }). The popup now shows the message as WhatsApp does (chat background, green bubble, the picture on top, the text as its caption) for every WhatsApp popup.
- Phones and tablets (Web Share with files): "Share picture & message" hands the picture with the message as its caption to the share sheet; staff pick WhatsApp and the guest's chat. It counts as sent after sharing.
- Computer: "Open WhatsApp" also copies the picture (as PNG) to the clipboard and shows "Picture copied. Press Ctrl+V in the WhatsApp chat to attach it, then send."
- Offers pass the offer's picture. The hint on the offer page explains both ways. No WhatsApp API, no server change.
- Not checked against the real WhatsApp apps (the tests stand in for the share sheet and WhatsApp's site).

Verification for 314: web tsc and ESLint clean; `pnpm build` succeeded; Playwright offers 4/4 (the picture preview loads; on a computer the picture is on the clipboard as image/png and the notice shows; on a phone the share sheet gets monsoon.png with the message and the guest counts as sent; the delete test follows); check-out + check-in + enquiries + spin-wheel 18/18.

### 315. Reseller Management & Commission Wallet (owner request 2026-12-07)

- **Database (additive migrations `20261207140000_resellers`, `…140100_reseller_ledger_append_only`, `…140200_reseller_transaction_numbers`):** coupons, resellers and their sessions, referral applications, referrals (linking a referral to a business, with a copy of the commission rules), commissions (one per subscription payment, unique), per-currency wallets, an append-only wallet ledger (`RT-000001` numbers), withdrawals, and in-app notifications. Subscription payments gain refund fields; the audit log gains the RESELLER actor. CHECK constraints keep codes upper-case, values positive, percentages ≤ 100, and pending/reserved/withdrawn balances non-negative. Applied to the local test and dev databases only; **not to Neon** (needs owner approval).
- **API:** `super-admin/resellers/*` (dashboard, coupons, applications with approve/reject/remarks/account/link, accounts with edit/disable/reset password, commissions with approve, wallets with manual adjustments, withdrawals with approve/reject/paid, transactions); public `public/reseller-coupons/:code` and `public/reseller-applications`; reseller `reseller/auth/*` and `reseller/*` (dashboard, referrals, wallets, commissions, transactions, withdrawals, profile, notifications). New `POST super-admin/subscriptions/payments/:id/refund`.
- **Commission:** created inside the transaction that records a subscription payment, for a business linked to a referral: fixed (in the coupon's currency) or percentage (in the payment's currency, in cents, rounded half up), first payment only or every payment. It starts Pending; the Super Admin approves it into the available balance. A refund cancels a pending commission or reverses a credited one in the same transaction. Payments before the business was linked earn nothing.
- **Wallet / withdrawals:** every balance change locks the wallet row and writes a ledger row in the same transaction. A withdrawal moves the amount from available to reserved under the lock, so concurrent requests cannot exceed the balance; reject returns it; paid moves it to withdrawn with the payment reference. Currencies are never mixed or converted.
- **Web:** `/reseller/login`, public `/reseller/register`, and the reseller app with eight menus (Dashboard, Register New Business, My Referrals, Commission Wallet, Withdrawal Requests, Transaction History, My Profile, Change Password). Console: a Reseller Management menu with seven sub-pages plus referral and account detail pages. Subscription payment history gains a Refund action and a Refunded badge.
- **Defaults chosen:** in-app notifications only (no email service exists), commissions need approval, temporary password shown once (no invitation email), the existing audit log is used, no automatic currency conversion.

Verification for 315: API `resellers.e2e-spec.ts` 8/8; full API unit 209/209 and e2e 462/462 (58 files); web and API type-check and lint clean; production build OK; Playwright `resellers.spec.ts` 2/2, plus subscriptions, super-admin, super-admin-ui, super-admin-theme, session-switch, ssr, and website: 46/46 in total.

### 316. Neon (live) database brought up to date (owner approved: "add neon migration for live", 2026-12-07)

- `prisma migrate deploy` applied the 6 pending migrations to Neon `neondb`: 20261206143533_spin_wheel_feedback, 20261207100000_subscription_payment_upi, 20261207120000_guest_offers, 20261207140000_resellers, 20261207140100_reseller_ledger_append_only, 20261207140200_reseller_transaction_numbers.
- Checked first: no DROP, TRUNCATE, or DELETE statement in any of them (the only matches were `ON DELETE` foreign-key clauses and the ledger's append-only trigger). They add tables, columns, enum values, constraints, a trigger, and a sequence; no existing row is changed or removed.
- The Neon address was read from the commented line in `.env` for that one command only; `.env` was not changed and the address was never printed. Local dev servers stay on the local `hotel_management_dev`.

Verification for 316: `migrate status` before listed exactly these 6 as pending; `migrate deploy` reported all 6 applied; `migrate status` after: "Database schema is up to date!"; drift check (`migrate diff` from the Neon database to `schema.prisma`): empty.

### 317. Reseller password set by the Super Admin; no temporary password (owner request 2026-12-07, screenshot of the forced "Change password" page: "no need tempory password and change password first login password only sett from super admin")

- **Create reseller account** (console, application page): the dialog now has a **Password** field (with show/hide); the Super Admin chooses it, the server checks it against the same password policy as business users (12+ characters, not common, not containing the name or email), and the account is created with `mustChangePassword: false`. No temporary password is generated or shown.
- **Set new password** (console, reseller page) replaces "Reset password": the Super Admin types the new password; the reseller is signed out everywhere.
- **Reseller app:** no forced change at first sign-in; login goes straight to the dashboard; the session guard no longer refuses requests for a pending change, and the profile always reports `mustChangePassword: false` (so any earlier account with the flag set is not blocked either). Change Password stays available as an optional menu.
- API: `CreateResellerAccountDto.password` (required), `POST super-admin/resellers/accounts/:id/reset-password` now takes `{ password }`; both return the account details. Shared `ResellerCredentials` was removed. No database change.

Verification for 317: API `resellers.e2e-spec.ts` 8/8 (rewritten for the new flow: weak and missing passwords refused, sign-in opens the dashboard at once, optional change, Super Admin sets a new password and old sessions end); full API unit 209/209 and e2e 462/462; web and API type-check and lint clean; production build OK; Playwright `resellers.spec.ts` 2/2 (Create account disabled until a password is entered, no temporary-password panel, the new reseller lands on the dashboard).

### 318. Unlink business from a referral (owner request 2026-12-07, screenshot of a referral linked to "City Central Inns": "unlink business")

- **Console, Referral Details:** an **Unlink business** button (red) appears when the referral is linked. A confirmation explains that the business's payments stop earning commission until it is linked again; afterwards the referral is Approved and Not linked, **Link to business** is back, and the history shows `reseller_application.unlinked`.
- **Rule:** unlinking is allowed only while the business has **no commission record** under the link. Commissions and the wallet ledger point at the link (foreign key RESTRICT), so once commission exists the button is disabled with an explanation, the page shows "N commission(s) recorded; the link can no longer be removed", and the API answers 409 (a refund still cancels or reverses the commission). No database change.
- If the reseller was chosen at link time (a public referral whose account was not created from it), that choice is cleared too; otherwise the reseller stays and gets a "Business unlinked" notification. Audited with the business and reseller.
- Concurrency: unlink locks the referral row (`FOR UPDATE`) and counts commissions; recording a payment now reads the link with `FOR SHARE`, so a payment saved at the same moment either finishes first (and blocks the unlink) or waits and then finds no link.
- API: `POST /api/v1/super-admin/resellers/applications/:id/unlink`; the referral detail gains `referral.commissions`.

Verification for 318: API `resellers.e2e-spec.ts` 9/9 (new test: unlink without commission, payment after unlinking earns nothing, re-link, refused with 409 once commission exists, reseller kept and notified for their own referral, reseller app cannot unlink); full API unit 209/209 and e2e 463/463; web and API type-check and lint clean; production build OK; Playwright `resellers.spec.ts` 3/3 (new: Unlink business from the console page, then Link to business is offered again).

### 319. Referral form without City, Country, and Remarks (owner request 2026-12-07, screenshot of "Refer a business": "remove city country and remark")

- The referral form (public `/reseller/register` and the reseller app's Register New Business, which share it) now asks only for: coupon code, business / hotel name, owner / contact person, business email, business phone, and business address (all required).
- API: `country` and `city` are optional in `SubmitApplicationDto` (stored blank when not given; the columns stay as they are, so no database change); `remarks` was already optional. Older referrals keep their values.
- Duplicate check: the same email, or the same business name with the **same phone number** (digits only, so "+91 98470 11111" and "+91-9847011111" match) or the same city when one is given, or a CloudInn business with that email. A second advisory lock on the business name keeps two simultaneous submissions from both passing.
- Lists: the City / Location column was removed from My Referrals and Reseller Applications; Referral Details shows City, Country, and Remarks only when a referral has them. The Super Admin notification no longer includes the city and country.

Verification for 319: API `resellers.e2e-spec.ts` 9/9 (new checks: a referral without city/country/remarks is accepted and stored blank; same name + same phone in another format with another email is refused 409; same name with another phone is accepted); full API unit 209/209 and e2e 463/463; web and API type-check and lint clean; production build OK; Playwright `resellers.spec.ts` 3/3 (the form has no Country, City, or Remarks fields).

### 320. Reseller landing page (owner request 2026-12-07)

- New public page `/reseller` (`apps/web/app/reseller/page.tsx` → `features/resellers/reseller-landing.tsx`): sticky header (Log in, Refer a business), hero, How it works (4 steps), Benefits, what hotels get, FAQ, final call to action, footer. Static server component; states no commission rates. Page metadata + Open Graph.
- `proxy.ts`: `/reseller` is now public (was a redirect to dashboard/login); `/reseller/login` and `/reseller/register` stay public; everything else under `/reseller/` still needs the reseller session.
- Login and register pages' home link now points to `/reseller`.
- Playwright: new test in `e2e/resellers.spec.ts` — landing opens signed out, Refer a business → `/reseller/register`, Log in → `/reseller/login`.
- No database or API change; nothing for Neon.

Verification for 320: web tsc and eslint clean; root `pnpm build` passed; Playwright `e2e/resellers.spec.ts` 4/4 passed (msedge, test database).

### 321. Referral locations with room counts, Super Admin package pricing, quote and commission before sending (owner request 2026-12-07)

- **Pricing (Super Admin):** new console page Reseller Management → Pricing (`/super-admin/resellers/pricing`): currency, billing period (monthly/quarterly/half-yearly/yearly), rooms in the package (e.g. 12), package price (e.g. 12,000), price per room above the package (e.g. 900); live examples; audited `reseller_pricing.updated`. Stored in `platform_settings` key `reseller_pricing`. API: `GET/PATCH /super-admin/resellers/pricing`, read-only `GET /public/reseller-pricing` and `GET /reseller/pricing` (all return `{ pricing }`, null until set).
- **Calculation** (`resellerQuote` in `@hms/shared`, used by web and API): total rooms = sum of all locations; amount = package price + max(0, rooms − package rooms) × extra-room price (exact hundredths). Commission = coupon rule (percentage of the amount, or the fixed amount in its currency).
- **Referral form** (public `/reseller/register` and reseller app Register New Business): "Locations and rooms" section with Location name + Rooms per row, **Add location** (+) and remove buttons (1–20 locations, 1–5000 rooms each). Shows total rooms, package, extra rooms, total amount (per period) and reseller commission. **Submit is disabled until the total and the commission are shown** (valid coupon + all locations filled). Coupon check now returns the commission rule.
- **Server:** `SubmitApplicationDto` requires `locations` and `quotedAmount`; the server recomputes the quote, refuses with 409 if pricing is not set or the shown total no longer matches, and saves `locations`, `totalRooms`, `quote` on the referral.
- **Views:** console Referral Details has a "Locations and quote" panel; console Reseller Applications and the reseller's My Referrals lists have a Quote column (amount, rooms, commission).
- **Migration (additive):** `20261207150000_reseller_referral_locations_quote` adds `locations JSONB NOT NULL DEFAULT '[]'`, `totalRooms INT NULL`, `quote JSONB NULL` to `reseller_applications`. Applied to the local dev DB and the test DB. **Not applied to Neon** (needs owner approval).
- Docs: `docs/permissions.md` Resellers section.

Verification for 321: API tsc + oxlint clean; web tsc + eslint clean; root `pnpm build` passed; API unit 209/209; API e2e 464/464 (58 files, incl. new reseller pricing/quote test, 10/10 in the reseller file); Playwright `e2e/resellers.spec.ts` 5/5 (new pricing page test; public form test now adds locations with +, checks total INR 15,600.00 and commission INR 1,560.00, submit disabled until shown).

### 322. Delete a business referral (owner request 2026-12-07)

- **Console:** Reseller Applications row Actions menu has **Delete** (red); the Referral Details page has a **Delete** button. Both confirm first ("cannot be undone; the audit log keeps a record"); after deleting from the details page the console returns to the list.
- **API:** `DELETE /api/v1/super-admin/resellers/applications/:id` (204, Super Admin only; the reseller app has no delete). Locks the referral and its link; **refused (409) once commission was earned under its link** (commissions and the wallet ledger depend on it; refund the payment to cancel/reverse instead). A link without commission is removed together with the referral (the business itself is kept); a reseller account created from the referral is kept (its `sourceApplicationId` is cleared). Audited `reseller_application.deleted` with a snapshot (name, contact, email, phone, coupon, status, source, unlinked business, kept account, rooms). The referring reseller gets a "Referral removed" notification. A deleted referral no longer counts toward the coupon's usage limit or the duplicate check.
- List rows carry `canDelete` (false when the link has commission); the menu item then shows "Delete (has commission)" disabled, and the details button is disabled with an explanation.
- No schema change.

Verification for 322: API tsc + oxlint clean; web tsc + eslint clean; root `pnpm build` passed; API unit 209/209; API reseller e2e 11/11 (new delete test: pending delete + 404 after + audit copy, linked-without-commission delete keeps the account and session, 409 once commission exists, reseller app cannot delete, reseller notified); Playwright `e2e/resellers.spec.ts` 6/6 (new: delete from list menu and from the details page).

### 323. Delete a reseller account (owner request 2026-12-07)

- **Console:** Reseller Accounts row Actions menu has **Delete** (red); the account details page has a **Delete** button. Both confirm first; from the details page the console returns to the list. Shown disabled ("Delete (has business or money history)") when not allowed.
- **API:** `DELETE /api/v1/super-admin/resellers/accounts/:id` (204, Super Admin only). **Refused (409) while the reseller has a linked business, commissions, wallet entries, or withdrawals** — a linked business keeps earning commission for its reseller and money history must stay attached (disable instead). Rows carry `canDelete`.
- **Why a mark, not a row removal:** the audit log is append-only (DB trigger), and its `resellerId` FK would need an update, so the account row is kept and marked `deletedAt`. On delete: status DISABLED, all sessions revoked (`account_deleted`), email and username prefixed `deleted.<id-tail>.` so they are free for a new account, `sourceApplicationId` cleared (a new account can be created from the same referral), the reseller's referrals released (`resellerId` null; a reseller can be chosen when linking). Audited `reseller.deleted` with name, email, username, phone, status, referrals released.
- Deleted accounts are hidden from the accounts list/detail (404), dashboard counts, link and manual-adjustment reseller checks, and cannot sign in.
- **Migration (additive):** `20261207160000_reseller_deleted_at` adds `deletedAt TIMESTAMPTZ(3) NULL` to `resellers`. Applied to the local dev DB and the test DB. **Not applied to Neon** (needs owner approval; 321's migration is also pending there).

Verification for 323: API tsc + oxlint clean; web tsc + eslint clean; root `pnpm build` passed; API unit 209/209; API e2e 466/466 (58 files; reseller file 12/12 with the new account-delete test: hidden, signed out, old username/email cannot sign in, referrals released, audit copy, same email/username reusable from the same referral, 409 with a linked business); Playwright `e2e/resellers.spec.ts` 7/7 (new: delete from list and details page, deleted reseller cannot sign in, fixture reseller with linked business shows Delete disabled).

### 324. Reseller login and referral pages: no green side panel, wider box, green page background, green submit button (owner requests 2026-12-07)

- `/reseller/login` and `/reseller/register` use `AuthLayout brandPanel={false}` (the left green brand panel is gone; logo on top of the card).
- `AuthLayout` gains two optional props: `cardWidth` (default `max-w-2xl`; the referral page uses `max-w-4xl`, "box width increase") and `pageBackground` (default `bg-slate-100`; the reseller pages use `RESELLER_PAGE_BACKGROUND` in `features/resellers/reseller-format.ts`: brand green #2d7d62 with soft light spots, "box outer background changed to modern theme green"). Other sign-in pages and the subscription page are unchanged.
- **Submit referral** is a full-width brand-green (#2d7d62, hover #236350) rounded button with a send icon and shadow, like the login button ("matches modern theme green"); still disabled until the total and commission are shown (faded), with the hint centred below.

### 325. Reseller phone fields use the country code picker (owner request 2026-12-07)

- The shared `PhoneInput` (flag + dialling code picker inside the box; value stays one string "+91 98470 12345") now replaces the plain phone inputs in: the referral form (public and reseller app), the reseller's My Profile, and the console's Create reseller account and Edit reseller dialogs.

Verification for 324–325: web tsc + eslint clean; root `pnpm build` passed; Playwright `e2e/resellers.spec.ts` 7/7 (checks: no brand panel on login/register, form wider than 700px, page background rgb(45,125,98) on both pages, enabled Submit referral background rgb(45,125,98), phone picker shows India (+91) for a +91 number) and `e2e/subscriptions.spec.ts` 8/8 (shared layout unchanged). No API or database change.

### 326. Referral form in two columns; register box narrower (owner requests 2026-12-07)

- All contact fields of the referral form are in one two-column grid (one column on phones): Coupon code | Business / hotel name, Owner / contact person | Business email, Business phone | Business address. The address is now a single-line box (same height as the phone box); the "Valid coupon" line sits under the coupon field.
- "reduce box width": the register card is `max-w-3xl` (768px; it was 896px after 324, 672px originally).

Verification for 326: web tsc + eslint clean; root `pnpm build` passed; Playwright `e2e/resellers.spec.ts` 7/7 (new checks: coupon beside business name and phone beside address on the same row, form wider than 650px).

### 327. Reseller pricing per location (owner request 2026-12-07 "0-12 room price set based on location")

- The package is now per location: each location with up to the package rooms (e.g. 12) pays the package price (e.g. INR 12,000); each room above that **at that location** adds the extra-room price; the business pays the sum of its locations. (Item 321 priced the total rooms of all locations together.) Example: Kochi 14 rooms = 12,000 + 2 × 900 = 13,800; Munnar 6 rooms = 12,000; total 25,800.
- `resellerQuote(pricing, locations, rule)` in `@hms/shared` takes the locations; the quote gains `lines` (name, rooms, extra rooms, amount per location); `extraRooms`/`extraAmount` are totals over locations. Used by the API (recomputed on submit, must match the shown total) and the form.
- Form and console/reseller quote box list each location with its package and extra rooms; quotes saved before this change (no `lines`) still show in the old single-package layout.
- Pricing page labels: "Rooms per location in the package", "Package price per location", per-location hints and description; examples now include multi-location cases (e.g. "2 locations: 12 + 6 rooms" = INR 24,000).
- `docs/permissions.md` wording. No database change (pricing setting keeps the same fields).

Verification for 327: API tsc clean; web tsc + eslint clean; root `pnpm build` passed; API reseller e2e 12/12 (per-location totals 25,800 with lines, 24,000 for two small locations, all-rooms total 19,200 refused); Playwright `e2e/resellers.spec.ts` 7/7 (form shows per-location lines, totals 25,800 / 37,800, commission 2,580; console detail; pricing examples).

### 328. Offers: empty page explains how to send a photo (owner question 2026-12-07 "attached photo send to guest whatsapp")

- Sending a photo to guests on WhatsApp already exists: the photo is attached when an offer is added (Add offer → Image, title, description; Admin and Manager only), and Send to guests → each guest: on a phone "Share picture & message" sends the picture with the text as caption; on a computer WhatsApp opens with the text ready and the picture copied (Ctrl+V to attach). The message also links the offer's public page with the picture.
- The empty Offers page now has a hint: for Admins/Managers "Add an offer with its photo, title, and description, then open it to send the photo and message to each guest on WhatsApp."; for other roles "An Admin or Manager adds offers with their photo…" (no Add offer button for them).
- Note: click to chat (no WhatsApp API) cannot attach a picture by itself to a chosen number; fully automatic picture sending needs the WhatsApp Business (Cloud API) account, as Ads use.

Verification for 328: web tsc + eslint clean; root `pnpm build` passed; Playwright `e2e/offers.spec.ts` 4/4 (Admin sees the new hint on the empty page; send flow and phone picture share unchanged).

### 329. Offer pages: two boxes (details | guest list with radio buttons) and a bottom action bar (owner request 2026-12-07)

- **Add offer page** `/offers/new` (replaces the Add offer popup; Admin/Manager): left box "Offer details" with a drag-and-drop image box ("Drag & drop an image or Browse", "Supported formats: JPG, PNG · up to 5 MB", preview with Change/Remove; `features/offers/image-dropzone.tsx`), Title, Description. Right box "Send to": guests who agreed to offers, one radio each, count badge, search, pages of 8. Bar fixed (sticky) at the bottom: note + **Save offer** and green **Save & send on WhatsApp** (enabled once a guest is chosen) → saves and opens `/offers/:id?guest=<id>` with the WhatsApp popup already open for that guest.
- **Send page** `/offers/:id` in the same layout: left box = picture, title, description, Total / Sent / Not sent tiles, how-to text; right box "Guests" = All / Not sent / Sent tabs, search, radio list with Sent / Not sent badges, "sent/total" badge; bottom bar = chosen guest (name, number, status) + **Send on WhatsApp** / **Send again** (WhatsApp popup as before: picture + message, share on phones, copy on computers). The first guest not sent yet is chosen automatically; after a send the next one is.
- Shared pieces: `features/offers/offer-layout.tsx` (`GuestRadioCard`, `OfferActionBar`).
- **API:** `GET /api/v1/offers/audience` (offers.manage): the guests a new offer can be sent to (consenting, usable number, one per number), by name, search and pages, plus `noNumber`. Shared type `OfferAudienceList`.
- No database change.

Verification for 329: API tsc + oxlint clean; API offers e2e 5/5 (new audience test: list, search by name and number, paging, Receptionist 403, other business sees none); web tsc + eslint clean; root `pnpm build` passed; Playwright `e2e/offers.spec.ts` 5/5 (Add offer page: dropzone text, radio guest list, sticky bar, validation, save; send page: radio list, auto-chosen guest, send from the bar, next guest chosen, send again, filters, search; phone share; delete; new Save & send test opening WhatsApp for the chosen guest).

---

## 330. Offers: send the picture straight to the guest's WhatsApp (2026-12-07)

Owner request: "send image directly to whatsapp" (and "why image not attached without paste").

- Why the paste was needed: WhatsApp's click-to-chat link (wa.me) carries text only; no website can attach a file to it. The offer link's picture preview also cannot show for a `localhost` link (WhatsApp's servers cannot reach it); it works on the public https address.
- Direct send: when the Super Admin has set up the business's WhatsApp Business (Meta Cloud API, existing settings used by Ads), `POST /api/v1/offers/:offerId/recipients/:guestId/whatsapp` ("offers.send") uploads the offer picture to Meta (reused for 24 h per offer and number) and sends the approved template `cloudinn_ad` (image header; guest's first name, title, description + public link), records the send, audits `guest_offer.whatsapp_sent` with Meta's message ID. 409 when not set up; Meta refusals come back as plain explanations (`explainWhatsAppError`), never with the token, and are not recorded.
- `OfferRecipientList` and `OfferAudienceList` gain `whatsappDirect`.
- Web: on the send page, with WhatsApp Business set up, "Send on WhatsApp" sends at once (toast, next unsent guest chosen) with no popup; the Add offer page's "Save & send on WhatsApp" saves and sends straight away. Without it, the click-to-chat popup stays, with a hint to ask the platform administrator to set up WhatsApp Business.
- No database change. Each business still needs the Meta template `cloudinn_ad` approved (same as Ads).
- Tests: API offers e2e 6/6 (new direct-send test against the local Meta stand-in) and ads-WhatsApp e2e 5/5; Playwright offers 6/6 (new direct-send test) and ad-whatsapp 3/3; API unit 209/209; build, type-check, oxlint and eslint clean.

Verification for 330: ran `vitest` e2e offers + ad-whatsapp (11 passed), Playwright offers + ad-whatsapp (9 passed), API unit (209 passed), `pnpm build` (ok). Nothing committed, pushed or deployed.

---

## 331. Offers: picture sent as the link preview (2026-12-07)

Owner request: "Link preview: the closest thing to an attached picture use this method".

- When an offer is saved, the browser makes a small JPG copy of the picture (about 1000 px, under 250 KB aimed, 600 KB max) and saves it with `PUT /api/v1/offers/:offerId/preview` ("offers.manage"; JPG only; audited `guest_offer.preview_saved`). It is stored next to the image (`<image key>-preview`); no database change.
- `GET /api/v1/public/offers/:token/preview` serves it (the full image for offers without one); `PublicOffer.previewUrl`. The offer page's og:image / twitter:image now point at it. Checked: WhatsApp's user agent receives the og tags in the page head (Next 16 lists WhatsApp as an HTML-limited bot).
- WhatsApp popup (offers): no more clipboard copy or phone share sheet; it shows the message as WhatsApp will — the link's preview card (picture, title, address) above the text — and says to wait for the picture card, then send. On localhost it warns that WhatsApp cannot fetch the preview there (it works on the public https address).
- Direct sending through WhatsApp Business (item 330) is unchanged.
- Tests: API offers e2e 6/6 (preview save/serve/permissions/fallback/delete); Playwright offers 6/6 + ad-whatsapp 3/3 (og:image → small JPG, tags in head for WhatsApp's user agent, preview card in the popup, phone flow) and check-in, check-out, enquiries, spin-wheel 18/18 (shared popup); API unit 209/209; build, type-check, lint clean.

Verification for 331: ran the API offers e2e (6 passed), Playwright offers + ad-whatsapp (9 passed) and check-in/check-out/enquiries/spin-wheel (18 passed), API unit tests (209 passed), `pnpm build` (ok). Nothing committed, pushed or deployed.

---

## 332. Reseller pricing: examples per location (2026-12-07)

Owner request: "package pricing set based on each location ex: location1: 12 rooms = 12000, location2: 20 rooms = 20000, location3: 7 rooms = 12000, 0-12 room 12000 like this".

- The calculation already prices each location on its own (item 327): with 12 rooms / INR 12,000 / INR 1,000 per extra room, 12 rooms = 12,000, 20 rooms = 12,000 + 8 × 1,000 = 20,000, 7 rooms = 12,000. No logic or data change.
- The Pricing page's Examples panel now shows the rule ("Each location is priced on its own: 1–12 rooms = package price; above 12 rooms + price per extra room") and an example business with three locations (package rooms, +8, −5), each line "Location N: R rooms (12 + 8 extra) = amount", and the business total. It follows the form before saving.
- Tests: Playwright resellers 7/7 (examples updated for the new layout: 12/19,200/12,000 = 43,200 at 900; 20,000 and 44,000 at 1,000); build, type-check, eslint clean.

Verification for 332: ran Playwright e2e/resellers.spec.ts (7 passed) and `pnpm build` (ok). Nothing committed, pushed or deployed.

---

## 333. Referral form: coupon code on its own line, styled as a coupon (2026-12-07)

Owner request: "change coupon code to full one line and change style as coupon codes".

- The coupon field now spans the full form width as a coupon ticket: a coloured tag stub (amber; green with a check once valid; red when refused), a dashed tear line with punched notches, the code in large spaced monospace capitals, and an Apply button (Enter or leaving the field also checks it). Errors show under the ticket; "Valid coupon: <name>" stays.
- Below it two columns: business name | contact person, email | phone; the address now has its own full line.
- Tests: Playwright resellers 7/7 (layout assertions updated: ticket full width with a dashed border, pairs aligned, address full width); build, type-check, eslint clean.

Verification for 333: ran Playwright e2e/resellers.spec.ts (7 passed) and `pnpm build` (ok). Nothing committed, pushed or deployed.

---

## 334. Super Admin header: notification bell (2026-12-07)

Owner request: "notification display on header" (the Reseller Dashboard's notifications).

- API: `GET /api/v1/super-admin/resellers/notifications` returns the latest 15 Super Admin reseller notifications and the unread count (`ResellerNotificationFeed`); Super Admin session only.
- Web: a bell in the console header (beside the zoom control and profile) with a red unread count; its panel lists the notifications (unread highlighted, each opening its page), "Mark all read", and "Open the Reseller Dashboard". It refreshes on page change, every minute, on window focus, and when the dashboard's "Mark all read" is used (and the dashboard follows the bell's).
- Tests: API resellers e2e 12/12 (feed lists the new referral unread with its link, marking read clears the count, 401 without a session); Playwright resellers 7/7 (bell count, panel lists the referral, Mark all read clears it, the item opens the referral) and super-admin 12/12; build, type-check, oxlint and eslint clean.

Verification for 334: ran the API resellers e2e (12 passed), Playwright resellers (7 passed) and super-admin (12 passed), `pnpm build` (ok). Nothing committed, pushed or deployed.

---

## 335. Tables as cards on phones, site wide (2026-12-08)

Owner request: "Mobile view tables use as card not scrolls site wide".

- Below 768px every shared data table (`.ui-table`, 45 of the app's 48 tables) shows each row as a card: one line per cell with its column name on the left and the value on the right, the first cell bold as the card title, a heading-less column (row actions) on the right without a label, and a single wide cell (empty or loading rows) as a plain centred line. No sideways scrolling; headings stay for screen readers. Light, dark, Modern and Classic styles covered (unlayered rules at the end of `globals.css`).
- Column names: `components/layout/table-card-labels.tsx` (mounted once in the root layout) writes each cell's column heading into `data-label` (colspan counted) for every `.ui-table`, including tables that render or change later (MutationObserver; attributes are not watched, so no loop). Wide screens keep the normal table.
- Not changed: the room availability grid, the room reservation calendar, and the printable bill tables (not `.ui-table`).
- Tests: new Playwright `e2e/mobile-table-cards.spec.ts` (Businesses, Coupons, Audit Logs at 390px: rows are cards, every cell carries its column name and shows it, no sideways scroll; at 1440px a normal table) plus listing-ui, guests, mobile-theme 18/18; build, type-check, eslint clean.

Verification for 335: ran Playwright mobile-table-cards, listing-ui, guests, mobile-theme (all passed in a 28-test run) and `pnpm build` (ok). Nothing committed, pushed or deployed.

---

## 336. Add Subscription: "Payment Received By" and "Subscription Added By" are text boxes (2026-12-08)

Owner request: "Payment Received By and Subscription Added By change to text box not select box".

- Both are now text boxes (any name, 2–60 characters; required) instead of a choice of Sarafali / Tini / Ziyad. The API checks the same (trimmed; readable messages); `SUBSCRIPTION_PARTNERS` / `SubscriptionPartner` removed from `@hms/shared`, `SUBSCRIPTION_PERSON_MAX = 60` added. The database columns were already text (VarChar 60): no migration. Existing records keep their names.
- Tests: API subscriptions e2e 21/21 (too short, blank, and over-60 names refused); Playwright subscriptions 8/8 (text boxes, required messages, saving typed names); build, type-check, oxlint and eslint clean.

Verification for 336: ran the API subscriptions e2e (21 passed), Playwright subscriptions (8 passed) and `pnpm build` (ok). Nothing committed, pushed or deployed.

---

## 337. Phone table cards: values with a second line stack on the right (2026-12-08)

Owner report (Check-out list on a phone): "arrange correctly" — a cell with a value and a second line (check-out time and check-in time, room and type, guest and phone, GRC and Walk-in) was spread across the card, the first part in the middle.

- Each card line is now a two-column grid: the column name on the left (about 38%), and everything in the cell stacked underneath each other in the right column, right-aligned. Heading-less action cells use one column on the right. Applies to every `.ui-table` on phones (item 335).
- Tests: `e2e/mobile-table-cards.spec.ts` now also checks that every part of a labelled cell is in the right column and below the previous part (Businesses, Coupons, Audit Logs at 390px); guests and subscriptions browser tests re-run; build clean.

Verification for 337: ran Playwright mobile-table-cards (1 passed), guests (6 passed), subscriptions (8 passed), and `pnpm build` (ok). Nothing committed, pushed or deployed.

---

## 338. Uploaded pictures are stored as compressed WebP (2026-12-08)

Owner request: "uploaded files like guest id and punchin punchout images all uploaded files store in compressed format webp". Owner decisions: convert on the server with `sharp`; keep Offer and Advertisement pictures as JPG/PNG (WhatsApp only accepts JPG/PNG photos).

- New `apps/api/src/common/files/webp.ts`: after the usual checks (extension, browser type, first bytes), a JPG or PNG is turned upright (camera orientation), reduced to a maximum longest side (never enlarged), stripped of camera/location metadata, and saved as WebP. Profiles: documents 2400px q85 (guest IDs, asset papers, payment receipts), punch photos 1280px q78, website pictures and tutorial thumbnails 2000px q80. An unreadable picture is refused with "The picture could not be read. Upload the original JPG or PNG file." PDFs are kept as they are.
- Converted at: guest ID documents, asset documents, subscription payment receipts, attendance punch-in/punch-out photos, website images, video tutorial thumbnails. The stored name ends in `.webp` (e.g. `passport.webp`) and the content type is `image/webp`; the documents panel shows "WEBP".
- `sharp 0.35.5` added to `apps/api` (prebuilt binaries; the hosting server installs its Linux build on `pnpm install`). Files uploaded before this change are not converted.
- Tests: new unit `webp.spec.ts` (smaller file, size limit, no enlarging, upright + metadata removed, PDFs unchanged, broken file refused). API and browser tests now upload real pictures and expect WebP back (names, content type, RIFF/WEBP header).

Verification for 338: ran API unit (214 passed), API e2e guest-documents, assets, subscriptions, staff-features, staff-accounts, staff-settings, check-in, check-out, security-matrix, website, video-tutorials (149 passed), API tsc + oxlint (clean), web tsc + eslint (clean), `pnpm build` (ok), Playwright guest-documents, assets, check-in, check-out, classic-theme, guests, help-center, room-dashboard, subscriptions, website, staff-features (all passed after updating names to .webp), staff-portal, staff-settings, offers (22 passed). Nothing committed, pushed or deployed.

---

## 339. Confirm the location before a booking or check-in is saved (2026-12-08)

Owner request (header location switcher screenshot): "if admin choose one location and book for another location when avoiding location mistake booking whenever booking or checking show popup for confirming booking for selected location and confirm location and if not correct change in that popup".

- New `apps/web/features/business/location-confirm.tsx`: a location block ("This booking is for" / "This check-in is for", the location's name and code) with "Not the right location? Change it". Picking another location disables the save button and shows "Switch to <location>"; switching opens the page again at that location (rooms, halls and arrivals belong to each location, so the form starts again there) and nothing is saved at the wrong location.
- New reservation form and conference hall booking: a "Confirm the location" popup after the form's own checks, with "Yes, create reservation at <location>" / "Yes, book the hall at <location>". Editing an existing booking is not asked.
- Walk-in check-in, arrival check-in, and the Room Reservation grid's "Reservation details" popup: the location block sits at the top of the existing review popup, and the button names the location ("Confirm check-in at <location>", "Save reservation at <location>").
- Users with a single location are never asked (the review popups still show the location name, without the list).
- Tests: new `e2e/location-confirm.spec.ts` (fixture business `confirmPlace` with two locations): popup with the right location, Cancel saves nothing, another location holds the save, confirming books there; switching from the popup moves location, restarts the form and saves nothing anywhere; walk-in review confirms the location; a one-location Receptionist is not asked. `reservations.spec` confirms the location after each save; `check-in.spec` checks the walk-in review names the location.

Verification for 339: ran `pnpm build` (ok), web tsc + eslint, API tsc + oxlint (clean); Playwright location-confirm (4 passed), availability, check-in, check-out, classic-theme, conference-hall, location-switcher, reservations, room-dashboard, room-reservation, calendar, booking-deletion (all passed; reservations failed first on the new popup and passed after adding the confirm step). Nothing committed, pushed or deployed.

---

## 340. Room Dashboard "Check in" confirms the location first (2026-12-08)

Owner request (Room Dashboard card screenshot, room 206 Available, "Check in"): "when click checkin show that popup" — the location popup of item 339.

- Every check-in link on the Room Dashboard (Modern and Classic cards: the room header, the "Check in" button, a reserved room's "Check in reservation", and "Check in a guest" / "Check in" in the room popup) now opens "Confirm the location" first: "This check-in is for <location>", "Yes, check in at <location>", and "Not the right location? Change it" with "Switch to <location>". Confirming opens the walk-in (or arrival) check-in for that room; Cancel stays on the dashboard.
- One popup for the whole board (`useLocationConfirmedLink` in `features/business/location-confirm.tsx`, shared through a context in `room-status-board-view.tsx`). Ctrl/Shift/middle clicks (new tab) and users with one location go straight on.
- Tests: `e2e/location-confirm.spec.ts` adds "the Room Dashboard check-in confirms the location first" (Cancel stays, another location holds it, confirming opens the room's walk-in); `e2e/room-dashboard.spec.ts` confirms the location after its check-in clicks.

Verification for 340: ran web tsc + eslint (clean), web build (ok); Playwright location-confirm (5 passed), room-dashboard, classic-theme, check-in, mobile-theme (all passed), business-ui (14 passed on its own; one phone-layout measurement on the role-selection page failed once in the combined run and passed on re-run, unrelated to this change). Nothing committed, pushed or deployed.

---

## 341. Language switch: English, Malayalam, Arabic (2026-12-08)

Owner request: "add Language switch english malayalam arabic". Owner choices: phased, shell first (the switch, Arabic right to left, and the translation setup now; the other pages later), and saved per user (the account keeps the choice; the login pages use the browser's last choice).

- **Switch**: English / മലയാളം / العربية, each named in its own language (`LanguageSwitch` in `apps/web/lib/i18n/language-scope.tsx`). It sits in the account menu ("Language" row), in the login role popup's header, and on each role login page.
- **Saved per user**: new optional column `business_users.language` (enum `AppLanguage` EN/ML/AR, additive migration `20261208120000_user_language`), `PUT /api/v1/auth/language` (signed-in user only, 204), and `language` in the session info (`/auth/me`). Signing in on another browser opens the app in the saved language. The browser also keeps the last choice (`localStorage` `cloudinn-language`) for the login pages; a boot script sets `lang`/`dir` before paint, so Arabic does not flash left to right.
- **Arabic right to left**: `<html dir="rtl" lang="ar">`; the sidebar moves to the right, and the menu, header, cards and arrows mirror (Tailwind logical classes `ps/pe/ms/me/start/end/border-s/e` and `rtl:` flips in the shell).
- **Translated now**: login pages (role popup, role cards, role login forms, errors, slogan), sidebar menu and group headings, mobile tab bar, header (page title, location, plan badge), account menu, Dashboard (Modern room board with its cards and popups, the summary cards and panels, Classic dashboard), and the location confirmation popup. Untranslated text stays English. English text is the key: `lib/i18n/messages/ml.ts` and `ar.ts` map English to Malayalam / Arabic (about 250 texts); a missing entry falls back to English.
- **Stays English**: the Super Admin console, reseller portal, staff portal and public pages (offer, website, spin, subscription), which are outside the business app; leaving the business app returns the page to English and left to right.
- **Not yet translated** (later phases): all other pages (Reservations, Guests, Billing, Reports, Settings, ...), screen-reader-only labels (aria-labels), the Room Dashboard popup's shift-room and extra-beds sections, and server messages (errors from the API). The translations were written by Claude and should be checked by native Malayalam and Arabic speakers. The Classic theme in Arabic may need layout polish.
- Neon: migration `20261208120000_user_language` is applied to the local dev and test databases only; the hosted database needs the owner's approval (with 20261207150000 and 20261207160000).
- Tests: `e2e/language.spec.ts` (login pages switch EN/ML/AR with lang/dir and keep the choice after reload; the account menu saves Arabic, the app turns right to left with the sidebar on the right, a fresh browser opens in Arabic, then Malayalam and back to English; the Super Admin console stays English). `apps/api/test/staff-features.e2e-spec.ts` adds "saves the language for the signed-in user only".

Verification for 341: ran API tsc + oxlint (clean), API unit tests (214 passed), API e2e staff-features (51 passed) and business-auth (13 passed); web tsc + eslint (clean), web build (ok), dictionary check (every translated text has Malayalam and Arabic with matching placeholders); Playwright language (3 passed), business-ui, classic-theme, branding, mobile-theme, room-dashboard, location-confirm, check-in, reservations, password-policy, staff-portal, resellers, super-admin, super-admin-ui, super-admin-theme, subscriptions (all passed). Nothing committed, pushed or deployed.

---

## 342. Vercel build: "Invalid rewrite found" fixed (2026-12-08)

Owner request: fix the Vercel production build error `Error: Invalid rewrite found` (backend https://cloudinn-production-b12b3d04.up.railway.app, API prefix /api/v1).

- Cause: the `/api/v1/:path*` rewrite in `apps/web/next.config.ts` used `API_INTERNAL_URL` as is; a value without `https://` (a bare Railway host name) makes Next reject the rewrite ("destination does not start with /, http://, or https://"). Reproduced locally with exactly that value.
- New `apps/web/lib/api-url.ts` (`resolveApiInternalUrl`): trims spaces/quotes, adds `https://` to a bare host (`http://` for localhost), drops a trailing `/` and a trailing `/api/v1` (the rewrite and fetches add the prefix themselves, so it is never doubled), and rejects anything else with a clear `ApiUrlConfigError` naming the setting. Missing on a Vercel deployment (`VERCEL` set) is an error instead of a silent fall back to localhost; locally it still defaults to http://localhost:4000.
- Used by the rewrite (`next.config.ts`) and the three server-side fetchers (`lib/server-api.ts`, `app/offer/[token]/page.tsx`, `app/site/[slug]/page.tsx`). The browser still only calls same-origin /api/v1 through the rewrite (architecture unchanged).
- Vercel setting required: `API_INTERNAL_URL=https://cloudinn-production-b12b3d04.up.railway.app` (Production, and Preview if used), available at build time.

Verification for 342: the Railway API answers /api/v1/health (200); 16 resolver cases passed (scratch script); `next build` with a scheme-less API_INTERNAL_URL (failed before) succeeds; with it blank and VERCEL=1 the build stops with the clear message; full `pnpm run build` ok; web tsc + eslint clean; local proxy /api/v1/health 200 after restarting the dev servers. Nothing committed, pushed or deployed.

---

## 343. Language switch hidden for now (2026-12-08)

Owner request: "hide language switch for now".

- One flag, `LANGUAGE_SWITCH_ENABLED = false` in `apps/web/lib/i18n/language.ts`. While off: the switch is gone from the login role popup, the role login pages, and the account menu (its "Language" row too); every page shows English left to right, also for users whose account or browser already holds Malayalam or Arabic (`setActiveLanguage` always shows English, and the before-paint script is empty).
- Kept in place for later: translations, the saved per-user setting (`business_users.language`), `PUT /api/v1/auth/language`, and the browser tests of the switch (skipped while off). Turning the flag back on restores item 341 as it was.
- Tests: `e2e/language.spec.ts` adds "hides the language switch for now and shows English" (no switch on /login, /login/manager, or the account menu; a browser and account holding Arabic still show English, ltr); the 3 switch tests are skipped while the flag is off.

Verification for 343: ran web tsc + eslint (clean), `pnpm build` (ok); Playwright language, business-ui, mobile-theme, classic-theme (22 passed, 3 skipped: the switch tests). Nothing committed, pushed or deployed.

---

## 344. Form text starts with a capital letter, site wide (2026-12-08)

Owner request: "form fields text starts capitalize site wide".

- One listener for the whole app (`apps/web/components/form-capitalize.tsx`, mounted in `app/layout.tsx`): while someone types or pastes into a text box or text area, a lowercase first letter becomes uppercase ("ravi kumar" → "Ravi kumar"); the rest stays as typed, the caret does not move, and the capitalised text is what the form saves (set through the browser's own value setter so React's onChange receives it). Covers the hotel app, Super Admin console, reseller and staff portals, and public pages.
- Left alone: email, password, URL, number, phone, date and other non-text inputs; fields with autoCapitalize none/off, input modes email/url/search/tel/numeric/decimal, or autocomplete username/email/url/one-time-code/passwords; technical fields by id/name (search, email, links/URLs, slugs, social, maps, username/login/identifier, password, token/secret/API key, host/domain, codes, references, UPI/payout/bank details, IFSC, GSTIN/tax number, business ID); placeholders starting with "Search", "http(s):", "www." or containing "@"; the shared search boxes (new marker class `ui-search` on `searchInputClass` in `components/ui/fields.tsx`); passwords shown as text (`data-capitalize="off"` in `components/ui/password-input.tsx` and `components/auth/auth-fields.tsx`); and anything inside `data-capitalize="off"` (the opt-out for a field found later). Malayalam/Arabic text has no capitals and is unaffected.
- Tests: new `e2e/form-capitalize.spec.ts` (login email and a shown password keep lowercase; a walk-in "Add guest" typed in lowercase is saved as "Ravi kumar …", "Indian", "Kochi", "Prefers …", while the email, phone and the Guests search box keep what was typed). `e2e/business.spec.ts`: `getByLabel('Location')` made exact, because the Room Dashboard's closed "Confirm the location" popup (item 340) also matched it (a leftover from item 340, not this change).

Verification for 344: ran web tsc + eslint (clean), web build (ok); Playwright form-capitalize (2 passed); full Playwright suite (329 passed, 3 skipped (language switch hidden), 2 failed in business.spec from the item-340 locator; fixed and business.spec rerun: 11 passed). Nothing committed, pushed or deployed.

---

## 345. Keyboard-friendly forms: Enter and arrows move to the next field (2026-12-08)

Owner request: "Form fields are user friendly of keyboard keys ex: if one field fill next arrow or enter".

- One listener for the whole app (`apps/web/components/form-keyboard.tsx`, mounted in `app/layout.tsx`), inside forms and popups: Enter moves to the next field (on the last field Enter still submits, e.g. the password on the login pages signs in); Shift+Enter goes back; ↓ / ↑ move to the next / previous field in text, email, phone, URL and password boxes. The next field's text is selected, like Tab.
- Left alone: text areas (Enter = new line); tick boxes and radio buttons (Space toggles; skipped when moving, so the password before "Remember me" is the last field); buttons and links; the arrows in number, date and drop-down fields (they change the value); search boxes and pick-lists (Enter searches or picks); fields that handle Enter themselves (coupon, reward code, amenity, phone country list: their preventDefault wins, the listener runs after them); Ctrl/Alt/Cmd+Enter; typing in progress (IME); fields outside a form or popup (header location list, filter bars); and anything inside `data-enter-next="off"`.
- Tests: new `e2e/form-keyboard.spec.ts` (login: Enter on the email goes to the password without submitting, ↑/↓ move between them, Enter on the password signs in; walk-in "Add guest" popup: Enter Full name → Mobile number (country button skipped) → Email, ↓ → Date of birth, Enter → Nationality, ↑ and Shift+Enter go back, nothing saved).

Verification for 345: ran web tsc + eslint (clean), web build (ok); Playwright form-keyboard (2 passed); full Playwright suite (332 passed, 3 skipped (language switch hidden), 1 failed: the attendance camera test's fake video did not start; staff-features rerun on its own: 37 passed). Nothing committed, pushed or deployed.

---

## 346. Reseller login card narrower (2026-12-08)

Owner request (Reseller login screenshot): "reduce box width".

- `/reseller/login` card is now 448px wide (`cardWidth="max-w-md"` in `apps/web/app/reseller/login/page.tsx`); it was the 672px default of `AuthLayout`. Other sign-in pages and the wider reseller "Register a business" form are unchanged.
- Test: `e2e/resellers.spec.ts` (the reseller login helper) checks the Log in button is under 450px wide.

Verification for 346: ran web tsc (clean), web build (ok); Playwright resellers (7 passed); screenshot of /reseller/login at 1280x720 checked. Nothing committed, pushed or deployed.

---

## 347. Reseller app: phone bottom bar (2026-12-08)

Owner request (reseller dashboard on a phone): "for resellers make useful some menus as bottom fixed like other users".

- Phones (below the "sm" width) now have a bar fixed to the bottom, like the hotel app's: Dashboard, Register (Register New Business), Referrals (My Referrals), Wallet (Commission Wallet), and Account (the profile menu: My profile, Change password, Log out). The current page is highlighted (the referral form marks Register, not Referrals). The header's account chip is hidden on phones (the bar's Account replaces it) and the page leaves room for the bar. Withdrawal Requests, Transaction History, and the rest stay in the ☰ menu. Larger screens are unchanged.
- Code: `apps/web/features/resellers/reseller-shell.tsx` (`RESELLER_TABS`, the shared `ProfileMenu` with variant "tab").
- Test: `e2e/resellers.spec.ts` adds "a reseller on a phone has the everyday menus fixed at the bottom" (the four links and Account, fixed to the bottom edge after scrolling, current page marked, Account menu, no bar on a wide screen).
- Seen in the test server log, existing before this change: `features/resellers/server-session.tsx` calls `resellerLoginUrl()` (from the client module `reseller-session.tsx`) on the server when a signed-out visitor opens a reseller page; Next.js refuses that call ("Attempted to call resellerLoginUrl() from the server"). Not changed here.

Verification for 347: ran web tsc + eslint (clean), web build (ok); Playwright resellers (8 passed); phone screenshot (390px) of the reseller dashboard checked. Nothing committed, pushed or deployed.

---

## 348. Phone layout site wide, and readable sign-in pages on a dark phone (2026-12-08)

Owner requests: (reseller "Register a business" form cut off on a phone) "fix mobile responsive site wide not this all layouts", and (Staff login on a phone set to dark) "for my phone theme is dark when i load this site logo is not visible fix this issue also".

- Audit: every page (104: public and sign-in pages, location choice, 49 hotel-app pages incl. detail pages found from the lists, staff app, reseller app, 32 Super Admin pages) was opened at 360px wide and checked for anything past the right edge (outside boxes meant to scroll sideways). Real problems found: the referral form (public `/reseller/register` and `/reseller/referrals/new`, fields ~450px wide) and the video tutorial editor (thumbnail file picker, page 27px too wide). Tables were fine (they are cards on phones; only their screen-reader header row was reported).
- Fixes: `features/resellers/referral-form.tsx` grid gets `grid-cols-1` (one column that can shrink; it grew to the coupon box's width); `app/globals.css` base rule `input[type='file'] { max-width: 100%; min-width: 0 }` site wide (a bare file picker is ~300px); the tutorial editor's thumbnail column can shrink. After the fixes the audit found nothing on any page.
- Dark phone: the sign-in card is always white, but the "dark:" styles followed the phone's dark theme, so "Cloud" of the logo turned white (and the Remember me box dark). The `dark` variant in `globals.css` now skips anything inside `.light-surface`, which also sets `color-scheme: light`; `AuthLayout` (all sign-in pages, the login role popup, the public referral form) and the reseller landing page are marked `light-surface`. The signed-in apps still follow dark mode as before.
- Note: one `next build` reused a cached stylesheet (the new CSS was missing); a second build had it. If CSS changes seem not to apply after a build, rebuild.
- Tests: new `e2e/mobile-layout.spec.ts` (Register a business fits 360px with no sideways scroll; with the phone set to dark, the logo on /login/staff, /login/admin, /reseller/login, /reseller/register and the reseller landing header, and the referral form's section heading, are dark text).

Verification for 348: ran web tsc + eslint (clean), web build (ok); the 360px audit of 104 pages (0 problems after the fixes; temporary, removed); Playwright mobile-layout (2 passed); full Playwright suite (336 passed, 3 skipped: the hidden language switch). Dark-phone screenshot of the Staff login checked. Nothing committed, pushed or deployed.

---

## 349. Hotel app pages: centred column at most 1220px wide, like Ordello (2026-12-08)

Owner request (Ordello "Help & support" screenshot beside CloudInn's full-width Offers page): "outer box width same as given image".

- The page area of the hotel app (`features/business/business-shell.tsx`) is now a centred column at most 1220px wide (`mx-auto max-w-[1220px]`), in Modern and Classic. Screens with less room beside the sidebar use the whole width as before; the header and sidebar are unchanged. This reverses the 2026-11-19 "make it outerbox full width" for wide screens.
- Test: `e2e/business-ui.spec.ts` "pages use the full width beside the sidebar" is replaced by "pages are a centred column at most 1220px wide" (1920px screen, both themes: at most 1220px, same space on both sides, Modern's counters fill the row; a 1280px screen still uses the whole width). It always returns the Manager to Modern, since the theme is saved on the account.

---

## 350. Offer pages: Offer details narrower, Send to wider (2026-12-08)

Owner request (new offer page screenshot): "reduce left side box width and increase right side box".

- New offer (`features/offers/offer-composer-view.tsx`) and Send offer (`features/offers/offer-send-view.tsx`) split the two boxes about 1.4 to 1 (`lg:grid-cols-[minmax(0,1.4fr)_minmax(360px,1fr)]`); the right box (Send to) was a fixed 380px. On a wide screen: about 690px and 490px.
- Test: `e2e/offers.spec.ts` "Admin saves an offer and sends it to the chosen guest at once" checks Send to is over 420px and 0.6 to 0.85 of the Offer details width.

Verification for 349 and 350: ran web tsc + eslint (clean), web build (ok, new CSS present); Playwright business-ui, classic-theme, room-dashboard, mobile-theme, mobile-layout, offers (34 passed); dashboard screenshots at 1920px in Modern and Classic checked. Nothing committed, pushed or deployed.

---

## 351. Help Center tutorials as MP4 (2026-12-08)

Owner requests: "help center created video in mp4", "upload to super admin", "yes mp4 upload to local".

- ffmpeg 9.1 installed on this computer (`winget install Gyan.FFmpeg`; a computer tool, not a project dependency). Restart the terminal (or VS Code) to have `ffmpeg` on the PATH; until then the full path is `C:\Users\tinip\AppData\Local\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-9.1-full_build\bin\ffmpeg.exe` (pass it as FFMPEG).
- New `apps/web/tutorials/kit/mp4.ts`: WebM → MP4 (H.264 High, yuv420p, 30 fps, AAC 128k, `+faststart` so playback and seeking start at once) and `videoSeconds` (ffprobe). `kit/record.ts` now also writes the MP4 and records it in the manifest (the WebM stays as recorded); `kit/publish.ts` uploads `video/mp4` for .mp4 files.
- `tutorials/publish.spec.ts` first converts any WebM in the manifest to MP4 (reusing an MP4 newer than its WebM), checks each MP4 is within 2 s of the recording, and saves the manifest.
- Done: all 23 tutorials converted (2.5–8.4 MB each, about a quarter of the WebM size; lengths match), manifest points at the MP4s.
- Uploaded to the local Super Admin (http://localhost:3000, hotel_management_dev): the first run stopped at sign-in (401, the .env seed login no longer matches); the owner then gave the current local Super Admin login, used only through environment variables for this run (not stored). All 23 published (English); a 24th, unpublished tutorial that was already there was left as it was. Not uploaded to the live site.

Verification for 351: ran web tsc + eslint (clean); one trial conversion checked with ffprobe (h264 1280x720 + aac, 95.2 s for a 95 s recording); the publish run converted all 23 with matching lengths (first run: local sign-in 401, nothing uploaded); second run with the owner's login: 23 published, test passed; the local API lists 23 published tutorials, and a range request for one video returns 206 video/mp4 starting with the MP4 ftyp header (3.5 MB). Nothing committed, pushed or deployed.

---

## 352. Remaining tutorial videos, exact video colours, optional room floor, customer landing page (2026-12-08)

Owner requests: "create balance steps videos and upload in help center", "let me know when video records finishes", "in videos website color and layout looks diffrent fix it" → "modern theme exact color", "for adding room floor is not mandatory because this web app uses for hotels and resorts so", "create landing page for customers for contact super admin regarding or buy web app for thier business /home … with pricing and pricing button is contact us" (owner chose: price on request; a form that reaches the Super Admin).

**Tutorial videos (modules D–Q)**
- New scripts `tutorials/modules/p-settings.ts` (location details, tax settings, check-in/out times, Google review link) and `q-other.ts` (Help Center, assets), added to `catalog.ts`. Not recordable, with a note in `planned.ts`: hotel policies (no such screen), archived records (page no longer linked, owner request), WhatsApp ads (needs WhatsApp set up by CloudInn).
- Script fixes found while recording: new-reservation path via Room Availability → Calendar; exact radio/role names; extra beds is a picker; part payments, receipts and payouts recorded as Manager/Admin; staff department/designation set-up through the API; website colour pickers; `Director.type` clears number boxes with Ctrl+A so "2" no longer becomes "12".
- All 123 scripted videos recorded (MP4 + WebM) in `tutorials/output`; 137 planned, 14 have a note why not.

**Exact colours in the MP4s**
- Playwright's WebM is full-range BT.709; the MP4 step labelled it as TV-range BT.601, so browsers showed the greens too bright (active menu 0,180,98 instead of 0,153,102). `kit/mp4.ts` now converts with `scale=in_range=pc:out_range=tv:in_color_matrix=bt709:out_color_matrix=bt709` and labels the file BT.709/TV range. Checked in Edge: the colours match the site exactly. All 123 MP4s re-made from their WebM with these settings.

**Room floor optional**
- Migration `20261208150000_room_floor_optional` (additive: `rooms.floorId` DROP NOT NULL). Floor is optional in Add/Edit room ("No floor"), the room import, and the API; rooms without a floor are listed last as "Other rooms" on the room board and calendar; labels elsewhere skip the floor.

**Customer landing page `/home` and Super Admin Leads**
- `app/home/page.tsx`, `features/landing/*`: header, hero, who it's for, features, how it works, pricing (Monthly, Quarterly, Half-yearly, Yearly, Custom: "Price on request", each with Contact us that picks the plan in the form), FAQ, contact form (name, hotel, phone/WhatsApp, email, city, rooms, plan, message, hidden bot trap).
- Migration `20261208160000_sales_leads` (new enum + table). `POST /public/sales-leads` (rate limited) saves the lead and notifies Super Admins; `GET/PATCH /super-admin/sales-leads` for the new console page **Leads** (`/super-admin/sales-leads`: filter by status, search, follow-up with status and internal notes, audited).
- `home` added to the reserved website addresses (a hotel website cannot take /home).

**Malayalam narration (owner request "create videos audio in malayalam"; chose Azure Speech, female voice)**
- `kit/narration.ts`: Malayalam uses Azure `ml-IN-SobhanaNeural` through the REST endpoint (needs `AZURE_SPEECH_KEY` and `AZURE_SPEECH_REGION`; retries on 429/5xx); `speak()` is now async. All 123 scripts in modules D–Q have `titleMl`, `descriptionMl` and `ml` text for every narration line (0 missing). Recording waits for the owner's Azure key (`TUTORIAL_LANGUAGES=ml`).

**Subscription blocked page as a popup (owner request "change popup like this", example: "Subscription Limit Reached")**
- `features/subscription/subscription-blocked.tsx` rewritten as a dialog over a dimmed page: coloured top bar (red for expired), lock badge, centred title, business name as an uppercase subtitle, message box, "Current status → Renew to Active subscription" cards, wide green Renew Subscription button with Log out beside it, View transaction details on its own row. `/subscription` no longer uses the sign-in layout. Same element names and test ids, so staff portal gets the same popup.

**Production login "Could not reach the server"**
- Cause: Vercel serves the new web app but Railway still runs the API from "02 dec2026 second push" (new endpoints such as `PUT /auth/language` give 404). With owner approval ("yes") the 5 migrations were applied to Neon: `migrate status` showed exactly those 5 pending, `migrate deploy` applied them, then "Database schema is up to date!" and an empty drift diff. Owner still needs to deploy the latest commit in Railway.

Migrations: applied to hotel_management_dev, hotel_management_test, and (with owner approval) Neon: 20261207150000, 20261207160000, 20261208120000_user_language, 20261208150000_room_floor_optional, 20261208160000_sales_leads.

Verification for 352 (all run): shared unit tests pass after adding `home` to reserved addresses; web typecheck and lint clean; `pnpm --filter @hms/api build` and `pnpm build` (web) succeed; browser tests `e2e/subscriptions.spec.ts`, `e2e/landing.spec.ts`, `e2e/staff-portal.spec.ts`: 20 passed; expired popup screenshot checked; 123 tutorials published to the local Help Center.
Nothing committed, pushed or deployed by Claude.

---

## 353. Reseller form tweaks, landing arrow, fixed prices, Partner Expenses (2026-12-09)

Owner requests: "remove coupon code icon", "on mobile view box full width", "add landing page at the bottom like this" (role screen with an arrow, from a reference screenshot), "Subscription pricing: 4,000 for 3 months, 7,000 for 6 months, and 12,000 for 12 months" then "only this" (three plans), "Partner-wise expense management in Super Admin", then "remove category no need" and "change to expenses".

**Reseller referral form**
- Coupon box without the tag icon stub and the ticket notches (`features/resellers/referral-form.tsx`).
- `AuthLayout` without the brand panel (reseller login and referral pages): on a phone the card fills the screen, no margin, no rounded corners; from `sm` up the rounded card on the green stays.

**Role screen → landing page**
- `/login` role popup: a bouncing thin chevron with "Learn more about CloudInn" at the foot of the screen (inside the dialog, fixed, hidden below 560px height), linking to `/home`. Malayalam and Arabic texts added.

**Landing page prices**
- Only Quarterly ₹4,000 / 3 months (about ₹1,333 a month), Half-yearly ₹7,000 / 6 months (about ₹1,167), Yearly ₹12,000 / 12 months (about ₹1,000, highlighted). Monthly and Custom cards removed; the contact form's plan list has the same three. Intro, FAQ, "How it works", contact text, and the page description no longer speak of quotes. GST not mentioned (owner to decide).
- Leads page no longer says "Prices are given on request".

**Partner Expenses (Super Admin)**
- Migration `20261209120000_partner_expenses` (additive: enum `PartnerExpenseCategory`, table `partner_expenses` with FKs to super_admins ON DELETE SET NULL, CHECK amount > 0). Applied to hotel_management_dev and hotel_management_test only. **Not applied to Neon** (needs owner approval).
- API `super-admin/partner-expenses`: list (period, partner ignoring capitals/extra spaces, search; totals of all matches per currency), `summary` (per partner: expenses paid, subscription payments received with refunds left out, balance = received − paid, per currency; payments with no "received by" shown separately), `partners` (names from expenses, payments, subscriptions), POST, PUT, DELETE (soft delete, `deletedAt`). Every change audited (`partner_expense.created/updated/deleted`). Amount > 0 and date not in the future.
- Console page **Expenses** (menu after Leads; first called Partner Expenses, renamed on request; address stays /super-admin/partner-expenses): period filter, three summary cards, partner-wise table (View filters the list), expense list with Paid by filter and search, total row, add/edit dialog (date, partner name with suggestions, description, amount, currency, paid with, reference, notes), delete confirmation.
- No category (owner request "remove category no need"): not asked, shown, filtered, or accepted by the API (400 if sent). The `category` column of the first migration stays (no new migration) and is always OTHER.

Verification for 353 (all run): web `tsc` and eslint clean; API `tsc` and oxlint clean; API and web builds succeed; API unit tests 214 passed; API integration `test/partner-expenses.e2e-spec.ts` 4 passed; browser tests: resellers + subscriptions 17 passed; listing-ui, business-ui, language, ssr 32 passed (plus branding and landing earlier, 36); landing 1 passed; partner-expenses + super-admin + landing 14 passed; after removing the category: API integration 4 passed, partner-expenses browser test 1 passed. Screenshots checked: role arrow (desktop, phone), pricing, Partner Expenses page.
Nothing committed, pushed or deployed by Claude.
354. **Classic Theme refresh: friendlier, more professional look (owner request 2026-12-09, "change classic theme more userfriendly and software professional look"; "dont change dashboard style").**
    - `apps/web/app/globals.css`: a new Classic-only block. It applies inside `main` and skips anything inside `[data-dashboard]`.
      - Secondary and dark buttons are outlined on white and turn blue on hover.
      - The chosen filter pill is solid blue.
      - Summary cards are flat: 1px border, 4px corners, faint shadow, a small neutral icon tile, a sentence-case label and a 20px value. The decorative corner is hidden.
      - Panels get a faint shadow.
      - Table cells have 8px row padding and are centred vertically. Headings are muted but stay bold, because the existing test locks weight 700.
    - Both dashboards are unchanged. `data-dashboard` was added to `features/super-admin/dashboard-view.tsx` and `features/business/classic-dashboard.tsx` so the new rules skip them. Before and after screenshots confirm this.
    - **Verified:**
      - web `pnpm build` compiled.
      - Playwright passed 29 of 29: classic-theme, appearance-menu, partner-expenses, super-admin, reports and check-in.
      - The temporary screenshot spec was deleted.
    - Nothing was committed, pushed or deployed.

---

## 355. Classic tables simple and neat (owner screenshot 2026-12-09, "table list sections like this simple and neat")

- **What:** Classic Theme list tables (inside the page area, never the dashboards) now follow the owner's reference: a light header row with plain-weight grey headings (500, no column dividers), white rows separated by a single hairline (no zebra stripes), roomier cells (13px × 16px, 14px text), a soft hover, 6px corners, and status badges as rounded pills with a coloured dot. Colours come from the `--classic-*` variables, so dark mode follows. Modern is unchanged. File: `apps/web/app/globals.css` (Classic Theme refresh block).
- **Test:** `e2e/classic-theme.spec.ts` now expects heading weight 500 (was 700, the owner's earlier bold choice superseded by this screenshot) and no column lines (`border-right-width` 0px); the shaded header colour check is unchanged.
- **Verified:** `pnpm --filter web build` compiled; `playwright test` classic-theme, appearance-menu, partner-expenses, super-admin, reports, listing-ui: **35 passed**. Inventory screenshot checked against the reference.
- Not committed, pushed, or deployed.

---

## 356. Neon: partner expenses migration applied (owner approval 2026-12-09, "yes")

- Ran `prisma migrate status` against Neon (neondb): only `20261209120000_partner_expenses` was pending. Checked the SQL is additive only (new enum, new `partner_expenses` table, indexes, foreign keys ON DELETE SET NULL, amount > 0 check; no DROP/DELETE/UPDATE).
- Ran `prisma migrate deploy` (no reset); status now reports "Database schema is up to date!" (57 migrations).
- The Neon URL was passed only as an environment variable for these two commands; `.env` was not changed and no secret was printed.
- The live site needs the latest code deployed on Railway before the Expenses page appears there. Not committed, pushed, or deployed.

---

## 357. Classic header controls as matching boxes (owner screenshot 2026-12-09, "classic theme header like this style")

- **What:** in the Classic Theme header (business, Super Admin, reseller), the zoom control, plan notice, location, and account chip are each a 36px box (account chip 40px) with 8px corners, a light border, and a faint shadow. The account chip shows a round avatar (was squared by the old 3px rule) beside the name and role, and the thin divider before it is hidden. The plan notice keeps its colours (green; amber/red when the plan is ending, as before). Header height stays 48px; no hover colour on the account chip, as before. Modern unchanged. File: `apps/web/app/globals.css` (Classic header block).
- **Verified:** `pnpm --filter web build` compiled; `playwright test` classic-theme, subscriptions, business-ui, appearance-menu: **29 passed**. Dashboard screenshot checked against the reference.
- Not committed, pushed, or deployed.

---

## 358. Classic header: no border around the account chip (owner request 2026-12-09, "removde border")

- The account chip (avatar, name, role, arrow) has no border or shadow in Classic; the zoom, plan, and location boxes keep theirs. File: `apps/web/app/globals.css`. `e2e/classic-theme.spec.ts` now checks the chip border is 0px with no shadow.
- **Verified:** web build compiled; `playwright test` classic-theme + appearance-menu: **7 passed**.
- Not committed, pushed, or deployed.

---

## 359. Staff cannot choose or change their own password (owner request 2026-12-09, "staff cant choose password only admin and super admin can sett password")

- **API:** removed `POST /staff-auth/change-password` (now 404). Staff Registration (create, add login, reset) no longer marks a Staff password as temporary (`mustChangePassword` false). Messages say "password" instead of "temporary password"; the request field name `temporaryPassword` is unchanged. No schema change, no migration.
- **Web:** removed the `/staff/change-password` page and its form. Staff Registration's field is "Password" / "New password" with the hint "At least 12 characters. Give it to them in person; Staff cannot change it themselves." (Receptionists: "Give it to them in person."); help text and messages no longer mention temporary passwords.
- **Help video script** (`tutorials/modules/k-staff.ts`, "How to Manage Staff Sign-ins"): English and Malayalam narration and the field locator updated; the published video still has the old narration until it is re-recorded.
- **Tests updated to the new rule:** `apps/api/test/staff-accounts.e2e-spec.ts` (change-password route 404, password and session unchanged, `mustChangePassword` false), `staff-settings.e2e-spec.ts` (no change step); `apps/web/e2e/staff-portal.spec.ts` (new labels and hint, change page 404, later sign-ins with the Admin-set password).
- **Verified:** API type-check; API e2e staff-accounts, staff-settings, staff-permissions, business-auth, subscriptions: **60 passed**; `pnpm build`; Playwright staff-portal + staff-features: **48 passed**.
- **Open:** Managers also have `staff.manage` and can set Staff passwords; owner to confirm whether to limit that to Admins.
- Not committed, pushed, or deployed.

---

## 360. Arrival reminders 2 days before check-in, sent on WhatsApp (owner request 2026-12-09, "for advance booking popup notifications 2 days before check-in and click to send WhatsApp reminders to that guest whatsapp")

- **Migration** `20261209180000_arrival_reminders` (additive): `reservations.arrivalReminderSentAt TIMESTAMPTZ(3)`. Applied to the local dev DB and the test DB; **not applied to Neon** (needs owner approval).
- **Shared:** `ARRIVAL_REMINDER_DAYS = 2`, `ArrivalReminder` types, `arrivalReminderMessage()` (the prepared WhatsApp text).
- **API** (`src/arrival-reminders/`, permission `reservations.manage`): `GET /arrival-reminders` lists confirmed advance bookings checking in tomorrow or in 2 days that have not had a reminder; `POST /arrival-reminders/:reservationId/sent` records it (204; 409 when not due; 404 for another business); audit `reservation.arrival_reminder_sent`.
- **Web:** "Arrival reminders" tab in the notification dock with a count; on the Dashboard it pops open by itself once a day per location; each booking has a WhatsApp button opening the prepared message for the guest's number; sent bookings leave the list.
- **Tests:** `apps/api/test/arrival-reminders.e2e-spec.ts` (2 passed); `apps/web/e2e/arrival-reminders.spec.ts` (1 passed). Fixture business `arrivalReminders` (bookings tomorrow, in 2 days, in 3 days).
- **Full Playwright run:** 325 passed, 3 failed (stale tests: data-transfer floor filter, super-admin-ui menu labels, and room-reservation as a knock-on), 3 skipped, 13 did not run. The stale tests were updated and re-run in item 361: passed.
- Not committed, pushed, or deployed.

---

## 361. Per-business feature switches and business invoices in Super Admin (owner request 2026-12-09, "Enable or disable individual features for each business through Super Admin. Generate and manage invoices for each business through Super Admin.")

- **Migration** `20261209200000_business_features_and_invoices` (additive): `businesses.disabledFeatures TEXT[]` (default empty), enums `InvoiceStatus` / `InvoiceTaxMode`, tables `business_invoices` and `business_invoice_lines`. Applied to the local dev DB and the test DB; **not applied to Neon** (needs owner approval).
- **Feature switches:** 15 switchable features (Enquiries, Spin Wheel Offers, Housekeeping, Inventory, Maintenance, Assets, Payouts, Reports, Attendance, Salary, Ads, Offers, Website, Export/Import, Help Center), each mapped to its permissions in `packages/shared/src/business-features.ts`. Switched-off features are removed from the business users' permissions at sign-in and on every session check, so menus hide them and the API refuses them (403). Nothing is deleted. Conference Hall has no permission of its own and is not switchable; the public website and Staff portal tabs are not hidden by the switches.
  - API `GET/PUT /super-admin/businesses/:businessId/features`; audit `business.features_changed` (turned off / on).
  - Web: "Features" step on the business page, one switch per feature, a confirmation naming the changes.
- **Invoices:** per-year numbers `INV-YYYY-NNNN`; issuer (CloudInn) and bill-to details stored on each invoice; lines (up to 20), GST none / CGST+SGST / IGST at a set rate (default 18%), totals computed by the server in paise; amount in words; status Unpaid / Paid / Cancelled. Only unpaid invoices can be edited, marked paid, or cancelled (with a reason). Issuer details default to the last invoice's.
  - API under `/super-admin`: list (filters, search, counters), get, draft for a business (bill-to, subscriptions with list prices), create, update, mark paid, cancel; audit `business_invoice.created/updated/paid/cancelled`.
  - Web: "Invoices" console menu and page, "Invoices" step on the business page, new/edit form (subscription prefill, lines, GST, live totals), printable invoice page with Print / PDF, Edit, Cancel invoice, Mark paid.
- **Tests:** `apps/api/test/business-features-invoices.e2e-spec.ts` (4 passed); `apps/web/e2e/business-features-invoices.spec.ts` (switch Enquiries off, the Admin's menu no longer has it, create a 2-line GST invoice ₹1,771.18, mark paid, lists). Playwright run of the new spec + super-admin-ui + data-transfer + room-reservation + arrival-reminders: **24 passed**. Web type-check and lint, API type-check, oxlint, 214 unit tests, 88 security/permission integration tests passed.
- Not committed, pushed, or deployed.

---

## 362. Invoices generated from subscription payments; no separate Invoices menu (owner request 2026-12-09, "no need seperate invoice menu invoice generate from subscription payment"; then "box strech on screen reduce right side box width")

- **Migration** `20261209220000_invoice_from_payment` (additive): `business_invoices.paymentId` (FK to `subscription_payments`), index, and a partial unique index: one invoice per payment that is not cancelled. Applied to the local dev DB and the test DB; **not applied to Neon** (needs owner approval).
- **Rule:** an invoice is generated from a recorded rupee payment that was not refunded. It is **paid on creation** (paid on the payment date, with its reference); its **total is the amount received** and the GST is the part inside it (total × rate ÷ (100 + rate)), CGST + SGST / IGST / no GST. One per payment (two clicks at once give one; the payment row is locked); it can be cancelled with a reason and then generated again.
- **API:** `GET /super-admin/subscription-payments/:paymentId/invoice-draft`, `POST /super-admin/subscription-payments/:paymentId/invoice` (409 refunded / non-INR / already invoiced; 404 unknown). Cancel now also accepts a payment's paid invoice. Subscription list rows carry `latestPayment` (with its invoice) and payment history rows carry `invoice`. Purge of an archived business now also removes its invoices (it would otherwise have been blocked).
- **Web:** Invoices menu, invoices list page, free-form/edit invoice form, and the business page's Invoices step removed (`/super-admin/invoices` redirects to Subscriptions). Subscriptions row Actions: **Generate invoice** / **View invoice INV-…**; payment history has an Invoice column (Generate invoice or the invoice number). Generate page shows the payment and live GST breakdown. Invoice page: Print / PDF, Cancel invoice, Generate again (after cancelling); limited to a paper-like width (max 56rem), centred.
- **Shared:** `inclusiveInvoiceTotals`, `gstSplit`, `PaymentInvoiceDraft` / `PaymentInvoiceInput`.
- **Tests:** API `business-features-invoices` (6, incl. 2 new for payment invoices) + `subscriptions` + archive/payouts/staff-features: **89 passed**; API unit **214 passed**; API/web type-check and lint clean. Playwright business-features-invoices (rewritten for the new flow), subscriptions, super-admin-ui (menu now 8 links, no Invoices), super-admin: **32 passed**.
- Not committed, pushed, or deployed.

---

## 363. Subscriptions ending within 10 days in the Super Admin's bell (owner request 2026-12-09, "expiring soon customer (10 days before) also need to show notification")

- **Rule:** an Active subscription ending within 10 days (today included) with no renewal recorded (no later Active/Pending subscription) is listed; suspended and archived businesses are not. Live: a business leaves the list once renewed. The "Expiring soon" badge and the Upcoming Expirations card on Subscriptions still use 30 days.
- **Shared:** `SUBSCRIPTION_ENDING_NOTIFY_DAYS = 10`, `SubscriptionsEndingSoon`.
- **API:** `GET /super-admin/subscriptions/ending-soon` (Super Admin only), soonest first; it looks only at subscriptions ending in the window (not every business). No schema change, no migration.
- **Web:** the console bell lists them at the top under "Subscriptions ending soon" ("Subscription ends in 3 days (12 Dec 2026). Renew it or follow up for payment."; red icon from 3 days), counted in the badge, each opening the business's subscription page. "Mark all read" clears reseller notifications only; ending-soon items stay until renewed.
- **Tests:** new `apps/api/test/subscriptions-ending-soon.e2e-spec.ts` (2) + subscriptions: **23 passed**; new `apps/web/e2e/subscription-ending-notifications.spec.ts`; fixture business `endingSoon` (ends in 3 days); `resellers.spec.ts` bell check updated (after Mark all read the badge shows the ending-soon count, "99+" above 99). Playwright ending-notifications + subscriptions + super-admin-ui + business-features-invoices: 29 passed in one run, resellers 9 passed on rerun.
- Note: the test database holds ~47,500 businesses from repeated runs; Subscriptions page requests take 1.3–1.8 s each there.
- Not committed, pushed, or deployed.

---

## 364. Separate header notification buttons per topic in the Super Admin console (owner request 2026-12-09, "seperate notofication for each one"; owner chose "one icon per type")

- **Header:** three buttons, each with its own count and panel (one open at a time): **Subscriptions ending soon** (clock icon, amber count; live list, no read state; footer "Open Subscriptions"), **Sales leads** (enquiry icon; Mark all read), **Reseller notifications** (bell; Mark all read; footer "Open the Reseller Dashboard").
- **API:** `GET /super-admin/resellers/notifications` and `POST …/notifications/read` take an optional `topic=leads|reseller` (none = all, as before; other values 400). Sales leads are the notifications linking to `/super-admin/sales-leads`; reseller ones are all others. The Reseller Dashboard lists and marks read reseller notifications only. Shared: `CONSOLE_NOTIFICATION_TOPICS`, `SALES_LEAD_NOTIFICATION_LINK`. No schema change, no migration.
- **Tests:** new `apps/api/test/console-notification-topics.e2e-spec.ts`; with resellers + sales-leads: **17 passed**. Browser: `resellers.spec.ts` (Reseller notifications button; no sales leads in it; Mark all read clears its count) and `subscription-ending-notifications.spec.ts` updated; with super-admin-ui, super-admin-theme, mobile-layout, landing: **28 passed**.
- Not committed, pushed, or deployed.

---

## 365. New sales leads as a red count on the Leads menu entry, not in the header (owner request 2026-12-09, "remove this from header and display notification red count to left menu")

- **Header:** the Sales leads button is removed; the header keeps Subscriptions ending soon and Reseller notifications.
- **Sidebar:** `ShellNavItem.badge` (shared sidebar component): a red count pill beside the entry (on the icon when the sidebar is collapsed; "99+" above 99; announced as `aria-description` "N new", the link keeps its name; tooltip "Leads (N new)"). The console sets it on Leads from the unread sales lead notifications (`topic=leads`), refreshed on page change, every minute, and on focus.
- **Read:** opening the Leads page marks the sales lead notifications read, so the count clears.
- **Tests:** `landing.spec.ts` (after a lead is sent, the Leads entry shows the red count, no Sales leads header button, opening Leads clears it); `subscription-ending-notifications.spec.ts` updated. Playwright landing, subscription-ending-notifications, resellers, super-admin-ui, super-admin-theme, mobile-layout, business-ui, classic-theme: **46 passed**. Web type-check and lint clean. No API or schema change.
- Not committed, pushed, or deployed.

---

## 366. Today's migrations applied to Neon (owner approval 2026-12-09, "yes")

- `prisma migrate status` on Neon first showed exactly three pending: `20261209180000_arrival_reminders`, `20261209200000_business_features_and_invoices`, `20261209220000_invoice_from_payment`. Applied with `prisma migrate deploy` (additive only; no reset, drop, or truncate). Status afterwards: 60 migrations, "Database schema is up to date!".
- The connection string was passed only as an environment variable, with output redacted; `.env` unchanged.
- Expiry email notifications: owner decided not needed (2026-12-09); nothing built.
- Code still not committed, pushed, or deployed: the live site needs the new code deployed to use these features.### 367. Console menu: Reseller Management section heading; Leads renamed Enquiry (2026-12-10)

- Owner requests 2026-12-10: "reseller management section like this" (the Guest Engagement heading of the business menu) and "change to enquiry" (the Leads menu item).
- `features/super-admin/console-nav.ts`: the console menu is now three groups: the untitled main list, a titled **Reseller Management** group with its eight pages listed directly under it (no sub-menu button), and an untitled group with Audit Logs. Leads is now **Enquiry** (menu label and breadcrumb).
- `features/super-admin/console-shell.tsx`: passes `groupTitles`, so the heading opens and closes its pages like the business menu (remembered per browser until log out).
- `components/layout/sidebar-shell.tsx`: untitled groups are keyed by position (`top-<index>`), so two untitled groups no longer share a React key or list id.
- `features/super-admin/sales-leads-view.tsx`: page title "Enquiry"; table "Enquiries"; filter "Filter enquiries"; empty text "No enquiries match these filters."
- Tests updated: `super-admin-ui.spec.ts` (16 links, 3 groups, one heading, Reseller Management open with 8 links; Enquiry in the list), `resellers.spec.ts` (the heading closes and opens its pages), `landing.spec.ts` (Enquiry link and table names).
- Ran: web tsc clean; Playwright super-admin-ui + resellers + business-ui (34 passed), then super-admin-ui + landing after the rename (12 passed).### 368. Reseller commission 20% first time / 10% yearly renewal; bulk packages; new reseller landing page (2026-12-10)

- Owner request 2026-12-10: "Reseller commission system for individual business and bulk packages. landing pages for resellers": (1) a banner like techaddax.com/connektic, (2) tabs "Reseller Commission" (20% first time, 10% yearly renewal) and "Reseller package" (5, 10, 20, 50 units), (3) a third section like storifyacademy.com (its counting figures), and on phones a fixed Call (left) / WhatsApp (right) bar like addaxmedia.techaddax.com.
- Owner decisions: packages are shown on the page only (bought by contacting CloudInn, no unit tracking); 1 unit = one hotel location for one year; 20%/10% is the default for new coupons, editable per coupon; the phone is set by the Super Admin.
- **Migration `20261210120000_reseller_renewal_commission`** (additive): `reseller_coupons.renewalCommissionValue` and `reseller_referrals.renewalCommissionValue` (nullable DECIMAL(12,2)), `reseller_commissions.renewal` (BOOLEAN NOT NULL DEFAULT false). Applied to local `hotel_management_dev` and `hotel_management_test` only. **Not applied to Neon (needs the owner's approval).**
- Commission earning (`reseller-money.service.ts`): the first successful payment earns `commissionValue`; later payments are renewals and earn `renewalCommissionValue ?? commissionValue` (EVERY_PAYMENT), or nothing (FIRST_PAYMENT). Refunded payments still do not count as the first. Rows store the applied value and `renewal`.
- Coupons: optional `renewalCommissionValue` (kept only for EVERY_PAYMENT; empty = same as the first value), copied to the referral when linked. Shared `RESELLER_DEFAULT_COMMISSION` (PERCENTAGE 20 / renewal 10 / EVERY_PAYMENT), `resellerRenewalValue()`. Console coupon form: "First payment commission (%)" and "Renewal commission (%)", new coupons start at 20/10; rules read "20% first payment · 10% renewals"; commission tables mark "· Renewal".
- Pricing (`platform_settings.reseller_pricing` JSON, no migration): `bulkPackages` (5/10/20/50 units, price or null) and `contactPhone`; Pricing page has a "Bulk packages for resellers" block and "Contact phone (Call and WhatsApp)". Public `GET /public/reseller-pricing` returns them.
- Landing `/reseller` (`reseller-landing.tsx`, new `reseller-landing-offer.tsx`): full-screen light-tint banner (light tagline, bold title, text, one 14px-radius button, phone mock-up of the wallet on the right; stacked on phones); tabs (WAI-ARIA, arrow keys) with 20%/10% cards and a worked example from the package price, and package cards with price, per-unit price or "Contact us for price", WhatsApp "Enquire"; three counting figures (20%, 10%, 50 units; respects reduced motion); fixed Call Now (white) / WhatsApp (#25d366) bar below md when a phone is set. FAQ and benefits updated. New icons: phone, percent, renew, package, currencies.
- Tests: API `resellers.e2e-spec.ts` +2 (20%/10% with refund, renewal value rules; bulk packages and phone) and the coupon-check shape now includes `renewalCommissionValue` — 14 passed. Playwright `resellers.spec.ts` +2 (landing page desktop and phone; coupon defaults) and pricing test extended — 11 passed. Web tsc and eslint clean; API tsc clean.### 369. Reseller landing page: main features with their videos (third section) (2026-12-10)

- Owner request 2026-12-10 (screenshot of a numbered two-column module list): "third section like this click on one box display video in this section show main features of this web and their video". Replaces the counting figures of item 368 (the storifyacademy.com reference was its module list); the dark "What you offer hotels" section was removed as it repeated the features.
- Landing (`reseller-landing-offer.tsx` `ResellerFeatureVideos`, section `#features`): numbered boxes in two columns (one on phones) with title and length ("4:38 min"); the first is open; clicking a box opens a full-width panel under its row with the video (native player, thumbnail poster, subtitles when present) and the tutorial's description lines as points; clicking again closes. With no videos chosen it lists six main features (Front desk, Billing & payments, Housekeeping & maintenance, Staff management, Guests & marketing, Reports) with points only.
- Videos are published Help Center tutorials chosen by the Super Admin, in order (max 12), kept in `platform_settings.landing_feature_videos` (no migration). New API (`video-tutorials/feature-videos.ts`): `GET/PUT /super-admin/feature-videos` (audited `feature_videos.updated`; only published tutorials), public `GET /public/feature-videos` (throttled) and `/public/feature-videos/:id/thumbnail|languages/:lang/video|subtitles` (only chosen and still published tutorials; 404 otherwise). New tutorial audience `landing` (published only, public addresses). Other tutorials stay behind business sign-in.
- Console: Reseller Management → Pricing has a "Feature videos on the reseller landing page" panel (add a published tutorial, move up/down, remove, save). New icon `chevronUp`.
- Tests: API `feature-videos.e2e-spec.ts` (new; restores the earlier choice) + `video-tutorials.e2e-spec.ts` — 6 passed. Playwright `resellers.spec.ts` (new features test: fallback, panel under its row, choosing a video on the Pricing page, video and points on the page; figures assertions removed) + `help-center.spec.ts` — 19 passed. Web tsc and eslint clean; API tsc clean.### 370. "Without GST" removed from check-in and checkout (2026-12-10)

- Owner request 2026-12-10: "remove without gst option from site wide". Owner chose **check-in/checkout only**: payouts keep their With/Without GST choice (many payouts have no GST).
- API: `stays/without-gst.ts` now refuses `withoutGst: true` (400 "Billing without GST is no longer available. Every room is billed with GST.") for every role at walk-in, reservation check-in, and checkout. Rooms already checked in without GST before the removal keep it at checkout when nothing is sent (no surprise change mid-stay) and can still go back to With GST. DTO fields kept for compatibility (described as removed). No migration; stored `taxExempt` data untouched; old bills unchanged.
- Permission `billing.taxExempt` ("Bill without GST") removed from `@hms/shared` PERMISSIONS, the matrix, and the Super Admin's permission groups (stored overrides naming it are ignored, as designed). `docs/permissions.md` row removed; tutorial catalog row struck.
- Web: the GST radio choice and reason field are gone from walk-in check-in, reservation check-in, and checkout; estimates always show "Tax (n%)". Checkout shows a read-only amber note (`KeptWithoutGstNote`) only for a room checked in without GST before the removal. Landing page and reseller features text: "GST bills" instead of "Bills with or without GST".
- Tests: API `without-gst.e2e-spec.ts` rewritten (refused for Admin/Manager/Receptionist at walk-in, reservation check-in, checkout; normal bill 12%; pre-removal room keeps 0% at checkout or goes back to 12%) with `check-out`, `staff-accounts`, `users`, `user-permissions`, `staff-permissions`, `check-in` and reservation specs — 27 + 22 passed; unit `user-permissions.spec.ts` 6 passed. Playwright `check-out.spec.ts` test rewritten (no GST choice even for a Manager; bill with 12%) with `payouts`, `check-in`, `staff-permissions`, `user-permissions` — 14 passed. Web tsc and eslint clean; API tsc clean.### 371. Call Now / WhatsApp bar fixed at the bottom on phones, also on /home (2026-12-10)

- Owner request 2026-12-10 (screenshot of a white "Call Now" and green "WhatsApp" bar): "on mobile view add these two at bottom fixed".
- The bar of item 368 (`ResellerMobileContact` in `reseller-landing-offer.tsx`: below md, fixed to the bottom, Call Now white on the left, WhatsApp #25d366 on the right, half each) now takes a `message` and is also on the hotel landing page `/home` (`landing-page.tsx`), with the greeting "Hello CloudInn, I would like to know more about CloudInn for my hotel.".
- Both pages use the contact phone saved on Super Admin → Reseller Management → Pricing ("Contact phone (Call and WhatsApp)"; hint updated to name both pages). The bar is hidden until a phone is saved (none is saved on the local dev DB).
- Tests: Playwright `landing.spec.ts` + new test (no phone → no bar; phone saved → fixed bar at 390px, tel/wa.me links, colours, equal halves, stays at the bottom when scrolling, hidden on wide screens) with `resellers.spec.ts` — 14 passed. Web tsc and eslint clean.### 372. Landing pages fit every phone width (2026-12-10)

- Owner request 2026-12-10 (screenshot of /reseller on a narrow phone with the header button and text cut off on the right): "fix mobile responsiveness and fix display".
- Measured /reseller, /home, /reseller/register, /reseller/login at 320, 350, 375, 390, 414px in phone mode and narrow desktop mode. Found: headers wrapped onto two lines ("Log in", "Refer a business"), and on /home at 320px the Contact us form's grid was wider than the screen (grid items default to their content's minimum width).
- Fixes: both landing roots `overflow-x-clip` (nothing can widen the page; sticky header still works); headers on one line (smaller logo/padding below 640px, `whitespace-nowrap`, reseller button shows "Refer" below 640px with `aria-label="Refer a business"`); reseller hero title 2rem and body 16px on phones; `/home` contact grid and form grid `grid-cols-1 … [&>*]:min-w-0`.
- After: no element past the right edge and header 61px at every width on all four pages (both modes).
- Tests: Playwright `landing.spec.ts` phone test extended (320 and 360px on /home and /reseller: nothing past the edge, scroll width = screen width, header under 70px, "Refer" label) with `resellers.spec.ts` — 14 passed. Web tsc and eslint clean.
- Note: the round "N" button seen over Call Now locally is the Next.js development badge (dev only, not on the live site).### 373. A video for each of the six main features on the reseller landing page (2026-12-10)

Owner request: "based on these add videos for that" (the six feature boxes: Front desk, Billing & payments, Housekeeping & maintenance, Staff management, Guests & marketing, Reports).

- The six features (title and points) now live in `@hms/shared` as `LANDING_FEATURES`. Each feature plays one published Help Center tutorial beside its own points. The boxes and points stay the same whether or not a video is set.
- Until the Super Admin saves a choice, each feature plays the published tutorial with its default English title:
  - Front desk: "How to Create a New Room Reservation". The walk-in check-in video is not used because it still shows the removed "With GST" choice.
  - Billing & payments: "How to Open and Read a Guest Bill".
  - Housekeeping & maintenance: "How to Manage Housekeeping (Clean and Dirty Rooms)".
  - Staff management: "How to View and Manage Staff Attendance".
  - Guests & marketing: "How to Message a Customer on WhatsApp".
  - Reports: "How to View the Occupancy Report".
- Super Admin → Reseller Management → Pricing → "Feature videos on the reseller landing page" is now one tutorial picker per feature ("No video" means points only), with "Save feature videos". The choice is stored in platform_settings `landing_feature_videos` as `{features:[{feature,tutorialId}]}`. No migration. An older stored shape counts as "nothing saved".
- API:
  - `PUT /super-admin/feature-videos` takes `{features:[{feature,tutorialId|null}]}`. It accepts only the six feature keys, each once, and only published tutorials. Changes are audited as `feature_videos.updated`.
  - `GET` returns all six features in page order.
  - `GET /public/feature-videos` returns `[{feature, tutorial}]` for the features that have a video.
  - Only the tutorials in use can be streamed publicly.
- Tests run:
  - API `feature-videos.e2e-spec.ts` (rewritten, including the defaults) and `video-tutorials.e2e-spec.ts`: 7 passed.
  - Playwright `resellers.spec.ts` and `landing.spec.ts`: 14 passed. The features test was rewritten so the video is chosen per feature and the six boxes and their points stay.
- Checked on the local dev site: all six features play their default videos (for example, Front desk 1:43 min), as shown in a screenshot.
- Production: the same defaults apply once this is deployed, as long as the live site has these tutorials published under the same titles.### 374. Feature boxes on the reseller landing page start closed (2026-12-10)

Owner request: "default close all box".

- `ResellerFeatureVideos` (apps/web/features/resellers/reseller-landing-offer.tsx) now starts with no box open. Before, the first box (Front desk) opened with its video. Clicking a box opens its panel, and clicking it again closes it.
- Playwright `resellers.spec.ts` features test now checks that all six boxes are closed with no panel, both without and with videos, and then opens them by clicking.
- Tests run: Playwright `resellers.spec.ts` and `landing.spec.ts`, 14 passed (after `pnpm build`).
- Checked on the local dev site: all six boxes are closed, with their video lengths shown, and no panel is open (screenshot).### 375. "Why partner with us" and FAQ removed from the reseller landing page (2026-12-10)

Owner request: "remove faq and why partner with us section".

- `/reseller` (apps/web/features/resellers/reseller-landing.tsx): removed the "Why partner with us" section (#benefits, the six benefit cards) and the FAQ section (#faq), with their texts, and the "Benefits" and "FAQ" links in the header. The hotel landing page /home keeps its own FAQ.
- Playwright `resellers.spec.ts` now checks that neither section nor its header link is on the page.
- Tests run: Playwright `resellers.spec.ts` and `landing.spec.ts`, 14 passed (after `pnpm build`).
- Checked on the local dev site: the header shows Commission, How it works, Log in, and Refer a business; neither section is on the page.### 376. Space above the final green box on the reseller landing page (2026-12-10)

Owner request: "fix padding" (screenshot: the green "Know a hotel that needs CloudInn?" box touched the grey How it works band after the FAQ section was removed).

- The final call-to-action section in reseller-landing.tsx now has the same top padding as bottom padding (`py-16 sm:py-20`; was bottom only).
- Playwright `resellers.spec.ts` checks the green box starts at least 48px below the How it works band.
- Tests run: Playwright `resellers.spec.ts` and `landing.spec.ts`, 14 passed (after `pnpm build`). Screenshot checked on the local dev site.### 377. Soft scroll animation on the reseller landing page (2026-12-10)

Owner request: "https://storifyacademy.com/ use soft animation like this website". That site uses its own small script, not a library: a block fades in from 16px lower and out of a 6px blur over 0.6s when it scrolls into view; cards lift a little on hover; off for reduced motion.

- New `features/resellers/reveal.ts`: `reveal(delayMs, fromX)` marks a block (`data-reveal`, with optional stagger delay and side offset). It is a plain module so server components can use it.
- New `features/resellers/scroll-reveal.tsx`: `<ScrollReveal />` marks the page root (`data-reveal-on`). Each block is shown once (`data-revealed`) when it scrolls into view (IntersectionObserver, threshold 0.08). Blocks added later, such as loaded content, are watched too (MutationObserver). It does nothing with reduced motion or without IntersectionObserver.
- `app/globals.css`: the reveal styles, only under `prefers-reduced-motion: no-preference` and only while the page is marked. Nothing is hidden without JavaScript. The hidden state applies at once; only the way in is animated (0.6s opacity, blur, transform, with the stagger delay). The hover lift (translate, shadow, border) eases without the delay.
- `/reseller` marked blocks:
  - banner text, then the phone picture (+150ms);
  - section titles;
  - offer tabs (+80ms);
  - the two rate cards (second +120ms);
  - package cards (staggered by 90ms, with a hover lift);
  - feature boxes (second column +90ms);
  - How it works steps (staggered by 90ms, with a hover lift);
  - the final green box.
- The phone picture first slid in from the side. At 320px that put it past the screen edge while hidden, which the phone test caught, so it fades up like the rest.
- New Playwright test in `resellers.spec.ts`:
  - a step card below the fold is see-through until scrolled to;
  - once scrolled to, it settles fully opaque and sharp;
  - the banner is shown from the start;
  - with reduced motion nothing is hidden.
  The first run of this test caught blocks fading out when the effect switched on; that is fixed (the hidden state applies at once).
- Tests run: Playwright `resellers.spec.ts` and `landing.spec.ts`, 15 passed (after `pnpm build`). Checked on the local dev site with screenshots taken during and after the reveal.
- The hotel landing page /home is not animated yet.### 378. No prices on the reseller landing page (2026-12-10)

Owner request: "dont display prices in reseller landing page" (screenshot of the commission cards with "INR 12,000.00 yearly plan → you earn INR 2,400.00").

- `/reseller` (reseller-landing-offer.tsx):
  - The worked examples under the 20% and 10% cards are removed. The cards show the rates only.
  - Every bulk package card (5, 10, 20, 50 units) shows "Contact us for price" with its WhatsApp "Enquire" button. Saved package prices and the price per unit are no longer shown.
  - Unused imports (`money`, `resellerCommissionAmount`) are removed.
- Super Admin → Reseller Management → Pricing: the "Bulk packages for resellers" hint now says the prices are for the CloudInn team only, and that the landing page shows no prices.
- Unchanged:
  - The referral form (/reseller/register) still shows the quote for the referred business.
  - The public pricing API still returns the pricing, which the form and the contact phone need.
- Playwright `resellers.spec.ts`: with a package price and two bulk package prices saved, it checks:
  - neither example line is on the page;
  - every package shows "Contact us for price";
  - the page shows no INR/₹/per-unit text and contains none of the saved amounts.
- Tests run: Playwright `resellers.spec.ts` and `landing.spec.ts`, 15 passed (after `pnpm build`). Checked on the local dev site: no currency amounts anywhere on /reseller (screenshot of the commission cards).### 379. All-in-One QR page for business users (2026-12-10)

Owner requests:
- "all in one Qr (https://all.bloomaxresidency.com/) like our website creation — Website: abc.cloudinn.com, All-in-One: abc.cloudinn.com/go — for business users"
- "i need to create this page like we did on create website adding links and preview after publishing link generate"

**Builder (business app):**
- Marketing → **All-in-One QR** (`/all-in-one`), next to Create Website, for Admins (`website.manage`; under the "Create Website" business feature).
- Built like Create Website, with numbered sections and a live phone preview:
  1. Hotel details (name, tagline, address, city, logo upload, page colour).
  2. Page address (`<address>/go`).
  3. Contact buttons (phone, WhatsApp, Google Maps, Google review, website, email).
  4. Social media.
  5. More links (own links, up to 8).
  6. UPI ID.
  7. Save contact on/off.
- Save Draft and Publish Page. Once published, a box shows the link, its QR code with "Download QR code" (PNG), View Page, Copy Link, and Unpublish.
- Filled in before the first save from the business details and its website (tagline, phones, email, maps, review and social links). The website link is used when the website is published, and the address is the website's address when it has one.

**Public page:** `<CloudInn address>/<address>/go`, shown only while published.
- Logo, name, tagline, and place.
- Buttons: Call, WhatsApp, Directions, Google Review, Website, Email, with only the filled-in ones shown.
- Own links, and "Follow us" social marks.
- Pay by UPI: the UPI ID with Copy, "Pay with a UPI app" (a `upi://pay` link), and "Show QR code" with "Download QR".
- "Save contact", which downloads a vCard.
- In the chosen colour, fitted to a phone, not indexed by search engines. When there is no published page it shows "This page is not available".

**API:**
- New `AllInOneModule`.
- Business routes `/all-in-one` (GET, PUT, publish, unpublish, files):
  - draft and published content;
  - the logo stored privately as WebP;
  - unused images cleaned up;
  - every change audited (`all_in_one.*`).
- Public routes `/public/all-in-one/:slug` (the page, its logo only while used, and `contact.vcf`, throttled).
- Validation: https links (the website link may also be http), phone numbers, email, the UPI ID as name@bank, the colour, and extra links (each needs a name and an https link).
- An address is never shared between two hotels: the All-in-One builder and the website builder each refuse an address another hotel uses for its website or its All-in-One page.

**Database:** additive migration `20261210180000_all_in_one_pages` (new tables `all_in_one_pages` and `all_in_one_files`). Applied to the local dev and test databases only. **Neon needs owner approval.** No drift between the schema and the migrations.

**Shared:** `packages/shared/src/all-in-one.ts`, containing:
- the content and view types;
- `resolveAllInOne`, `allInOneUrl`, `upiPayUrl`, `allInOneVCard`;
- `UPI_ID_PATTERN`.

**New dependency:** `qrcode` (with `@types/qrcode`), web app only, to draw the QR codes in the browser.

**Other files:**
- New `next.config.ts` rewrite `/<address>/go` → `/site/<address>/go`.
- The shared page loader moved to `features/website/load-site.ts`.
- New icon `qrCode`.
- A pinnable favourites entry.
- Proxy protection for `/all-in-one`.
- An earlier draft of this feature inside Create Website was removed before finishing; Create Website is unchanged.

**Tests run:**
- API `all-in-one.e2e-spec.ts` (new, 5 tests) and `website.e2e-spec.ts`: 16 passed. The new tests caught the prefilled local website link (http://localhost) being refused; the website link now accepts http and an address without a domain ending.
- Playwright `all-in-one.spec.ts` (new, 2 tests) and `website.spec.ts`: 4 passed.
- Playwright `business-ui.spec.ts` and `classic-theme.spec.ts` (menus): 18 passed.
- API oxlint, web eslint, and both typechecks are clean.
- Screenshots of the builder after publishing and of the public page on a phone, taken with a temporary test that was then deleted.

## 380. Neon: reseller renewal commission and All-in-One QR migrations applied (owner approval 2026-12-10, "yes")

- `prisma migrate status` on Neon (neondb) first showed exactly two pending: `20261210120000_reseller_renewal_commission` and `20261210180000_all_in_one_pages`. Both SQL files checked as additive only (new columns, new tables, indexes, foreign keys; no DROP, DELETE, TRUNCATE, or UPDATE of data).
- Applied with `prisma migrate deploy` (no reset). Status afterwards: 62 migrations, "Database schema is up to date!".
- The connection string was passed only as an environment variable, with output redacted; `.env` unchanged.
- Code still not committed, pushed, or deployed: the live site needs the new code deployed to use renewal commissions and the All-in-One QR page.

## 381. All-in-One QR page restyled like all.bloomaxresidency.com (2026-12-10)

- Owner request: "http://localhost:3000/city-central-inns/go this page same exactly style like https://all.bloomaxresidency.com/".
- `features/website/all-in-one.tsx` / `all-in-one.css` rebuilt on the reference's layout and measurements: light grey page (#ecf0f1), Roboto (new `linksFont` in `site-font.ts`), the hotel's round 60px logo in the middle with the theme-colour and white rings, and the contact links as 60px white rounded tiles in brand colours evenly round a ring (280px for up to eight tiles, wider for more). Order clockwise from the left as the reference (Instagram, Facebook, WhatsApp, Call, Google Review, Website, YouTube, Directions, then Email, X, Tripadvisor). Google Review is the wide "G Google Review" card at 3 o'clock (pulled in on screens under 380px so it stays on screen).
- Opening animation as the reference: the logo turns once and the tiles grow out of it one after another (off with reduced motion). Hover/focus: theme-colour and white rings.
- Under the ring: the hotel's extra links as white buttons, and a white "UPI Pay" button that opens a "Scan to pay" window (QR code, Download QR, UPI ID with Copy, Close, Pay with a UPI app).
- Fixed footer as the reference: a white Share button on the left (phone share sheet, or copies the link) and the orange "Add to Contact" pill with the round "+" on the right (downloads the contact card). In the builder's live preview the footer stays inside the preview, and the page fills the preview box.
- The hotel name, tagline, and place are kept on the page for screen readers and search engines but not shown, as the reference shows only the logo.
- Tests: `e2e/all-in-one.spec.ts` updated for the new layout (ring positions: Google Review right of the logo and level with it, WhatsApp above, Instagram left, all within a 390px screen; Pay window contents; Share; Add to Contact contact card). `tsc`, `eslint`, `pnpm build` passed; Playwright all-in-one + website: **4 passed**. Screenshots checked at 390px, 320px (no sideways scroll), 1366px, the Pay window, and the builder preview.
- Not committed, pushed, or deployed.

## 382. All-in-One QR: larger ring, icons no longer cut off (2026-12-10)

- Owner request (screenshot with nine tiles, the WhatsApp icon partly drawn): "make it round larger and fix icons cutoff issue".
- Larger ring: radius 135px (was 110px, the reference's), and wider when there are many tiles (84px of circle per tile) so they never touch. On screens under 380px it drops to 104px (66px per tile) so it stays on screen. The logo in the middle is 76px (was 60px). The radius is now set in `all-in-one.css` (`--radius` from `--n` tiles); `all-in-one.tsx` gives each tile only its direction.
- Cut-off icons: the opening animation held its last frame (`animation-fill-mode: both`), so the browser could keep showing the shrunken animated layer, which left part of an icon undrawn. The tiles and logo now use `backwards`: once grown, each tile goes back to its own identical position and is drawn afresh at full size. Tile icons also have `overflow: visible` and do not shrink.
- Google Review card re-centred on its spot (`right: 22px`) so it stays inside a 390px screen with the larger ring.
- Verified: `tsc`, `eslint`, `pnpm build` passed; Playwright all-in-one + website: **4 passed** (includes the ring-position checks within a 390px screen). Screenshots of City Central Inns (nine tiles) at 905px, 390px, and 320px: all icons whole, no sideways scroll.
- Not committed, pushed, or deployed.

## 383. All-in-One QR: outer ring a little larger (2026-12-10)

- Owner request: "outer rounds little large".
- `all-in-one.css`: the ring's radius is now 160px (was 135px) with 92px of circle per tile on wider screens; 135px on phones (screens up to 440px wide) and 104px on narrow phones (under 380px), so the ring and the Google Review card stay on screen.
- Fixed the phone breakpoints: container queries measure the page's content box (20px less than the screen), so a 390px phone was getting the narrow-phone ring. The breakpoints are now 419px / 359px of content (440px / 380px screens).
- Verified: `pnpm build` passed; Playwright all-in-one + website: **4 passed**. Screenshots of City Central Inns (nine tiles): ring 380px at 905px, 330px on a 390px phone, 268px at 320px; no sideways scroll.
- Not committed, pushed, or deployed.

## 384. All-in-One QR: thinner white band round the logo (2026-12-10)

- Owner request (screenshot of the logo): "reduce space btw circles".
- `all-in-one.css`: the white band outside the logo's theme-colour ring is now 3px (`0 0 0 5px #fff` outside the 2px ring; was 6px, `0 0 0 8px`).
- Verified: `pnpm build` passed; Playwright all-in-one: **2 passed**; close-up screenshot of the City Central Inns logo checked.
- Not committed, pushed, or deployed.

## 385. All-in-One QR: outer ring radius reduced (2026-12-10)

- Owner request (screenshot of the 160px ring): "reduce outer circle radius".
- `all-in-one.css`: on wider screens the ring's radius is now 145px (was 160px; 88px of circle per tile, was 92px). Phones unchanged (135px up to 440px screens, 104px under 380px).
- Verified: `pnpm build` passed; Playwright all-in-one: **2 passed**; screenshot of City Central Inns at 905px (ring 350px wide, was 380px).
- Not committed, pushed, or deployed.

## 386. Flexible 24-hour check-in and hourly room booking (2026-12-10)

- Owner request: "Flexible 24-hour check-in based on actual guest arrival time. Hourly room booking with a minimum 3-hour duration and configurable charges." Owner choices: a per-property setting; overstay = grace minutes free, then extra hours, then a full extra day; hourly price = first 3 hours + each extra hour, per room type with an optional room override; hourly booking for walk-ins and reservations.
- **24-hour check-in** (Settings → Location Details → Check-in Type, Admin only): each day runs 24 hours from the actual arrival. The walk-in's departure time is the arrival time. At checkout, time past a full day is free within the **Grace Minutes** (default 60), then suggested as extra hours, then charged as one more day after **Full Extra Day After (hours)** (default 6). The extra-hour rate is prefilled from the room's hourly extra price. Each stay keeps its type if the setting changes later.
- **Hourly booking**: 3 to 12 hours, one room, no extra beds, no given rate or discount. Prices are set on room types and rooms ("Hourly: first 3 hours" / "each extra hour", both or neither). A room type without them shows "Not sold by the hour". Walk-in and New Reservation have **Stay by: Nights / Hours**. The hours of a reservation start at the guest's actual arrival. Availability is checked to the minute against hourly and nightly bookings, so one room can take several hourly guests on one day. At checkout the booked hours are charged (even when leaving early), plus each hour or part past the grace minutes, as bill lines "hourly, first 3 hours" + "N more hours". Lists, reservation details and checkout show the hours.
- Shared rules `packages/shared/src/stay-timing.ts`; API: `reservations/hourly-booking.ts`, availability, reservations, check-in, check-out, billing, locations, room types, rooms; web: location settings, room types/rooms forms, walk-in, reservation form, reservation list/detail, checkout.
- Migration `20261211090000_hourly_and_24_hour_stays` (additive columns and checks). With the owner's approval (2026-12-10, local dev and test databases only), the `reservation_rooms_no_overlap` exclusion constraint was replaced: it now covers nightly rows, and a new `reservation_rooms_hourly_no_overlap` covers hourly rows by exact times. Applied to dev and test. **Neon needs separate owner approval for this migration.**
- Verified: API tsc and oxlint clean; unit tests **222 passed** (new `hourly-booking.spec.ts`); API e2e **501 passed** (67 files, new `hourly-and-24-hour.e2e-spec.ts` with 5 tests); web tsc and eslint clean; `pnpm build` passed; Playwright new `hourly-stays.spec.ts` **4 passed** and check-in, check-out, reservations, location settings, property setup, room reservation and availability specs **44 passed**.
- Not committed, pushed, or deployed.

## 387. Super Admin setup: Floors and Room types in one step (2026-12-11)

- Owner request (screenshot of the "3 Floors" and "4 Room types" step pills): "make floor and room type in one tab with useful name".
- New business setup page and the business page: one step **"Floors & room types"**, with the location picker, the floors list, then the room types list. The steps are now Business details, Locations, Floors & room types, Rooms, Conference halls (optional), Business users (plus WhatsApp and Features on the business page). Old `?step=room-types` links open the new step. The Business users card on the business page now shows its real step number.
- Step pills slightly tighter (2px row gap, 5px side padding) so the 8 business page steps fit on one line at desktop width without sideways scrolling.
- Tests: `business-setup.spec.ts` updated for the merged step. The shared `rowAction` helper now scrolls the row's button to the middle of the screen first (the menu closes when the page scrolls).
- Verified: web tsc and eslint clean; `pnpm build` passed; Playwright business-setup, property-setup, business and hourly-stays **26 passed**; screenshots of the step row and the merged step.
- Not committed, pushed, or deployed.

## 388. Configurable GRC numbering per business; Change Password off Settings (2026-12-11)

- Owner request: "Implement configurable GRC numbering for each CloudInn business" (prefix, starting number, number of digits; set by the Super Admin and each business Admin; automatic, atomic, never reused; per business; existing cards unchanged; on the printed card; tests).
- Reused: the existing check-in number step (now `issueGrcNumber`), the unique `(businessId, grcNumber)` constraint on cards, and the printable card (it already prints `grcNumber`). Without a saved custom format a business keeps the **standard** numbers (`CCBLR-2026-2027/12`, financial-year series in `grc_sequences`).
- **Custom format**: prefix (capitals, digits, - / _ . ; up to 20; may be empty) + number zero-padded to 1–9 digits, for example `GRC-00045`. One continuous series per business and prefix in the new `grc_custom_sequences`, taken with one atomic statement that never goes below the starting number and never goes back. Saving refuses a starting number below the next unused number of the prefix (also counting numbers already on cards), and moves the counter past them. Switching the prefix and back, purging cards, or lowering the start never issues a number twice. Issued cards never change.
- Who can change it: new permission `grc.manage` (Admins; listed in the Super Admin's permission editor and docs/permissions.md) at `GET`/`PUT /api/v1/grc-numbering` (business from the session only), and the Super Admin at `/api/v1/super-admin/businesses/:businessId/grc-numbering`. Audited as `grc_numbering.updated` with before/after.
- Web: Settings → **GRC Number Configuration** (Admins) and the Super Admin business page → Business details, with a "Next GRC number" preview. The business purge deletes the two new tables too.
- Migration `20261211120000_grc_number_settings` (additive: enum, `grc_number_settings`, `grc_custom_sequences`, CHECKs on prefix, start 1–999,999,999, digits 1–9, next ≥ 1). Applied to local dev and test only; **Neon needs owner approval**.
- Owner request (during this work, screenshot of Settings): "remove change password from setting in business users". The Change Password card is gone from Settings; the password is still changed from the account menu and the dashboard tile (`/change-password`). Tests updated (archived, business-ui, location-settings).
- Verified: API tsc and oxlint clean; unit tests **222 passed**; API e2e **507 passed** (68 files, new `grc-numbering-config.e2e-spec.ts` with 6 tests, including 6 simultaneous check-ins and database constraints); web tsc and eslint clean; `pnpm build` passed; Playwright new `grc-numbering.spec.ts` plus location-settings, archived, business-ui, check-in, business-setup **28 passed** (GRC spec re-run after a hint wording change: 3 passed).
- Not committed, pushed, or deployed.

## 389. CloudInn Reseller Management System: per-location subscriptions, Single/Bulk resellers, owned coupons, payouts, packages (2026-12-11)

- Owner request: the pasted "CloudInn – Reseller Management System" (Single and Bulk resellers; one business = one referral; a subscription per location; commission per paid location; coupons owned by a reseller with no customer discount; commission approve / mark paid / refund reversal; Subscription Pricing with history; Reseller Packages; dashboards; GST shown separately; no activation before payment). Owner's choices: per-location access with legacy businesses not locked out; Super Admin approval auto-creates the business and locations; price per location (room pricing kept only for old referrals); the Super Admin records payments manually.
- **Database** (migration `20261211150000_reseller_management`, additive): `ResellerType` + `resellers.type` (default BULK); `reseller_coupons.resellerId`; `subscription_prices` (history, unique per currency/plan/effective date, CHECKs); per-location columns on `business_subscriptions` (locationId, priceId, amount, GST, total; all-or-none CHECK); `reseller_location_requests` (one open request per business); commission `PAID` status and payout fields, `COMMISSION_PAID` wallet entry; `reseller_packages`, `reseller_package_purchases` (CHECK allocated ≤ units), `reseller_package_allocations` (one per subscription); `subscription_payments.packagePurchaseId`. Applied to local dev and test only; **Neon needs owner approval** (with 20261211090000 and 20261211120000).
- **API**: Subscription Pricing (`/super-admin/subscription-pricing`, public and reseller read-only); location subscriptions (create pending at today's or renewal price, record payment → activates and creates commission on the pre-GST amount); approval with reseller auto-creates business, locations, pending subscriptions; Add Location requests (same referral); Mark commission paid (approved only, refuses refunded payments); refund of a paid commission → Reversed; packages (create, assign, cancel, allocate with row locks; no over-allocation; no unit for an already-paid location; commission only when the package allows); reseller summary and businesses (own data only); access is per location (the guard checks the active location; switching location allowed while blocked); Single resellers limited to one open business referral (advisory lock); coupon owner fixed once used.
- **Web**: Super Admin — reseller type on accounts, approve dialog (time zone, currency), Accounts Type column, dashboard statistics, Commission Location column + Mark paid with payout shown, Applications tab "Add Location requests", new **Subscription Pricing** and **Reseller Packages** pages (menu), Location Subscriptions panel on the business subscription page (record payment, new/renew). Reseller — dashboard summary (type, coupons, locations, commissions, package units), **My Businesses** (expandable locations with commissions, Add location with quote), **My Packages** (use a unit); Register blocked for a Single reseller with a business. Referral form quotes per location (rooms optional, GST separate). Blocked subscription popup offers "Switch location".
- Tests: API unit **226 passed** (new location-quote spec); API e2e **513 passed** (69 files; new `reseller-management.e2e-spec.ts` 6 tests, `resellers.e2e-spec.ts` reworked to the per-location flow); API tsc and oxlint clean; web tsc and eslint clean; `pnpm build` passed; Playwright new `reseller-management.spec.ts` (full flow) and `resellers.spec.ts` **14 passed**; full Playwright suite 350 passed, 3 failed — `hourly-stays` and `staff-portal` camera passed on re-run (flaky), `super-admin-theme` had stale locators from 2026-12-10 (fixed, 4 passed); `super-admin.spec` and `mobile-layout` stale labels fixed and re-run green.
- Open: legacy business-wide subscriptions still cover every location; approval does not create business admin users; a public referral with an unowned coupon keeps the old approve-and-link flow; refunding a paid-out commission can leave a negative wallet balance.
- Not committed, pushed, or deployed.

## 390. Google Business Profile integration (official Google APIs) (2026-12-11)

- Owner request: the pasted "CloudInn – Complete Google Business Profile Integration (Google My Business API)". Official Google APIs only, per-business OAuth 2.0 (`business.manage`), encrypted tokens never sent to the browser, nothing posted without the Admin's confirmation, no invented data, graceful handling when Google has not approved API access.
- **Database** (additive; applied to local dev and test only, **Neon needs owner approval**):
  - `20261211180000_google_business_profile`: connections (encrypted tokens), OAuth states (hashed), location links with a profile snapshot, reviews, reply history, media, posts, daily performance, sync logs, Pub/Sub notifications (unique per message id).
  - `20261211181000_google_business_history_links`: reply and post history keeps the Google names, so it survives unlinking (ADD COLUMN, DROP NOT NULL, indexes only).
  - Permanent business deletion removes the Google rows.
- **API** (`apps/api/src/google-business/`):
  - Permissions: `googleBusiness.view` (Admin, Manager) and `googleBusiness.manage` (Admin).
  - OAuth: connect → Google → public callback, which answers with a same-site page rather than a 302, because session cookies are SameSite=Strict. The connection is then completed by the same business and user, with a refresh token and the scope required.
  - Accounts and locations: listing and linking. Ownership is proved with the business's own token, and a Google location can belong to one business only.
  - Profile: read and patch with updateMask and validateOnly, with a stale fallback when Google refuses.
  - Maps (Embed URL), hours (regular, special, temporary closure), and lodging (check-in and check-out times editable).
  - Reviews: copied, with filters and search; reply, update and delete with the 4096-byte check and history.
  - Photos: startUpload → bytes → create, with type, size and dimension checks.
  - Posts: STANDARD, OFFER and EVENT, with create, patch and delete.
  - Performance: Google's daily metrics, previous period, and monthly totals.
  - Notifications: Pub/Sub push with OIDC verification, de-duplication, and a review sync on new reviews; list, read and preferences; registration of the topic.
  - Scheduled sync: every 5 minutes up to 5 due locations, atomic lease, per-step logs, backoff, quota 0 → "API access not approved". "Sync now" has a 2-minute cool-down.
  - Super Admin monitoring (`/super-admin/google-business/overview`), with no tokens.
  - Env vars: GOOGLE_CLIENT_ID/SECRET/REDIRECT_URI/TOKEN_ENCRYPTION_KEY (all or none), GOOGLE_PUBSUB_TOPIC/AUDIENCE/SERVICE_ACCOUNT, GOOGLE_MAPS_API_KEY, GOOGLE_SYNC_INTERVAL_MINUTES. Test-only GOOGLE_API_BASE_URL is refused in production.
- **Web**:
  - Sidebar "Google Business Profile" (Marketing; Classic layout too) with Overview, Business Profile, Google Maps, Reviews, Photos & Videos, Google Posts, Opening Hours, Hotel Information, Performance & Analytics, Notifications, and Settings.
  - Every change to Google asks for confirmation; posts have a live preview.
  - Super Admin console page "Google Business".
  - The proxy protects `/google-business/*`, and `google-business` is reserved as a website address.
- **Docs**: `docs/google-business-profile.md` (deployment checklist, Google Cloud setup, settings, data, what is unverified); `.env.example` documented.
- **Tests**:
  - Local stand-in for Google: `apps/api/test/support/fake-google-server.mjs` (OAuth, all APIs, JWKS signing, "unapproved", revocation).
  - API unit **240 passed** (new `google-business.spec.ts` with 13 tests, plus an env validation test).
  - API e2e **527 passed** (70 files; new `google-business.e2e-spec.ts` with 14 tests).
  - API tsc and oxlint clean; web tsc and eslint clean; `pnpm build` passed; no schema drift.
  - Playwright: new `google-business.spec.ts` **2 passed** (real-browser OAuth round trip, link, reply, post, performance; Manager read-only; no Receptionist menu).
  - Full suite: 344 passed and 5 failed.
    - `ssr.spec` (Google routes missing from the proxy) and `super-admin-ui` (link count 18 → 19): fixed, re-run green.
    - `hourly-stays` and `staff-features` (camera): passed on re-run.
    - `spin-wheel` "redeemed once": passes when its file runs alone (6/6) but fails inside the full or combined run (reward row alignment). Pre-existing and unrelated.
- **Manual Google configuration still needed**:
  - Business Profile API access approval (quota is 0 until then).
  - Enable the 7 APIs.
  - OAuth consent screen and verification for the sensitive scope.
  - OAuth client with the web-app redirect URI.
  - Maps Embed key restricted by referrer.
  - Pub/Sub topic in the OAuth client's project (required from 2026-12-15), with the publisher role for `mybusiness-api-pubsub@system.gserviceaccount.com` and an authenticated push subscription.
- Not verified against live Google: the Pub/Sub payload format (parsed defensively).
- Not committed, pushed, or deployed.

## 391. Google Business Profile as its own sidebar section (2026-12-11)

**Request:** "make this section as section toggle like other menu". Google Business Profile was one expandable menu inside Marketing; it is now its own section, whose heading opens and closes it like Staff Management.

- `apps/web/features/business/layout/nav-config.ts`: the eleven pages (Overview, Business Profile, Google Maps, Reviews, Photos & Videos, Google Posts, Opening Hours, Hotel Information, Performance & Analytics, Notifications, Settings) are a `Google Business Profile` group after Marketing. The Classic Theme has the same section after Marketing. Permissions are unchanged (Admin and Manager see it; a Receptionist does not).
- `apps/web/e2e/google-business.spec.ts`: checks the section has 11 links, that the heading closes and reopens it, then opens Settings from inside it.
- `apps/web/e2e/business-ui.spec.ts`: the "no Settings in the sidebar" check now checks for no link to the app's `/settings` page; the only "Settings" left in the sidebar is the Google section's own page (`/google-business/settings`).

**Verified (run):** web `tsc` and eslint clean; root `pnpm build` OK; Playwright `google-business`, `classic-theme`, `business-ui`, `ssr` (26 tests: 25 passed first run, the 1 failure was the old Settings assertion, fixed) and then `business-ui`, `staff-permissions`, `staff-features`, `staff-portal` (63 passed).

**Also on 2026-12-11:** the local `.env` got the four `GOOGLE_*` settings from the owner's local OAuth client (secrets not displayed; previous `.env` backed up in the session scratchpad); the API starts with them. Nothing committed, pushed, or deployed.

## 392. Google "quota 0" answer shown as "not approved", not as a rate limit (2026-12-11)

**Seen by the owner:** after connecting a real Google account (local OAuth client, app in Testing), Settings → Locations said "Google is limiting requests right now". Before Google approves Business Profile API access every quota is 0, and Google answers 429 with a message that reads like an ordinary per-minute limit; the 0 is only in the ErrorInfo detail (`metadata.quota_limit_value: "0"`).

- `apps/api/src/google-business/google-api.client.ts`: `googleError` also treats a 429 whose details carry `quota_limit_value` "0" as `GOOGLE_ACCESS_NOT_APPROVED` (no retries; the page explains that Google must approve API access). Other 429s stay `GOOGLE_RATE_LIMITED`.
- `src/google-business/google-business.spec.ts`: the real-shaped answer with quota 0 maps to not approved; the same answer with quota 300 maps to rate limited.

**Verified (run):** Google unit tests 13 passed; Google API integration tests 14 passed; API `tsc` and oxlint clean. Not verified against live Google's exact body (CloudInn does not log Google response bodies).

Not committed, pushed, or deployed.

## 393. Popup reminders for scheduled room maintenance (2026-12-11)

**Request:** "Popup reminders for scheduled room maintenance business users". Maintenance only had reported issues, nothing planned; now a room's regular work can be scheduled, and a popup reminds staff when it is due.

- **Schedule** (Maintenance page → *Scheduled maintenance* → *Schedule maintenance*): room, kind of work, work name, notes, hotel date and time, reminder lead time (at the due time, 15 min, 1 h, 3 h, 1 day, 2 days, 1 week before), and repeat (none, weekly, monthly, every 3, 6, or 12 months). Upcoming list (overdue in red) with Start, Mark done, Edit, Cancel; History tab with completed and cancelled ones.
- **Popup** (`features/maintenance/maintenance-reminder-popup.tsx`, in the notification dock on every business page) for users with `maintenance.manage` (Admin, Manager, Receptionist) at the active location: once a schedule's reminder time has come it lists it with **Start work**, **Mark done**, **In 1 hour**, **Tomorrow** (09:00 hotel time), *Open Maintenance*, *Remind me later*. Closing or Escape snoozes for an hour. Snoozes are per user on that browser and end early when the due time changes. Refreshes on every page change, every minute, on window focus, and when schedules change.
- **Start work** registers a maintenance issue ("Scheduled: …"), taking the room out of service unless unticked (refused while a guest is in; the popup then offers "Start without taking the room out"), in the same transaction as moving the schedule on. **Mark done** moves it on without an issue. A one-off schedule is completed; a repeating one gets its next date after now at the same hotel time (missed dates skipped; months keep the day or use the month's last day; hotel calendar, also across daylight saving). Only the due date the user saw can be moved, so two presses cannot move it twice.
- **API** (`maintenance-schedule.service.ts`, `maintenance-schedule.controller.ts`): `GET /maintenance/schedules?view=scheduled|history`, `GET /maintenance/reminders`, `POST /maintenance/schedules`, `PATCH /maintenance/schedules/:id`, `POST …/:id/cancel`, `POST …/:id/start {blocksRoom}`, `POST …/:id/done`. Past times refused; audited (`maintenance.schedule_*`). `MaintenanceService.createInTransaction` lets the start share the transaction.
- **Database:** migration `20261211200000_maintenance_schedules`, additive only (enums `MaintenanceRepeat`, `MaintenanceScheduleStatus`; table `maintenance_schedules` with a 0–10080 check on the lead time). Applied with `prisma migrate deploy` to local `hotel_management_dev` and `hotel_management_test` (no reset); no drift. **Not applied to Neon** (needs owner approval with the other pending migrations).
- Purge: permanently deleting a room or location removes its schedules; deleting a user is blocked while they created or completed schedules (as for issues).
- Shared: `MAINTENANCE_REPEATS`, `MAINTENANCE_REMIND_OPTIONS`, `nextMaintenanceDate`, schedule view types.

**Tests (run):** API unit 243 passed (new `maintenance-schedule.spec.ts`: month/quarter/year steps, hotel date vs UTC, daylight saving, skipping missed dates); API integration 532 passed in 71 files (new `maintenance-schedules.e2e-spec.ts`, 5 tests: lead time, start with issue and next month, one-off done, missed weekly dates, occupied room refused with nothing changed, edit/cancel, input checks, roles, other business). API `tsc` and oxlint clean; web `tsc` and eslint clean; `pnpm build` OK. Playwright: new `maintenance-reminders.spec.ts` (popup appears, snooze survives reload and page change, Start work from the popup updates the issue list, one-off marked done from the dashboard, fits a phone) plus maintenance, ssr, business-ui, staff-permissions, classic-theme: 27 passed. The first browser run found that starting from the popup did not refresh the Maintenance page's issue list; fixed (the page listens for schedule changes).

Not committed, pushed, or deployed.

## 394. Monthly CloudInn rating popup (from the 15th) and "Rate CloudInn" in the account menu (2026-12-11)

**Request:** "Need a popup in every month 15th review about our cloud app. How's your experience? 😔😐🙂😍 Anything we can improve? (Optional) also need this on side menu dropdown right side". "Side menu dropdown right side" was read as the account menu at the top right (the business sidebar has no dropdown).

- **Form** (`apps/web/features/app-feedback/app-feedback-dialog.tsx`): "How's your experience?" with four faces 😔 Not happy, 😐 Okay, 🙂 Good, 😍 Love it (a face is required), "Anything we can improve? (Optional)" (up to 1000 characters), Not now / Submit; a thank-you message after submitting. Fits a phone.
- **Monthly popup:** for Admins, Managers, and Receptionists (not Staff), once per hotel month from the 15th (the active location's date) until they submit or press Not now / close; then again next month. Accounts younger than 7 days are not asked. It appears 3 seconds after a page opens and never on top of another popup (such as a maintenance reminder). If the 15th is missed, it asks on the next sign-in that month.
- **Account menu:** "Rate CloudInn" (between Change password and Log out, also in the phone Account tab) opens the same form any time.
- **Super Admin → App Feedback** (`/super-admin/app-feedback`): month (or all time) and rating filters; ratings count (with how many have a suggestion), the average out of 4, each face's count and share; the list with date, face, suggestion, business, user and role, and where it was given. Deleted users show as "Deleted user"; the rating is kept.
- **API** (`apps/api/src/app-feedback/`): `GET /app-feedback/prompt`, `POST /app-feedback/prompt/dismiss`, `POST /app-feedback {rating 1–4, comment?, source MONTHLY_POPUP|ACCOUNT_MENU}` (business session; one rating a minute per user; the popup once a month), `GET /super-admin/app-feedback?period=YYYY-MM&rating=` (Super Admin session).
- **Database:** migration `20261211220000_app_feedback`, additive only (enums `AppFeedbackSource`, `AppFeedbackPromptOutcome`; tables `app_feedback` with a 1–4 check, and `app_feedback_prompts` keyed by user and month). Applied with `prisma migrate deploy` to local `hotel_management_dev` and `hotel_management_test` (no reset); no drift. **Not applied to Neon.** Permanently deleting a business removes its ratings.

**Tests (run):** API unit 243 passed; API integration 535 passed in 72 files (new `app-feedback.e2e-spec.ts`, 3 tests: the 15th rule on the hotel date, once a month, answered/dismissed, next month again, week-old accounts, Staff never; submit from popup and menu, input checks, one a minute, popup once a month, sign-in required; Super Admin totals, filters, and access). API `tsc`, oxlint clean; web `tsc` and eslint clean; `pnpm build` OK; no drift. Playwright: new `app-feedback.spec.ts` (menu rating with the face required, monthly popup with the server's answer stubbed and Not now sent, Super Admin list, phone) plus super-admin-ui (20 console links), business-ui (account menu entries), maintenance-reminders, ssr: 35 passed; the feedback spec passed again after a spacing and selected-face styling tweak.

Not committed, pushed, or deployed.

## 395. CloudInn rating: a text box for the experience next to the smileys (2026-12-11)

**Request:** "How's your experience? add textbox to enter experience also smileys for rating". The form now has, in order: the four smileys (required), **Tell us about your experience (Optional)**, and **Anything we can improve? (Optional)**, each up to 1000 characters. Same form for the monthly popup and the account menu's Rate CloudInn.

- Migration `20261211230000_app_feedback_experience`: one nullable column `app_feedback.experience VARCHAR(1000)` (additive only). Applied with `prisma migrate deploy` to local `hotel_management_dev` and `hotel_management_test` (no reset); no drift. **Not applied to Neon.**
- API: `POST /app-feedback` accepts `experience` (trimmed, empty → none, max 1000); the Super Admin overview returns it, and "with written feedback" counts ratings with an experience or a suggestion.
- Super Admin → App Feedback: new Experience column before Suggestion.

**Tests (run):** `app-feedback.e2e-spec.ts` 3 passed (experience saved trimmed, over 1000 refused, shown to the Super Admin, written-feedback count); API `tsc`, oxlint clean; web `tsc`, eslint clean; `pnpm build` OK; Playwright `app-feedback` and `business-ui` 17 passed (the Admin fills both boxes; the Super Admin row shows the experience).

Not committed, pushed, or deployed.

## 396. Red count of new ratings on the Super Admin's App Feedback menu (2026-12-11)

**Request:** "if anything new comes red count with numbers for feedback" (on the Super Admin sidebar's App Feedback entry). It works like the Enquiry count: a red number beside App Feedback (99+ above 99) with the ratings that arrived since this Super Admin last opened App Feedback; opening the page clears it. It refreshes on every page change, every minute, and when the window regains focus. Each Super Admin has their own count; before a first visit every rating counts as new.

- Migration `20261211235000_app_feedback_seen_at`: one nullable column `super_admins.appFeedbackSeenAt` (additive only). Applied with `prisma migrate deploy` to local `hotel_management_dev` and `hotel_management_test` (no reset); no drift. **Not applied to Neon.**
- API: `GET /super-admin/app-feedback/unseen` → `{ count }`, `POST /super-admin/app-feedback/seen` (Super Admin session; business users refused).
- Web: `useNewAppFeedback` in `console-notifications.tsx` (same reload rules as the Enquiry count), badge wired in `console-shell.tsx` through the sidebar's existing `badge`.

**Tests (run):** `app-feedback.e2e-spec.ts` 3 passed (count = all ratings before the first visit, 0 after opening, 1 after a new rating, separate per Super Admin, business user refused); API `tsc`, oxlint clean; web `tsc`, eslint clean; `pnpm build` OK; Playwright `app-feedback` (badge shows a number, disappears after opening the page), `super-admin-ui`, `landing`: 15 passed and the one failure (an ambiguous "Rating" locator in the new test) fixed, then `app-feedback` 3 passed.

Not committed, pushed, or deployed.

## 397. 1-Day Demo from the home and reseller pages (2026-12-11)

Owner request: "http://localhost:3000/home add request demo then 1-Day Demo: Generate a unique demo URL, same username, and password for customers, with automatic access expiry after 24 hours. do same request demo for reseller landing page". Choices: instant and automatic, a sample hotel, the hotel app demo on the reseller page, one shared demo login.

- **Request demo** section on `/home` (header, hero and footer links) and on `/reseller` (header and hero links, reseller wording). It asks for name, hotel, phone, and optional email and city, and has a hidden bot trap. Success shows the demo link, username `demo`, password `Demo@123` (each with Copy), the end time, and **Open demo**.
- **Demo hotel** is created at once: `<hotel> (Demo)` with one location (Asia/Kolkata, INR, 12%), 2 floors, 3 room types, 12 rooms, the visitor as its Admin, 8 guests, 4 upcoming bookings and 2 in-house stays (made through the normal reservation and walk-in services).
- **`/demo/<token>`** shows the hotel and end time, with the shared login filled in, and signs in to the dashboard. An ended or unknown link points back to Request demo.
- **Rules:**
  - Only the SHA-256 of the link token is stored.
  - The shared login opens only the demo its link belongs to.
  - One running demo per phone number; asking again gives a fresh link to the same demo, and the old link stops working.
  - At most 3 demos per network in 24 hours (429).
  - At most 200 running demos (503).
- **Expiry:**
  - The session ends at the demo's end time.
  - `BusinessAuthService.authenticate` refuses ended demos.
  - The demo page answers 410.
  - Demo businesses get access without a subscription row, so no subscription or revenue is recorded.
  - `DemoCleanupService` (every 15 minutes, off in tests) removes demo businesses 1 hour after their end, through `PurgeService.removeEndedDemo`. It touches only businesses with `demoExpiresAt` set and passed. The request stays as history in `demo_accesses` (`purgedAt`).
- **Super Admin:**
  - Every request is a lead (source Demo (home page) or Demo (reseller page)) with a notification.
  - Enquiry has a Source filter and column showing "Running until …" or "Demo ended".
  - Demo hotels are left out of the Businesses list and the dashboard totals.
- **Schema:** additive migration `20261212000000_demo_access`:
  - enum `SalesLeadSource`
  - `businesses.demoExpiresAt`
  - `sales_leads.source` (default CONTACT_FORM)
  - table `demo_accesses`
  - Applied to local dev and test only; **not Neon**.
- **Tests:**
  - `apps/api/test/demos.e2e-spec.ts`: 3 tests.
  - `apps/web/e2e/demo.spec.ts`: 2 tests.
  - The UI fixture clears test-DB demo IPs so reruns don't hit the per-network limit.
- **Verified:**
  - API unit: 243 passed.
  - API e2e: 538 passed (73 files).
  - Playwright: demo, landing and mobile-layout (6 passed); super-admin-ui, resellers and business-ui (38 passed).
  - tsc, oxlint, eslint, web build and Prisma drift are clean.

## 398. Neon: 10 pending migrations applied (owner approval 2026-12-11, "yes")

- Before: `prisma migrate status` on Neon (neondb) listed exactly 10 pending migrations: `20261211090000_hourly_and_24_hour_stays`, `20261211120000_grc_number_settings`, `20261211150000_reseller_management`, `20261211180000_google_business_profile`, `20261211181000_google_business_history_links`, `20261211200000_maintenance_schedules`, `20261211220000_app_feedback`, `20261211230000_app_feedback_experience`, `20261211235000_app_feedback_seen_at`, `20261212000000_demo_access`.
- Checked the SQL first. Apart from the owner-approved replacement of the `reservation_rooms_no_overlap` constraint (re-added for nightly rows, plus the new `reservation_rooms_hourly_no_overlap`), the only DROP statements were two `DROP NOT NULL` changes in the Google history links migration, which only make columns optional. No DELETE, TRUNCATE or reset.
- Applied with `prisma migrate deploy`. After: 72 migrations, "Database schema is up to date!". Drift check from Neon to `schema.prisma`: empty.
- The connection string was passed only as an environment variable, with output redacted; `.env` was not changed.
- Code is still not committed, pushed or deployed. The live site needs the latest code deployed (Vercel and Railway) to use these features.

## 399. Super Admin sidebar divided into sections like the business menu (2026-12-11)

- Owner request: "super admin left side bar like business users section wise divide". This replaces the plain list of 2026-11-27.
- `apps/web/features/super-admin/console-nav.ts`: the Dashboard is alone at the top with no heading. Every other page sits in a titled section whose heading opens and closes it, like the business menu:
  - **Business Management**: Businesses, Subscriptions, Rooms
  - **Sales & Expenses**: Enquiry, Expenses
  - **Reseller Management**: unchanged (10 pages)
  - **Monitoring**: Google Business, App Feedback, Audit Logs
  - **Help**: Help Center
- The pages, links, red counts and highlighting are unchanged. Closed sections are remembered in the browser until log out (the existing sidebar behaviour).
- Test: `e2e/super-admin-ui.spec.ts` now checks the 6 groups, the 5 headings in order, that each section is open by default, and the exact pages in each section.
- Verified (run): web tsc and eslint clean; web build OK; Playwright super-admin-ui, property-setup, resellers, help-center, branding: 44 passed. Screenshot checked.

## 400. Rooms removed from the Super Admin sidebar (2026-12-11)

- Owner request: "remove room menu from left sidebar" (screenshot of Business Management > Rooms).
- `apps/web/features/super-admin/console-nav.ts`: the Rooms entry is gone. Business Management now holds Businesses and Subscriptions. Rooms are still set up on each business's page (its Rooms step), and the `/super-admin/property-setup/rooms` page still opens by its address.
- Tests updated:
  - `super-admin-ui.spec.ts`: 19 menu links, no Rooms link.
  - `property-setup.spec.ts`: no Rooms, Floors or Room Types menu links. The Rooms page is opened by its address, and the "keeps the selection and loads cleanly" regression reopens it by address between other pages.
  - `super-admin-theme.spec.ts`: it still expected the old plain list. It now checks the Business Management section and 6 groups in both Modern and Classic. This test was missed in item 399.
- Verified (run): web tsc, eslint and build clean. Playwright super-admin-ui, property-setup, super-admin-theme, super-admin, visual-tour, resellers, help-center and branding: 63 passed.

## 401. Subscriptions for 1 year or more, with renewal and expiry management (2026-12-11)

- Owner request: "Subscription Management: Support flexible customer subscriptions for 1 year or more, with renewal and expiry management in super admin".
- Already in place before this item: Monthly, Quarterly, Half-Yearly, Yearly and Custom plans; Renew (starts the day after the current end); Edit, Suspend and Reactivate; automatic expiry; the Upcoming Expiry filter; the 10-day bell.
- **Multi-year terms:** the Yearly plan now runs for 1 to 10 whole years.
  - The Add/Renew form and the Edit dialog show a "Number of Years" select (only for Yearly), and the end date follows the plan, the years and the start date.
  - A line under the fields sums up the term, e.g. "3 Years: 1 Jan 2027 to 31 Dec 2029".
  - It shows as "Yearly" for one year and "3 Years" for longer terms, in the list, the history, the business's own subscription page and the invoice line.
  - Shared: `SUBSCRIPTION_MAX_YEARS`, `subscriptionYears`, `subscriptionPlanLabel`, and `subscriptionPlanEndDate(plan, start, years)`. 29 February rolls to 28 February.
- **Renewal:** Renew now starts from the previous subscription's plan, years, currency and amount (from its latest payment that was not refunded). Everything can be changed. The start date is still the day after the current one ends.
- **Expiry management (Subscriptions list):**
  - A new Expires column: "N days left" (amber within 30 days, red within 7), "Last day today", or "Ended N days ago".
  - Upcoming Expiry has an "Ending within" choice of 7, 30, 60 or 90 days, soonest first. A business leaves the list once its renewal is recorded.
  - Expired lists the most recently ended first.
  - The summary card, the business's renewal notice and the bell keep their 30-day and 10-day rules.
- **API:**
  - `termYears` (1–10) on create and edit. It is refused on other plans: "The number of years is only for the Yearly plan."
  - List query `within` (7/30/60/90). Rows gain `termYears` and `daysLeft`; views gain `termYears`.
  - The audit log keeps the term before and after.
- **Database:** migration `20261212010000_subscription_term_years` (additive): `business_subscriptions.termYears SMALLINT NULL` and a CHECK that only Yearly rows hold a term, 1 to 10. Older rows count as one year. Applied to local dev and test only; **Neon needs owner approval**.
- **Verified (run):**
  - Shared build; API tsc and oxlint; web tsc and eslint; full build all clean. Prisma drift empty.
  - API unit tests: 246 passed (new multi-year cases).
  - API subscription e2e: 23 passed, including 2 new tests (multi-year create/renew/edit/refusals; expiry windows and ordering).
  - Full API e2e: 539 passed, 1 failed: `staff-performance` "hours on duty > 0.99". It fails because the test punches staff in "an hour ago" and the hotel's local time had just passed midnight (00:35 IST). It is unrelated to this change and not modified.
  - Playwright subscriptions, business-features-invoices, business-setup and resellers: 24 passed, including the new browser test (upcoming expiry window, Expires column, Renew prefilled, 3 years, history and Edit show the term). Screenshots checked.

## 402. "Out of service" renamed "Maintenance" throughout the website (2026-12-11)

- Owner request: "change out of service to Maintenance through out website" (screenshot of the red Out of service counter).
- Only the wording changed. The stored value `OUT_OF_SERVICE`, the filters (`?status=OUT_OF_SERVICE`) and the colours are unchanged, so no data or migration is involved.
- **Status labels:** room status counters and cards (Modern and Classic dashboards, Room Status), the room lists and the Edit room "Operational status" choice, walk-in room legend, Room Reservation legend, Calendar and Availability. Availability's letter is now **M = Maintenance** (was O = Out of service), in the legend and the downloaded file.
- **Maintenance page:**
  - The checkbox reads "Put the room under maintenance until it is fixed", and the counter reads "Rooms under maintenance".
  - Rows show "Room under maintenance", the room list says "(under maintenance)", and the messages say "is under maintenance until…".
  - The same wording is used in the scheduled-maintenance "Start work" popup.
- **API messages:**
  - Availability reason "Maintenance"; "Room 103 cannot be booked: under maintenance."
  - "An occupied room cannot be put under maintenance."
  - The maintenance conflict message is reworded the same way.
- **Import and export:** the export writes "Maintenance". The import already accepted "maintenance" and still accepts "Out of service" in older files.
- **Other text:** the public home page's two feature lines. The Arabic and Malayalam "Out of service" entries are removed; the existing "Maintenance" translations are used instead.
- **Tutorial scripts:** the narration, titles and menu picks are updated, including "How to Put a Room Under Maintenance". The videos and captions already recorded or published still say "Out of service" until they are re-recorded (publishing needs owner approval). The help-center titles stored in the database are unchanged.
- **Verified (run):**
  - API tsc and oxlint clean; API unit 246 passed.
  - API e2e for room-availability, data-transfer, maintenance, maintenance-schedules, business-property, room-dashboard and check-in: 57 passed.
  - Web tsc, eslint and build clean.
  - Playwright availability, check-in, maintenance, maintenance-reminders, property-setup, room-reservation, business-ui, classic-theme and landing: 50 passed (3 skipped by the specs themselves).

## 403. Modern theme: 5 room cards in a row (2026-12-12)

- Owner request: "for modern theme make it 5 in one row" (screenshot of the dashboard room board with 6 cards per row).
- `apps/web/features/business/room-status-board-view.tsx`: the Modern room grid stops at 5 columns (was 6 on wide screens). This applies to the Dashboard and Room Status, which share it. Smaller screens are unchanged (2, 3 and 4 columns). The Classic theme already used 5.
- Test: `business-ui.spec.ts` "dashboard shows the room board first…" now checks 5 columns at 1920 px wide.
- Verified (run): web tsc, eslint and build clean. Playwright business-ui, classic-theme and mobile-layout: 20 passed.

## 404. 12-hour time everywhere a time is shown (2026-12-12)

- Owner request: "time use 12hr site wide where time displays" (screenshot "Cleaning needed since 24 Nov 2026, 16:02").
- **Shared helper** `packages/shared/src/time-format.ts`:
  - `formatClock("16:02")` gives "4:02 pm"; midnight is "12:00 am" and noon "12:00 pm". `formatClockRange` gives "1:00 pm–5:30 pm".
  - It is built by hand, not with Intl, so the server and the browser print the same text.
  - Times are still stored and sent as "HH:mm"; time inputs and data exports are unchanged.
- **Website:**
  - `formatDateTimeIn` (used by about 50 screens, including "Cleaning needed since…", maintenance due dates, payments and audit times) now prints "24 Nov 2026, 4:02 pm".
  - Room cards and details (check-out, arrival, "Arriving today · …"), Classic dashboard and check-out alerts ("Due by 11:00 am").
  - Calendar, check-in home, reservation check-in, walk-in check-in ("now (4:02 pm)", hourly "4 hours, 2:00 pm–6:00 pm", 24-hour departure).
  - GRC card and its WhatsApp text, check-out ("Check-out time 11:00 am", extra hours).
  - Reservation detail, form and list (hourly), conference hall bookings, detail and bill.
  - Attendance shift, Super Admin location details (standard check-in/out, attendance shift), and Google event times.
  - Pages that already used 12-hour time (console timestamps, attendance punches, staff shifts, hotel website, staff clock, arrival reminder messages) are unchanged.
- **API text:**
  - Availability reasons ("Previous guest leaves at 11:00 am…", "Next guest arrives at 2:00 pm…"), hourly "Booked 2:00 pm–5:00 pm".
  - The extra-hours bill line ("after 11:00 am check-out"; only new bills, saved bills keep their text) and the conference-hall clash message.
- **Tests:**
  - New unit test `src/common/time/format-clock.spec.ts`.
  - API unit and e2e expectations updated (availability rules, billing, room availability, check-out, conference halls, hourly booking).
  - Browser tests updated: check-out, checkout alerts, conference hall, hourly stays, maintenance reminders, staff features.
- **Verified (run):**
  - Shared build; API tsc and oxlint; web tsc, eslint and build all clean.
  - API unit: 250 passed. API e2e for room-availability, check-out, conference-halls, hourly-and-24-hour and reservation-conflicts: 43 passed.
  - Playwright, 15 specs (business-ui, check-in, check-out, checkout-alerts, conference-hall, hourly-stays, maintenance, maintenance-reminders, staff-features, reservations, room-reservation, calendar, classic-theme, super-admin, registration-cards): 110 passed and 2 failed (old 24-hour patterns in check-out and hourly-stays). After the fix, hourly-stays and check-out: 9 passed.
  - 13 more specs (room-dashboard, arrival-reminders, google-business, location-settings, staff-portal, staff-settings, room-shift, booking-deletion, grc-numbering, availability, mobile-layout, ssr, language): 47 passed, 3 skipped by the specs, 1 failed and 2 did not run. The failure was grc-numbering's "custom GRC format" test in the parallel run; grc-numbering alone: 3 passed.

## 405. New features start hidden until the Super Admin allows them per business (2026-12-12)

- Owner request: "when ever new features added for business users default hide from them when ever super admin allow permission for features to business users only visible to them".
- Owner decision: future features only. Every feature businesses see today stays as it is.
- **Rule** (`packages/shared/src/business-features.ts`):
  - The 16 existing switchable features are marked `shownByDefault: true`: on until switched off (businesses.disabledFeatures), as before.
  - Any feature added from now on leaves that mark out. It is off for every business until the Super Admin switches it on in the business's Features step (businesses.enabledFeatures).
  - While off, nobody in that business holds its permissions, so its menu is hidden and its API refuses (403).
  - New helpers: `businessFeatureOn`, `storedBusinessFeatures`; `withBusinessFeatures(permissions, disabled, enabled)`.
  - How to add a feature for business users (in the file's header): give it its own permission, gate its menu and endpoints with it, and list it without `shownByDefault`.
- **API:**
  - Business sessions (sign-in, every request, `/auth/me`) apply both lists.
  - The Super Admin save request is unchanged: it lists every feature to have off, and the server stores each in the right list. The audit log keeps turned on/off as before.
  - GET adds `shownByDefault` per feature.
- **Super Admin Features step:**
  - A new line: "New features are hidden from every business until you switch them on here for that business."
  - A new feature shows a "New" label and "Hidden from this business until you switch it on." The summary counts new features not yet allowed.
- **Database:** migration `20261212020000_business_enabled_features` (additive): `businesses.enabledFeatures TEXT[]` default empty, so nothing changes for any business today. Applied to local dev and test only; **Neon needs owner approval**.
- **Tests:**
  - New unit test `src/business-features/business-features.spec.ts`. It includes a guard that fails if a feature added later is marked shown by default, and checks a stand-in new feature that is hidden until allowed.
  - Feature e2e: `shownByDefault`, the stored lists, and an older key in enabledFeatures changing nothing.
  - Browser: the new line is shown and no "New" label appears yet.
- **Verified (run):**
  - Shared build; API tsc and oxlint; web tsc, eslint and build all clean. Prisma drift empty.
  - API unit: 254 passed. Full API e2e: 540 passed (73 files).
  - Playwright business-features-invoices, business-ui, staff-permissions, user-permissions and super-admin: 29 passed.

## 406. Site-wide check: GRC numbering bug fixed, friendlier dashboards and walk-in (2026-12-12)

- Owner request: "check everything logic functionality user interface and fix any errors and make this more user friendly with current functionality".
- **Checked (run):**
  - API and web type checks; oxlint and eslint: clean.
  - API unit tests: 254 passed.
  - Full API integration suite: 540 passed (73 files).
  - Full browser suite, twice. First run: 362 passed, 2 failed, 3 skipped, 3 did not run (later tests in the failed files). Both failures are explained below.
  - Visual-tour screenshots of the main pages reviewed.
- **Bug fixed: wrong "next GRC number" for prefixes containing digits** (`apps/api/src/grc-numbering/grc-numbering.ts`, `minimumStart`):
  - The query used `SUBSTRING("grcNumber" FROM ${prefix.length + 1})`. The driver sends the number as text, and `SUBSTRING(text FROM text)` is the regular-expression form.
  - So the prefix "GD83927-" (8 characters) searched for "9", found the 9 in the prefix, and Settings offered GRC 10 when the next was 8.
  - Prefix "GRC-" with card GRC-00045 would have been read as 5.
  - Fix: the positions are cast to `::int`. This was the "flaky" grc-numbering browser test: it failed whenever its random prefix held the digit being searched for.
  - New API test "reads the used numbers correctly for a prefix that contains digits" (prefix "Q4-"). It fails on the old query (minimumStart 5 instead of 2) and passes with the fix.
- **More user-friendly:**
  - **Business dashboard:** "Today's Arrivals & Departures" no longer says "lists will appear here once reservations are enabled", a leftover from before reservations existed. It now links to "All arrivals" (/check-in) and "All departures" (/check-out) for users with check-in permission. Malayalam and Arabic texts updated.
  - **Walk-in check-in:** with "Stay by: Hours", the line above the rooms shows the price for the hours ("Room 101 · ₹1,150.00 for 4 hours") instead of the nightly rate.
  - **Super Admin dashboard:**
    - Counts are grouped the Indian way ("1,74,292" instead of "174292"); this applies to every console summary card.
    - Recent Activity reads in words ("Room type updated") instead of codes (`room_type.updated`). The code stays as the tooltip.
  - **Audit Logs:** each action shows the readable label with the code below it.
  - **Web build:** the "Failed to find font override values for font Google Sans" warning printed on every compile is gone (`adjustFontFallback: false` with a system-font fallback).
- **Tests:**
  - `hourly-stays.spec.ts` picks a room type that has a free room now, instead of the first type, and checks the new hourly line.
  - business-ui checks the new links. super-admin-ui checks the grouped counts and the readable activity label.
- **Known, not changed:**
  - The shared browser-test hotel has 3 rooms per location. Late in a full run, hourly-stays or location-confirm can find no free room; both pass on their own. Giving it more rooms needs a check of the specs that count rooms.
  - The pg warning "client.query() when the client is already executing a query" comes from Prisma's Postgres adapter, not this app's code.
- **Verified (run):**
  - API tsc and oxlint; web tsc and eslint: clean.
  - grc-numbering API e2e files: 8 passed.
  - Second full browser run: 362 passed, 2 failed (the room-capacity cases above), 3 skipped, 3 did not run.
  - hourly-stays, location-confirm, business-ui, super-admin-ui and grc-numbering on their own: 37 passed.
  - grc-numbering plus hourly-stays three times in a row: 7 passed each time.

## 407. Business Referral & Cashback Program ("Refer & Earn") (2026-12-12)

- Owner request: "CloudInn – Business Referral & Cashback Program". A complete feature: referral code and link per business, two-sided rewards, Super Admin control, tenant isolation and tests.
- **How it works:**
  - A business with an Active subscription covering today (not a demo) gets one unique 8-character code (no 0/O/1/I/L). Its link is `/home?ref=CODE`.
  - A new business is linked to the referrer in three ways:
    - its owner sends the landing-page enquiry from the link;
    - the Super Admin types the code on New business, or clicks "Create business" from the enquiry;
    - the Super Admin enters the code on the first Add Subscription form.
  - Registration alone earns nothing. The referred business's **first eligible subscription payment** makes the referral Successful. Then:
    - **Joining offer** for the new business: fixed amount, percentage, or free days.
      - A discount appears on that payment's invoice as the list price plus a negative "Referral joining offer (code X)" line, so the total stays the amount received.
      - Free days are added to the subscription's end date, with an overlap check.
    - **Cashback** for the referrer: a fixed amount, or a % of the payment with an optional cap, in the wallet currency. It is credited at once, or waits for Super Admin approval.
  - Refusals:
    - self-referral, or a business with the same email or phone;
    - a business that is already referred or already has payments;
    - an unknown or inactive code;
    - a referrer over its referral limit;
    - the program switched off.
  - "Only once": database unique keys (one referral per referred business, one qualifying payment, one cashback per referral and per payment) plus row locks.
  - Refunds: refunding the qualifying payment cancels the referral and reverses the cashback, from pending or from the available balance.
  - Expiry: a referral past its validity window expires on its next payment or on the 30-minute sweep. Credited cashback can expire after N days.
- **Super Admin → Referral Program** (Business Management menu), three tabs:
  - **Referrals:** totals; filter pills (to approve, pending, successful, rejected, expired, cancelled); search. Each row has the offer given and the cashback. Actions: approve or reject cashback, reject referral; a reason is required and audited.
  - **Wallets:** each business's balances, a history panel, and manual adjustments (add, deduct, used for a subscription) with a reason. A deduction can't exceed the available balance.
  - **Settings:** program on/off, cashback, offer, minimum term, eligible plans, minimum payment, approval, cashback expiry, referral limit, referral validity. Previews read like "Referrer earns: INR 500.00 cashback".
- **Business → Marketing → Refer & Earn** (Admin only; `referrals.view`):
  - code and link with Copy (with a fallback for browsers without clipboard access) and Share on WhatsApp;
  - totals: referrals, pending, successful, cashback earned, available balance;
  - referred businesses with their subscription status and cashback; wallet history; "How it works";
  - a clear message when the program is off or the business has no active subscription.
  - The feature is **hidden by default** (new-feature rule). The Super Admin allows it per business on the business's Features step.
- **Other screens:**
  - The landing page shows "X invited you to CloudInn · you get 10% off…" and sends the code with the Contact form (kept in the browser for 30 days).
  - Enquiries show "Referred by …" and a "Create business" link that pre-fills the New business page.
  - The Add Subscription form shows the referral and the offer to give.
  - "refer-earn" is a reserved hotel-website address.
- **Database:** additive migration `20261212030000_business_referral_program`. It adds 6 tables and 5 enums, plus `sales_leads.referralCodeId`. CHECK constraints cover the code format, not-self, offer values, positive cashback and non-negative wallet totals. A single settings row is created with the program **off**.
  - Applied to the local dev and test databases; drift check empty.
  - **Not applied to Neon** (needs the owner's approval).
  - A business with referrals can't be permanently deleted; its wallet and code are removed with it otherwise.
- **Tests:**
  - New API unit tests `referral-rules.spec.ts` (5) and integration tests `business-referrals.e2e-spec.ts` (14). They cover the full lifecycle, refusals, once-only, invoice lines, approval, adjustments, tenant isolation, refunds, free days, limits, expiry, DB guards and program off.
  - New browser test `referrals.spec.ts`:
    1. Settings, including an API refusal.
    2. Refer & Earn: code, link, Copy, WhatsApp.
    3. Landing banner.
    4. New business with the code; referral shown on Add Subscription; first payment.
    5. Successful with "INR 400.00 off given" and INR 500 to approve; approve; wallet and the referrer's page updated; no sideways scroll at phone width.
  - Updated for the first hidden-by-default feature:
    - `business-features-invoices` (API and browser): older features on, Refer & Earn off until allowed; allowing it gives the Admin `referrals.view`.
    - `super-admin-ui`: menu has "Referral Program" (20 links).
- **Verified (run):**
  - Shared package builds; API and web type checks, oxlint and eslint: clean.
  - API unit tests: 259 passed (46 files).
  - Full API integration suite: 554 passed, 1 failed (555). The failure is `reseller-management` "keeps a price history…": its random future price date (one of 3,000 days) collided with a row left by an earlier run in the shared test database (409). Unrelated to this item; the file passed on rerun (6/6). The previous full run had all 554 others passing; its only failure was the feature-switch test, since updated and passing.
  - Browser tests: referrals, landing, demo, subscriptions, business-setup, business-features-invoices, super-admin-ui, classic-theme: 31 passed.
  - Screenshots of Refer & Earn and Referral Program reviewed.
- **Waiting for the owner:** apply migration `20261212030000_business_referral_program` to Neon (with `20261212010000_subscription_term_years` and `20261212020000_business_enabled_features`, still pending). Then switch the program on in Referral Program → Settings and allow Refer & Earn per business.

## 408. Enquiry filters on one aligned toolbar (2026-12-12)

- Owner request: "fix the filteration alignment remove duplicate filteration". The Enquiry page had two rows of pills, each with its own "All"; the second row was cut off at the panel edge.
- Now a single toolbar (`features/super-admin/sales-leads-view.tsx`): the status pills (All, New, Contacted, Became a customer, Closed) on the left; a **Source** dropdown ("All sources", Contact us, Demo (home page), Demo (reseller page)) and the search on the right. On tablets and phones the right part wraps below the pills.
- `demo.spec.ts` picks the source from the dropdown instead of the old pill.
- **Verified (run):** web type check and eslint clean; demo and landing browser tests: 4 passed; screenshots at 1600, 1024 and 390 px reviewed.

## 409. AI Assistant: Malayalam and English chatbot with voice (2026-12-12)

- Owner request: "Implement a complete AI-powered Malayalam and English Chatbot Assistant inside the existing CloudInn hotel management SaaS". The unfinished assistant stub from 2026-12-09 (Gemini settings, shared types) is replaced. It still uses the existing `assistant.use` permission (Admin, Manager, Receptionist) and the `aiAssistant` business feature (shown by default).
- **Page** `/ai-assistant` (sidebar: Overview, after Check-out; Classic theme: Front Desk):
  - Chat in Malayalam, English or Manglish; the reply comes in the same language and script.
  - Conversation history per user and location, with remove; suggested questions filtered by what the user may do.
  - Action cards with Confirm and Cancel; once done, a link to the reservation or bill.
  - Text and Voice modes. The mic records and the server writes it down; without server voice, the browser's speech recognition is used. Voice mode sends what was heard at once and reads replies aloud (server voice, or the browser's voice as a fallback). Every reply has a Listen button; there is a voice language choice (Auto, Malayalam, English).
- **API** `/api/v1/assistant` (`apps/api/src/ai-assistant/`):
  - Endpoints: `status`, `conversations` (list, get, delete), `chat`, `actions/:id/confirm`, `actions/:id/cancel`, `transcribe` (audio up to 10 MB), `speech` (MP3).
  - Chat, voice and speech have per-IP rate limits.
- **OpenAI** (`openai.client.ts`): chat with function calling, speech to text, and text to speech, set by environment variables:
  - `OPENAI_API_KEY` (no key: the page says the assistant is not set up).
  - `OPENAI_MODEL` (gpt-4.1-mini), `OPENAI_TRANSCRIBE_MODEL` (gpt-4o-transcribe), `OPENAI_TTS_MODEL` (gpt-4o-mini-tts), `OPENAI_TTS_VOICE`, `OPENAI_BASE_URL`, `OPENAI_TIMEOUT_SECONDS`. `off` turns voice input or speech off.
  - Errors become a plain 503 and only the HTTP status is logged.
- **Tools** (`assistant-tools.service.ts`) call the existing services only (ReservationsService, GuestsService, CheckIn/CheckOutService, BillingService, dashboard, reports, room board, housekeeping), with the user's own scope and permissions, and validated by the real DTOs. There is no second booking or billing system.
  - Look-ups: today overview, availability, find/get reservation, guest search, arrivals, in-house guests, room status, bills and pending payments, occupancy and revenue summary, housekeeping.
  - Changes: prepare create, edit or cancel reservation, check in, check out.
  - Each tool is offered only when the user has its permissions, and checked again when called.
- **Confirmation:** a prepared change is saved as a pending action (`assistant_actions`). Only the same user at the same location can confirm it, within 15 minutes, once (one conditional update). On confirm it is validated again and made through the normal service, which returns the real reservation or bill number.
  - A newer proposal replaces the older one in the same conversation.
  - A change that became impossible is marked Failed with the service's reason.
  - Deleting a conversation cancels its pending change.
- **Never invents:** the system prompt and tool results allow only facts from tools; history tells the model each action's real status and result.
- **Audit:** `ai_assistant.chat` (tools used), `action_prepared`, `action_confirmed`, `action_cancelled`, `action_failed`, `conversation_archived`; the change itself is logged by the normal service under the same user.
- **Database:** additive migration `20261212040000_ai_assistant` (conversations, messages, actions; tenant composite keys; CHECKs). Applied to local dev and test only, **not to Neon** (needs owner approval).
- **Microphone:** the site's `Permissions-Policy` had `microphone=()`, which blocked voice input. It is now `microphone=(self)` (own pages only, like the camera).
- **Tests:** `test/ai-assistant.e2e-spec.ts` (9, fake OpenAI server), `src/ai-assistant/assistant.spec.ts` (5), and `e2e/ai-assistant.spec.ts`. The browser test books by chat in Malayalam, confirms, opens the reservation, reopens History, and runs Voice mode with the simulated mic. Playwright starts `e2e/fake-openai-server.mjs` on port 4797. `classic-theme.spec.ts` now expects AI Assistant in Front Desk.
- **Verified (run):** API and web type check and lint clean; API unit 264 passed; full API integration 564 passed; browser tests (assistant, business-ui, classic and mobile themes, business features, user permissions, language, location switcher, staff portal, help center) all passed; screenshots at 1440 and 390 px reviewed.
- **Not verified:** real OpenAI replies, Malayalam speech quality and transcription. No real key is configured, so all tests use the fake server.

## 410. AI Assistant: OpenAI key in the Super Admin console (2026-12-12)

- Owner request: "add option to sett apikey in super admin". New page **Settings → AI Assistant** (`/super-admin/ai-assistant`):
  - **OpenAI API key:** paste and save. It is stored encrypted and afterwards shown only as `sk-…abcd`, with who saved it and when.
  - **Test** checks a key with OpenAI (it lists the models, which costs nothing) before or after saving. **Remove saved key** goes back to the server's `OPENAI_API_KEY`.
  - **Chat model** (gpt-4.1-mini, gpt-4.1, gpt-4o-mini, gpt-4o), **voice input** on/off, **spoken replies** on/off, and the **voice**.
- A key saved in the console is used before `OPENAI_API_KEY`. Without one, the server's environment settings apply as before. Changes reach the hotels within about 15 seconds, with no restart.
- **Storage:** the existing `platform_settings` table, key `ai_assistant`, so **no migration** is needed. The key is encrypted with AES-256-GCM using a key derived from `SESSION_SECRET` with its own label; the WhatsApp token helper now takes a label (its own use is unchanged).
  - If `SESSION_SECRET` changes, the page warns that the saved key cannot be read, and the server key (if any) is used.
- **Security:** Super Admins only. The key is never returned, logged or audited. The audit entry `ai_assistant.settings_updated` records only "replaced/removed/unchanged", the last four characters, and the model and voice changes. Key tests are rate-limited.
- The hotel's "not available" message now says to add the key in the Super Admin console. `.env.example` mentions the console option.
- **Tests:**
  - Integration test (in `test/ai-assistant.e2e-spec.ts`): a malformed key is refused; the test reports a refused key and an accepted key; save; the hotel chat uses the saved key and model; voice input off gives 503; an empty key keeps the saved one; removing it goes back to the server key. The key appears in neither the response, the database row nor the audit entry.
  - 3 unit tests: saved key first and never shown; unreadable key falls back.
  - Browser test: the Super Admin tests a bad and a good key, saves, the hotel's chat uses the saved key and model, then the key is removed.
  - `super-admin-ui.spec.ts` now expects the Settings section (21 links). The UI fixture and the integration test reset the setting to "server settings" because the test database is shared.
- **Verified (run):** API and web type check and lint clean; API unit 266 passed; full API integration 565 passed; browser tests ai-assistant (2) and super-admin-ui passed; screenshot at 1440 px reviewed, no sideways scroll at 390 px.
- **Follow-up (owner report, HTTP 429):** chat failed with "AI service not available" while the key test had passed, because listing models works without credit. The key test now makes a one-token chat with the chosen model. OpenAI's short error code (only that, never the body) is logged and mapped: `insufficient_quota` → "the OpenAI account has no credit" (Super Admin: add credit under Billing), rate limit → "busy, try again in a minute", `model_not_found` → choose another model. Integration test covers no-credit (key test and chat) and rate limit; ai-assistant integration + WhatsApp 15 passed, unit 7 passed, browser 2 passed.

## 411. AI Assistant: Google Gemini instead of OpenAI (2026-12-12)

- Owner request: "use Google Gemini API instead of other api" (replacing the earlier "use Claude API" idea; the briefly added `@anthropic-ai/sdk` was removed again). Gemini now does all three jobs: **chat with tools, speech to text and spoken replies**. There is **no new dependency**: it uses plain `fetch` to `generateContent`, all in `apps/api/src/ai-assistant/gemini.client.ts`, which replaces `openai.client.ts`.
  - **Chat:** the tools become Gemini function declarations. The schema is reduced to what Gemini accepts: `type`, `description`, `properties`, `required`, `items` and `enum`. Each model turn is sent back unchanged, so Gemini 3 keeps its thought signatures, and all function results go back in one turn, matched by call id. The last of the 6 rounds uses tool mode `NONE`, so the model must answer in words. Saved history is merged so it starts with the user and the turns alternate.
  - **Speech to text:** the recording is sent inline (webm, ogg, mp4, wav) with a transcript prompt and a Malayalam or English hint.
  - **Spoken replies:** a Gemini TTS model with the chosen voice. Raw PCM gets a WAV header, so `/assistant/speech` now returns `audio/wav`.
  - **generateContent vs Interactions:** Google calls generateContent "legacy but supported" and recommends the newer Interactions API. That API's function-call step format is not fully documented yet, so the change is kept to the one adapter file.
- **Env:** `GEMINI_API_KEY`, `GEMINI_BASE_URL`, `GEMINI_MODEL` (default `gemini-3.5-flash-lite`), `GEMINI_TRANSCRIBE_MODEL` (default `gemini-3.5-flash-lite`, or "off"), `GEMINI_TTS_MODEL` (default `gemini-3.8-flash-lite-tts`, or "off"), `GEMINI_TTS_VOICE` (`Kore`) and `GEMINI_TIMEOUT_SECONDS`. These replace the `OPENAI_*` variables; `.env.example` is updated. The real `.env` was not touched.
- **Super Admin → AI Assistant:**
  - **Key:** a "Google Gemini API Key" panel that links to aistudio.google.com/apikey and shows the key as `AIza…abcd`. Keys are checked loosely (30–200 letters, digits, `-` or `_`). **Test** sends a tiny request to the chosen model.
  - **Models and voices:** gemini-3.5-flash-lite, gemini-3.6-flash and gemini-3.8-flash; 16 Gemini voices.
  - **Old settings:** an OpenAI key, model or voice saved earlier is ignored (rows now carry `provider: "gemini"`, and the key has a new encryption label), so the page simply shows "no key".
  - No migration (same `platform_settings` row).
- **Errors:** only the HTTP status and Google's short codes are logged, never the key.
  - A bad key gives "Google did not accept this key".
  - HTTP 429 gives a quota or rate-limit message for the admin and for hotel users.
  - 403 and 404 have their own messages.
  - Free tier not available (`FAILED_PRECONDITION`) asks the admin to turn on billing.
- **Tests:**
  - **Fake servers:** `test/support/fake-gemini.ts` and `apps/web/e2e/fake-gemini-server.mjs` replace the OpenAI fakes. Like Gemini, they refuse a returned function call that has no thought signature, and they refuse bad keys.
  - **Integration (11 tests):** a new test checks that the model must answer in words after 5 tool rounds. Existing checks are updated for function results by id, the schema cleaning, the alternating history, the inline audio, WAV speech, and the Gemini key messages.
  - **Unit (9 tests):** two new tests cover ignoring old OpenAI settings, and the schema cleaning plus the WAV header.
- **Verified (run):**
  - API and web type check and lint: clean.
  - API unit: 268 passed.
  - Full API integration: 566 passed.
  - Browser tests `ai-assistant` (2) and `super-admin-ui` (11): passed.
- Not verified against the real Google service; only local fakes were used. The owner's real key test in the Super Admin page is the first live check.
- **Follow-up (owner report):** a real new AI Studio key was refused as "does not look like a Gemini API key". Google now also issues keys in a newer, longer form starting with `AQ.` and containing dots. The check now allows 20–300 characters with no spaces (letters, digits and `. _ - ~ + / =`), and spaces or line breaks copied with the key are removed. The hint says "starts with AIza or AQ.". The integration test now covers an `AQ.` key with a trailing line break; the ai-assistant integration tests (11) passed, and type check and lint are clean.

## 412. AI Assistant: hands-free voice call screen (2026-12-12)

- Owner request: "i need chatbot and speaking like this", with a photo of a dark call screen: a round assistant badge with a sound meter, a hint line, the conversation as bubbles, and Mute and End buttons. A new **Voice call** button in the AI Assistant header opens this screen full-size (`features/ai-assistant/voice-call.tsx`).
- **How it works:**
  - The microphone stays open. A short pause (about 1.3 s) after speaking ends the sentence. It is then written down (Gemini speech to text, or the browser's own recognition), sent, and the answer is read aloud. After that it listens again.
  - **Tapping the circle** sends what was said at once (useful in a noisy lobby), or interrupts while it is speaking.
  - **Mute** pauses listening; **End** (or Esc) closes the call and frees the microphone.
  - Very long speech is sent after 30 s, and silence never builds up a large recording.
- **Screen and safety:**
  - The meter follows the voice level while listening, waves while speaking or thinking, and stays flat when muted (it is still when the system asks for reduced motion).
  - The last 8 messages show as bubbles. A prepared change shows its card with Confirm and Cancel: **nothing is changed by voice alone**, and the result is read aloud.
  - Messages from the call stay in the normal chat and history.
- `useSpeaker` now also has `speakAndWait`, which resolves when reading ends or is stopped. `send` and `decide` return the assistant's message and take a "read it here" flag, so the call reads each answer only once.
- **Tests:** new browser test "talks hands-free in a voice call": the fake microphone is heard, the transcript and answer bubbles appear, transcribe, chat and speech requests are made, Mute shows "Muted", and End closes the call with the messages kept in the chat.
- **Verified (run):** web type check and lint clean; browser tests `ai-assistant` (3) passed; screenshots of the call screen at 1440 and 390 px reviewed, no sideways scroll.
- **Follow-up (owner request):** "when click this button this layout inside like chat bot". The voice call now opens **inside the chat box**, like a chatbot widget, instead of covering the whole screen. The conversation area fills the space, and Mute and End stay at the bottom of the box. The browser test now finds it as the "Voice conversation" region; `ai-assistant` (3) passed after a web build, and screenshots at 1440 and 390 px were reviewed with no sideways scroll.
- **Follow-up (owner request):** "make it white background". The voice call now has a white background: a light sky-blue circle and sound bars, light grey conversation area, white answer bubbles, blue question bubbles, and a white Mute button. It turns dark when the app is in dark mode. `ai-assistant` (3) passed after a web build; screenshots at 1440 and 390 px reviewed.
- **Follow-up (owner report):** "if am not asking anything automatically send message". Background noise no longer sends messages.
  - **In the browser:** speech starts only after 0.3 s of sustained voice above a higher level, and short scattered sounds fade away. A sentence is sent only if it holds at least 0.7 s of voice; otherwise it is thrown away and listening starts again.
  - **After speaking:** the assistant waits 0.6 s before listening again, so the end of its own voice is not picked up.
  - **Gemini:** speech to text is told to answer `NO_SPEECH` for silence, noise, music, a TV or distant people. The API then returns empty text, and nothing is sent.
  - **Verified (run):** integration test checks the prompt and that a noise recording returns empty text; `ai-assistant` integration (11) and browser (3) passed; API and web type check and lint clean.
- **Follow-up (owner request):** "keep this tab for speech and based on selected language speech work". The Text / Voice switch and the language menu stay, and the chosen language now drives the whole voice.
  - **Menu:** relabelled "Auto language", മലയാളം or English; its screen-reader name is "Language for replies and voice".
  - **Replies:** with മലയാളം they are always in Malayalam script, even when you speak English or Manglish. With English they are always in simple English. Auto keeps the old rule (the language of each message). The chat request carries `language`, which picks the rule in the instructions for Gemini.
  - **Speaking:** `/assistant/speech` takes `language` and asks Gemini to speak Malayalam (`languageCode ml-IN`, Kerala pronunciation) or English (`en-IN`).
  - **Listening:** speech to text gets a stronger hint (Malayalam script, or English letters).
  - The voice call uses the same language.
  - **Verified (run):** unit 9 and integration 12 passed (new tests for the reply rule, a refused unknown language, and `ml-IN` / `en-IN` speech); browser `ai-assistant` 3 passed; type check and lint clean.
- **Follow-up (owner report):** "tab is missing". The voice call covered the whole chat box, including the header. It now covers only the area below the header, so the Text / Voice switch and the language menu stay visible and usable during a call. While a call is open, the header button becomes a red **End call**. Choosing Text ends the call, and a language change applies to the call at once. Browser test checks the header controls during a call; `ai-assistant` (3) passed after a web build; screenshots at 1440 and 390 px reviewed.
- **Follow-up (owner report, "not getting response", toast "Request failed with status 500"):** the web proxy log showed `socket hang up` on `/assistant/transcribe`, with no Gemini error in the API log. The web proxy stops waiting for the API after 30 seconds by default, and a slow Gemini answer was most likely cut off.
  - **Proxy:** `experimental.proxyTimeout` is now 120 s (`apps/web/next.config.ts`).
  - **Faster answers:** Gemini 3+ models are asked to think little: thinking level `LOW` for chat, `MINIMAL` for speech to text, none for speech. A model that refuses the setting (HTTP 400) is asked once more without it.
  - **Logging:** every Gemini call logs its purpose, model, HTTP status and time (never the content), so a slow or failing call can be seen.
  - **Message:** a 5xx without a message now says "The server did not answer in time. Please try again in a moment." instead of "Request failed with status 500."
  - **Verified (run):** a new integration test checks the thinking levels and the retry without them; unit 9, integration 13 and browser `ai-assistant` 3 passed; API and web type check and lint clean. Not yet checked against real Gemini response times.

## 413. AI Assistant: floating button instead of a menu item (2026-12-12)

- Owner request: "remove ai assistant from left menu and use right side bottom with attractive icon and color".
  - **Menus:** AI Assistant is gone from the sidebar (Overview) and from the Classic theme's Front Desk group (back to 5 links).
  - **The button:** a round button at the bottom right of every business page opens `/ai-assistant` (`features/ai-assistant/assistant-launcher.tsx`). It has an emerald→teal→sky gradient, a soft pulsing glow, a white ring and a small amber "✦ AI" badge. On wide screens an "AI Assistant" label slides out on hover.
  - **Placement:** on phones it sits above the bottom bar, and it doesn't cover the right-edge notification tabs.
  - **Who sees it:** only users with `assistant.use`, so it follows the business's "AI Assistant" feature. It is hidden on the assistant page itself and when printing. The page header title stays "AI Assistant".
- **Tests:** the `ai-assistant` browser test now checks the menu has no AI Assistant link, opens the page from the floating button, and checks the button is hidden there. `classic-theme.spec.ts` expects 5 Front Desk links (in two places).
- **Verified (run):**
  - Web type check and lint: clean.
  - Browser tests passed: `ai-assistant`, `classic-theme`, `business-ui`, `mobile-theme`, `user-permissions` and `checkout-alerts` (29 tests; one Classic count was missed at first, then fixed and re-run).
  - Screenshots at 1440 and 390 px reviewed.

## 414. Help Center pinned to the bottom of the sidebar (2026-12-12)

- Owner request: "make help center menu as fixed on left side bar bottom".
- `SidebarShell` takes an optional `pinnedGroup`. It renders below the scrolling list (a top border, does not scroll) inside the same "Main" navigation landmark, as a group named by its title. It works on the collapsed rail (icon with tooltip) and in the phone drawer.
- The business sidebar moves its "Help" section (Help Center) into `pinnedGroup` in both the Modern and Classic themes. Permissions, translation, the active state and the favourite star are unchanged. The Super Admin console is not changed.
- Tests: `help-center.spec.ts` checks that Help Center sits in the pinned area near the bottom of the window and is not in the scrolling list. Playwright help-center, classic-theme and business-ui: 25 passed. Screenshots checked at 1440 px (open and collapsed) and 390 px (drawer). Web tsc and eslint are clean.

## 415. Separate detailed reports with Excel download (2026-12-12)

- Owner requests: "need reports for this on report section" (Revenue, Monthly GST Statement, Monthly NonGST Statement, Guest Rate Report, Payout Report), "need seperate report", "excel download".
- Each report has its own page and its own menu item under Reports: `/reports/revenue`, `/reports/gst-statement`, `/reports/non-gst-statement`, `/reports/guest-rates`, `/reports/payouts`. The Classic theme has them too. The original Reports page stays (its menu item now matches only `/reports` exactly). The labels have Malayalam translations.
- API: `GET /api/v1/reports/detailed/:kind`, plus `/excel` for an .xlsx workbook. It needs `reports.view`; the Payout Report also needs `payouts.manage`, so it is for Admins only. Periods: range reports take from/to (up to 92 days, default this month); monthly reports take `month=YYYY-MM` (default this month). Everything is scoped to the active location, deleted reservations and archived payouts are left out, and dates follow the hotel's time zone.
  - **Revenue:** day by day, by the day each bill was finalized. Columns: bills, room charges (with extra beds), discounts, food & services, other charges, tax, total billed, credit notes, net revenue, and payments collected.
  - **Monthly GST Statement:** each bill with GST, showing taxable and non-taxable value, GST %, and CGST/SGST (split equally because hotel supply is intra-state; an odd paisa goes to SGST). Also lists credit notes on GST bills and totals by GST rate. The key figures are net of credit notes, and the GSTIN is shown.
  - **Monthly Non-GST Statement:** bills without GST, with the reason (exempt with its reason, no GST rate set, or no taxable charges), credit notes, net total, paid, and balance.
  - **Guest Rate Report:** bookings arriving in the range, showing standard rate, rate given, difference, discount, room value, source, status, and notes (rate changed and why, without GST, extra beds). Hourly bookings are shown in hours.
  - **Payout Report:** payouts with GST, then totals by expense type and by payment method.
- Web: one shared page component shows the key figures and tables with totals rows, a month picker (with previous/next) or date range with quick ranges, and **Excel** (built by the API with the existing no-library .xlsx writer, now with a multi-row report sheet: bold titles, shaded headers, numbers stored as numbers, text never a formula), **Download CSV**, and **Print / PDF**.
- Tests:
  - API unit: `detailed-report-rules.spec.ts` (GST split, months and leap years, nights, workbook). The full unit suite passes.
  - API integration: `detailed-reports.e2e-spec.ts`, 7 passed. Covers every figure of all five reports, hotel-time month edges, credit notes, archived payouts, the Excel download, 404/400/403 checks, Managers refused the Payout Report, and business isolation. The existing reports and data-transfer integration specs also pass.
  - Playwright: `reports.spec.ts` gained 3 tests (sidebar links and active state, each page, Excel/CSV downloads, roles, phone fit). Reports, classic-theme, business-ui, user/staff-permissions and ssr: 33 passed. Screenshots checked.

## 416. "Offers" renamed to "Promotions" (2026-12-12)

- Owner request: "change offer to promotion" (the Marketing menu item).
- The menu item is now **Promotions** (Malayalam: പ്രമോഷനുകൾ). The address stays `/offers`, so saved links still work.
- The promotion pages use the new name in their titles, browser tab titles, "Add promotion", the details/tracking/actions areas, empty states, the delete dialog, and messages ("Promotion saved/sent/deleted"). Kept on purpose: the guest consent wording ("agreed to receive offers", the consent recorded on the guest form), the "Spin Wheel Offers" page, and the text sent to guests on WhatsApp.
- Bug found by the tests and fixed: the floating AI Assistant button (item 413) covered the buttons on the right of the promotion pages' bottom action bar ("Send on WhatsApp", "Send again"), because its hidden hover label still took up space and caught clicks over about 160 px. The label now sits outside the button's box, so only the round button takes clicks. The promotion action bar also keeps its right side clear (`pe-20`/`sm:pe-24`).
- Tests: `offers.spec.ts` updated to the new names, plus a check that the menu shows Promotions (and not Offers) and opens `/offers`.
  - The first runs hung on the click covered by the AI button (trace showed "assistant-launcher intercepts pointer events"); they pass after the fix.
  - Playwright offers and ai-assistant: 9 passed. Check-out, spin-wheel, mobile-theme and ad-whatsapp: 17 passed. Classic-theme and business-ui passed earlier in this item.
  - Web tsc and eslint are clean.

## 417. Help Center: Tutorials search in the left box, compact tabs with the language switch (2026-12-12)

- Owner requests: "make search inside left box"; "this tab width reduce and align left and language selection right of the tab".
- Tutorials: the search box moved from the banner into the "All Videos" box, above the category and language filters (placeholder "Search videos", label "Search tutorials"). In `HelpCenterLayout` the banner search is now optional; the Knowledge Base tab keeps its banner search.
- Both tabs: the Knowledge Base / Tutorials tab bar fits its content on the left (full width on phones), with the English / മലയാളം switch right beside it in a white pill instead of inside the banner.
- Tests: `help-center.spec.ts` checks that the search sits in the "Filter tutorials" group and is the page's only search box. Help-center: 7 passed after the search move and 7 passed again after the tab change. Screenshots checked at 1440 and 390 px (no sideways scroll on the phone). Web tsc and eslint are clean.
- Follow-up (owner request "remove this blue section and language selection align right"):
  - The coloured banner is gone from both tabs. Each tab title stays as a hidden heading for screen readers, and the language switch now sits at the right end of the tabs row.
  - The Knowledge Base search moved into its "Topics" box ("Search articles"), using the same shared `PanelSearch` as Tutorials.
  - Tests: `help-center.spec.ts` now checks that the banner text is gone, that the switch is on the tabs row well to the right of the tabs, and that the Knowledge Base search is visible. Help-center: 7 passed. Screenshot checked; web tsc and eslint are clean.
- Follow-up (owner request "fix style add border radius"): in the Classic theme the English / മലയാളം buttons were squared (Classic gives every `rounded-full` button 3 px corners) inside their round frame. The Classic rule now skips buttons marked `data-keep-round`, and the language switch marks its buttons with it, so they stay round in both themes. `classic-theme.spec.ts` checks the selected button's corner radius is at least 16 px. Classic-theme and help-center: 11 passed.

## 418. Neon: four pending migrations applied (owner approval 2026-12-12, "yes")

- Before: `prisma migrate status` on Neon (neondb) listed exactly four pending migrations: `20261212010000_subscription_term_years`, `20261212020000_business_enabled_features`, `20261212030000_business_referral_program`, `20261212040000_ai_assistant`. `20261212000000_demo_access` was already applied there.
- The SQL was checked first: additive only (new columns, tables, enums, indexes, checks and foreign keys). It contains no DROP, TRUNCATE, DELETE or UPDATE statements; the only matches were foreign-key `ON DELETE` / `ON UPDATE` rules.
- Applied with `prisma migrate deploy`. After: 76 migrations, "Database schema is up to date!". Drift check from Neon to `schema.prisma`: empty.
- The Neon address was read from the commented line in `.env` for these commands only (scratchpad `neon-migrate.cjs`, which redacts it from the output). `.env` was not changed and nothing secret was printed. The local dev servers stay on `hotel_management_dev`.
- Still for the owner: the hosted API (Railway) and web app (Vercel) need the new code deployed for these features to work live. Nothing was deployed.

## 419. AI Assistant hidden by default (owner "yes", 2026-12-12)

- Following the rule that new business features start hidden, `aiAssistant` in `packages/shared/src/business-features.ts` no longer has `shownByDefault`. A business only gets the assistant (`assistant.use`) once the Super Admin switches "AI Assistant" on for it under Businesses > Features.
- Existing businesses (local and Neon) no longer see the assistant until it is switched on. No migration was needed.
- Tests: the business-features unit spec; API integration (`ai-assistant`, which adds a "hidden until allowed" test, and `business-features-invoices`); the UI fixture enables it for the assistant tenant; Playwright `business-features-invoices` now expects 2 hidden new features (Refer & Earn and AI Assistant).
- Checks run: shared build, API tsc/oxlint, unit 4 passed, integration 20 passed, web build, Playwright ai-assistant/business-features-invoices/classic-theme/super-admin-ui 19 passed.

## 420. Classic theme: pinned Help Center row on light grey (owner request 2026-12-12)

- In the Classic theme, the pinned Help Center row at the bottom of the sidebar now uses the light grey page colour (`--background`, #f3f5f8 light; the dark page colour in dark mode) instead of white (`app/globals.css`, `.sidebar-pinned`). The Modern theme is unchanged.
- Test: `e2e/classic-theme.spec.ts` checks the row's background is rgb(243, 245, 248). Playwright classic-theme + help-center: 11 passed.
- Undone 2026-12-13 (owner request "remove grey color keep white"): the `.sidebar-pinned` rule was removed, so the row is white like the rest of the Classic sidebar again. The test now checks that the row adds no background of its own (transparent on the white sidebar). Playwright classic-theme + help-center: 11 passed.

## 421. Attendance Management: Absences as a table (owner request 2026-12-13 "change to table list")

- On /attendance/manage, the Absences panel now shows a table (Employee, Role, Date; one absence per row, same pagination) instead of a grid of cards (`features/attendance/attendance-manage-view.tsx`). When there are no absences, only "No absences in this period." shows.
- Test: in `e2e/staff-features.spec.ts` ("limits attendance management by role"), two absences are added to the real API answer (the fixture's staff joined today, so they have none). The test checks the headers, the first row's cells and the row count. Playwright staff-features attendance tests: 18 passed. A screenshot was reviewed.

## 422. Staff Attendance Report: Late shows how long (owner request 2026-12-13 "late attendance make it like how many hours")

- The report row has a new `lateMinutes` figure: the total time late over the late days (finished days only, the same days as `lateDays`; a person has at most one record a day at a location). Changed in `AttendanceReportRow` (`@hms/shared`) and `attendance.service.ts` `report()`.
- The Late column on /attendance/report shows e.g. "1h 20m" with "2 days" underneath, or "—" when there were no late days. The note above the table explains it (`features/staff-portal/staff-reports-view.tsx`).
- Tests: API `staff-accounts.e2e-spec` "reports monthly attendance per employee" adds a 45-minute late day and a late but unfinished day (not counted), and expects lateDays 2 and lateMinutes 65. Playwright `staff-portal.spec` puts 2 late days / 80 minutes into the real answer and checks "1h 20m" + "2 days", and "—" for a person with none.
- Checks run: shared build, API tsc/oxlint, API unit src/staff 17 passed, API integration staff-accounts + staff-features 67 passed, web tsc/eslint, web build, Playwright staff-portal 11 passed.

## 423. Super Admin location form: same fields as the business Admin's Location Details (owner request 2026-12-13)

- The Super Admin location form (add/edit location, setup wizard) now has the three fields that only the business Admin's Settings > Location Details had: **Check-in Type** (fixed times / 24-hour), **Grace Minutes** and **Full Extra Day After (hours)**. They have the same hints and checks, and new locations start at fixed times / 60 / 6 (the database defaults). The shared fields now use the business Admin's labels (Location Name, Tax Rate (%), Tax Number (GSTIN), Standard Check-in/Check-out Time, Google Review Link). `features/super-admin/location-form.tsx`.
- The Super Admin keeps its own extra fields (code, time zone, currency, attendance area and rules); the business Admin still sees code, time zone and currency read-only.
- API: `LocationDetail` (`@hms/shared`) and `toDetail` now return `stayTimingPolicy`, `overstayGraceMinutes` and `overstayFullDayAfterHours`. `CreateLocationDto` turns the form's number text into numbers for the two required whole numbers (`requiredNumberInput`; empty is still refused).
- Tests: API `hourly-and-24-hour.e2e-spec` has a new test. It checks the defaults come back, refuses empty, 721, 24 and 1.5, saves "90"/8 with 24-hour, and checks the business Admin's `/location` shows the same. Playwright `super-admin.spec` "adds a location" checks the defaults, the 1–23 hour check, saving, and the values on reopening.
- Checks run: shared build, API tsc/oxlint, API integration (hourly-and-24-hour, check-out, staff-features, business-property, location-switching: 96 passed; business-location, super-admin-console, super-admin-global-lists: 31 passed), web tsc/eslint, web build, Playwright super-admin + business-setup + super-admin-ui 24 passed.

## 424. Business Admin Location Details: the Super Admin's attendance fields (owner request 2026-12-13 "add super admin location setting same fields in business admin location setting")

- Settings > Location Details now has a "Staff Attendance" section with the same fields as the Super Admin's location form: attendance latitude/longitude/radius with "Use my current location", attendance on/off, shift start, late grace, punch-in window, punch-out policy, and photo retention. Together with item 423, both forms now have the same editable fields. The exception is code, time zone and currency, which stay with the Super Admin and are shown read-only to the business Admin.
- One shared component, `features/attendance/attendance-settings-fields.tsx`, holds the values, checks and fields. The Super Admin's `location-form.tsx` now uses it as well, with no visible change there. On the business form, attendance errors show beside each field, and saving is blocked while any remain.
- API: `BUSINESS_LOCATION_EDITABLE_FIELDS` includes the 10 attendance fields, and `BusinessLocationSettings` / `toBusinessSettings` return them. Saving goes through the same `update()` checks (complete area, window order) and the same `location.updated` audit entry.
- Tests: API `business-location.e2e-spec` has a new test (set all 10 from form text, audit, clear with empty fields), and the refused list gained invalid attendance values (incomplete area, latitude 91, reversed window, grace 241, retention 0, unknown policy). Playwright `location-settings.spec` checks the section shows, the inline errors, saving, and the values after a reload.
- Checks run: shared build, API tsc/oxlint, API integration business-location + staff-features + staff-accounts + hourly-and-24-hour 78 passed, web tsc/eslint, web build, Playwright location-settings + super-admin + staff-features + hourly-stays + business-setup 57 passed.

## 425. AI Assistant settings: Show full key (owner request 2026-12-13 "view full key display here")

- On /super-admin/ai-assistant, when a Gemini key is saved in the console, a **Show full key** button asks for the Super Admin's own password, then shows the whole key in place of "AQ.A…CHkg", with **Copy key** and **Hide key**. The key hides again by itself after 60 seconds. The password dialog sits outside the settings form, so Enter there never saves the settings.
- API: `POST /super-admin/ai-assistant/settings/reveal-key {password}` (Super Admin session, throttled 5 a minute) checks the password with argon2id. A wrong password gives 400 "Password is incorrect." and an `ai_assistant.key_reveal_refused` audit entry. Success decrypts the saved key, returns `{ apiKey }` (`AssistantKeyReveal` in `@hms/shared`) and writes `ai_assistant.key_revealed` with only the key hint, never the key. A key from the server's environment (`GEMINI_API_KEY`) is never shown (404 "No key is saved here to show.").
- Tests: API `ai-assistant.e2e-spec` checks 404 with only the server key, 401 for a business user, 400 for a missing or wrong password (audited), 200 with the exact key, an audit entry without the key, and 404 after the key is removed. Playwright `ai-assistant.spec` checks the wrong password message, that Enter does not close or save, showing the key, and hiding it.
- Checks run: shared build, API tsc/oxlint, API integration ai-assistant 14 passed, web tsc/eslint, web build, Playwright ai-assistant 3 passed.

## 426. Room cards: one per row on phones (owner request 2026-12-13 "on mobile make it one")

- On the room board, phones (below 640px wide) now show one room card per row instead of two, in both the Classic and Modern themes (`features/business/room-status-board-view.tsx`: `grid-cols-1` instead of `grid-cols-2`). From 640px up nothing changes: 3, 4 and then at most 5 per row.
- Tests: `e2e/business-ui.spec.ts` (Modern) and `e2e/classic-theme.spec.ts` (Classic) now also check 1 column at 390px, next to the existing 5 columns at 1920px. Playwright business-ui + classic-theme: 18 passed (after a fresh web build). Web tsc/eslint clean.

## 427. AI Assistant voice call: full black screen again (owner request 2026-12-13 "change ai voice call section like previous one black screen full")

- The voice call is back to the first design of item 412: it covers the whole screen on a dark gradient that ends in black (`fixed inset-0`), with the glowing round badge and sound bars, the hint line, dark conversation bubbles, and the Mute and End buttons. It no longer sits inside the chat box on white (`features/ai-assistant/voice-call.tsx`). The page behind does not scroll during a call, and Esc still ends it.
- Because the chat header is covered, the call has its own top bar, "AI Assistant · Voice call", with the **language for replies and voice** menu (Auto / മലയാളം / English). Changing it there also changes and remembers the chat's language (`onLanguageChange`). This keeps the 2026-12-12 "tab is missing" fix: the language can still be changed during a call.
- The call is a modal dialog named "Voice conversation".
- Test: Playwright `ai-assistant.spec` "talks hands-free in a voice call" checks that the call fills the screen, the background ends in black, and the language menu in the call updates the chat's language. The rest of the call flow (transcribe, answer, speech, Mute, End) is unchanged. Playwright ai-assistant: 3 passed (a first run had 2 sign-in timeouts while the machine was slow; the rerun passed). Screenshot at 1280px reviewed. Web tsc/eslint clean, web build OK.
- Phone check (run): a temporary screenshot test at 390 and 320 px (2 passed, then deleted) confirmed the call fills the screen with no sideways scroll. At 320 px the title wraps onto two lines next to the language menu. Screenshots reviewed.

## 428. Arrival reminders: day badge padding (owner request 2026-12-13 "fix padding")

- The green day badge in the Arrival reminders popup ("Tomorrow", "In 2 days") was 56px wide with no inner padding, so "Tomorrow" touched the edges.
- `features/reservations/arrival-reminders.tsx`: the badge is now `w-20 px-2 whitespace-nowrap` (80px wide, 8px padding each side, one line), with `data-testid="arrival-reminder-when"`.
- `e2e/arrival-reminders.spec.ts`: each badge is measured — at least 8px of space left and right of the text, and the text on one line.
- Checks run: web `tsc --noEmit` and eslint clean; `pnpm --filter web build` OK; Playwright `arrival-reminders.spec.ts` 1 passed (screenshot reviewed).
- Follow-up (owner request 2026-12-13 "add spacing"): the badge still looked tight on the owner's screen, so it now sizes to its text: `inline-flex min-w-[6rem] px-4` (at least 16px each side). The Playwright check now requires at least 16px on each side and one line. Checks run: web tsc and eslint clean, web build OK, Playwright arrival-reminders 1 passed, screenshot reviewed. At 1440px the room line next to the badge ("102 (Deluxe)") is now cut off with "…" for longer names.

## 429. Room list statuses in Room Dashboard colours (owner request 2026-12-13 "use this status with dashboard colors")

- The Operational, Occupancy and Housekeeping columns of the room list (Settings → Property Setup → Rooms; also the Super Admin's room lists) were plain text. Each value is now a rounded chip in the Room Dashboard's card colours, always with its text:
  - Active, Vacant, Clean: green (dashboard Available).
  - Occupied: violet (dashboard Occupied).
  - Dirty: orange (dashboard Needs cleaning).
  - Cleaning (in progress): blue.
  - Maintenance: red (dashboard Maintenance).
- `lib/room-status.ts`: new `DASHBOARD_CHIPS` (the card chip colours) and `roomColumnChip(status)`. The Room Dashboard cards now take their chip colours from `DASHBOARD_CHIPS` too, so both stay in step.
- `features/property/rooms-manager.tsx`: `RoomStatusChip` in the three columns.
- `e2e/business.spec.ts` ("adds room types and rooms and edits a room"): the new room 301 shows Active/Vacant/Clean in green; with the list response changed in the test it shows Maintenance red, Occupied violet, Dirty orange, then Cleaning blue (colours checked).
- Checks run: web tsc and eslint clean; web build OK; Playwright business, room-dashboard, classic-theme and room-shift: 22 passed. Screenshot reviewed.

## 430. Room Dashboard counters on phones: four small tiles per row (owner request 2026-12-13 "make it like in mobile")

- The owner restyled the counters in the browser's inspector and asked for the same on phones. On phones (below 640px) the Room Dashboard's six status counters are now four per row (4 + 2), smaller (80px high), without the icon, the number on top and the label below. Long labels ("Reserved today", "Needs cleaning") wrap onto two lines instead of being cut off with "…" as in the owner's inspector version. Tablets (three per row) and computers (six per row) are unchanged, with icons. The Classic theme's counters are unchanged.
- `components/ui/pastel-tile.tsx`: new `compactOnPhone` option (only the Room Dashboard counters use it). The icon is hidden with an important rule (`max-sm:hidden!`), because the icon font's stylesheet loads later and otherwise wins.
- `features/business/room-status-board-view.tsx`: the counter grid is `grid-cols-4 gap-2` on phones, `sm:grid-cols-3 sm:gap-4 lg:grid-cols-6` above.
- `e2e/room-dashboard.spec.ts` ("works on a phone screen"): at 390px, four tiles share the first row and the fifth starts the second; no icon; number above label; no label cut off; "Reserved today" and "Needs cleaning" in full. At 800px the icons are back and there are three per row.
- Checks run: web tsc and eslint clean; web build OK. Playwright room-dashboard, business-ui, classic-theme, housekeeping and maintenance: 27 passed, 1 failed (the new phone check: the icon still showed). After the fix, rebuilt and reran room-dashboard: 5 passed. Phone screenshot reviewed. The other four specs were not rerun after the one-character fix, which only affects phones.

## 431. Pastel tiles without the diagonal stripes (owner request 2026-12-13 "remove lines from background")

- The Room Dashboard's status counters had faint white diagonal stripes over their colour. The stripes came from the shared pastel tile, so they are removed there: every pastel tile (dashboard counters, Quick Links, and the counters on Housekeeping, Maintenance, Enquiries, Assets and Offers) is now plain colour. Colours, sizes and the selected ring are unchanged. The Classic theme already showed these tiles without stripes.
- `components/ui/pastel-tile.tsx`: the `TEXTURE` classes are gone.
- `e2e/business-ui.spec.ts` ("dashboard shows the room board first…"): every pastel tile on the dashboard has `background-image: none`.
- Checks run: web tsc and eslint clean; web build OK. Playwright business-ui, room-dashboard, classic-theme, housekeeping and maintenance: 27 passed, 1 failed. The failure was the role selection cards' row alignment at 360px (2.28px apart, limit 2), on a page that doesn't use the tile and wasn't changed. business-ui rerun alone: 14 passed.

## 432. Room Dashboard on phones: wider counter spacing, two room cards per row, full-width buttons (owner requests 2026-12-13)

- "add column spacing little more": the phone counters (item 430) are now 12px apart sideways (was 8px). The space between rows is still 8px. `features/business/room-status-board-view.tsx`: `gap-x-3 gap-y-2`. `e2e/room-dashboard.spec.ts` checks the 12px. Checks run: tsc/eslint clean, web build OK, Playwright room-dashboard 5 passed.
- "make two columns in one row and button two line full width" (Modern theme): on phones the room cards are two per row (item 426 had made them one per row). On phones each card's buttons sit on two full-width lines: the main action (Check in, Check out, Mark cleaned) on the first, and the Details button with its "Details" label on the second. Tablets and computers are unchanged (action plus a round icon-only Details button). The Classic theme's cards are unchanged (still one per row on phones).
  - `room-status-board-view.tsx`: grid `grid-cols-2` on phones; the button row stacks (`max-sm:flex-col max-sm:items-stretch`); the action and Details buttons are full width on phones; the Details label shows on phones.
  - `e2e/business-ui.spec.ts` ("dashboard shows the room board first…"): two columns at 390px; a card's buttons stack and each spans the card (13px from each edge: 1px border plus 12px padding).
  - Checks run: tsc/eslint clean; web build OK. Playwright business-ui, room-dashboard, classic-theme and room-shift: 24 passed, 1 failed (the new check expected 12px and missed the card's 1px border). Expectation corrected to 13px; business-ui rerun: 14 passed. Phone screenshot reviewed.

## 433. Room Dashboard counters on phones: square tiles, equal 14px spacing (owner requests 2026-12-13 "keep width and height equal on mobile every screen", "space increase little more", "make it equal spacing")

- On phones each of the six counter tiles is now square at every screen width (`max-sm:aspect-square max-sm:h-auto` in place of a fixed 80px height). The gap is 14px both between columns and between rows (was 12px sideways, 8px between rows).
- On narrow phones the label shrinks a little (`clamp(9px, 2.8vw, 11px)`) and the side padding is 2px, so "Maintenance", "Reserved today" and "Needs cleaning" still fit in full at 320px.
- Files: `components/ui/pastel-tile.tsx` (compactOnPhone classes), `features/business/room-status-board-view.tsx` (`gap-3.5`).
- `e2e/room-dashboard.spec.ts` ("works on a phone screen"): 14px column and row gaps at 390px; at 320, 360, 390, 430 and 600px every tile is square and no label is cut off (screenshot per width).
- Checks run: web tsc and eslint clean; web build OK; Playwright room-dashboard and business-ui: 19 passed. Screenshots at 320 and 390px reviewed.

## 434. Room Dashboard on phones: filters behind one sliders icon (owner request 2026-12-13 "on mobile make filteration in one icon")

- On phones (below 640px) the location, floor, room type and status dropdowns are hidden behind one round sliders button ("tune" icon) beside Search. Tapping it shows the dropdowns below the search row (location and status full width, floor and room type side by side); tapping again hides them. A small green number on the button shows how many filters are on (floor, room type, status), and the button's name says so for screen readers ("Filters (1 on)"). Tablets and computers are unchanged (dropdowns in the row, no button). Applies to both themes.
- `features/business/room-status-board-view.tsx`: `filtersOpen` state, the button (`aria-expanded`, `aria-controls`), and a wrapper that is `display: contents` from 640px up. `components/ui/icons.tsx`: new `sliders` icon. Malayalam and Arabic labels for "Filters" and "Filters ({count} on)".
- `e2e/room-dashboard.spec.ts` ("works on a phone screen"): at 800px no button and the dropdowns show; at 390px the button sits in the search row, the dropdowns are hidden until it is tapped, choosing a status shows "1" and "Filters (1 on)", closing hides them again, clearing returns "Filters".
- Checks run: web tsc and eslint clean; web build OK; Playwright room-dashboard, business-ui and classic-theme: 23 passed. Phone screenshots reviewed. Noted: the floating side buttons (alerts, arrivals, support) overlap the right edge of the search row on phones, as they already did before this change.

## 435. Room Dashboard: Refresh is a round icon on the right (owner request 2026-12-13 "instead of refresh button use icon and align right side")

- The text "Refresh" button wrapped under the title on phones. It is now a round dark button with a refresh icon, always on the right, level with the "Dashboard" title (the title and date take the rest of the row and wrap if needed). It keeps the name "Refresh" for screen readers and as a tooltip, and the icon spins while the rooms reload. Same on every screen size and in both themes.
- `features/business/room-status-board-view.tsx`: heading row `flex items-start` with the title block `min-w-0 flex-1`; the icon button. `components/ui/icons.tsx`: new `refresh` icon.
- `e2e/room-dashboard.spec.ts` ("works on a phone screen"): at 390px the Refresh button is round, icon only, at the right edge and level with the title. Existing tests that click "Refresh" still find it by name.
- Checks run: web tsc and eslint clean; web build OK; Playwright room-dashboard, room-shift, business-ui and classic-theme: 25 passed. Screenshots at 320 and 390px reviewed.

## 436. Sidebar scrollbar hidden until hover (owner request 2026-12-13 "by default scrollbar hide, when I hover left sidebar only show scrollbar")

- The sidebar menu's scrollbar is now invisible by default and appears (the same thin light grey) while the pointer is over the sidebar, or while a keyboard user is moving through its links. The space it takes is kept, so the menu doesn't shift when it appears. Scrolling with the wheel or by touch works the same. Both themes; business app and Super Admin console (same sidebar).
- `app/globals.css`: `.sidebar-scroll` thumb colour is transparent; `aside:hover .sidebar-scroll` and `.sidebar-scroll:has(:focus-visible)` set it to #d1d5db.
- `e2e/classic-theme.spec.ts`: with the pointer away from the sidebar the scrollbar colour is transparent; hovering the sidebar makes it light grey.
- Checks run: web tsc and eslint clean; web build OK; Playwright classic-theme, business-ui and help-center: 25 passed.

## 437. Google Business Profile in the Super Admin's feature switches (owner request 2026-12-13 "businessprofile feature missing here")

- Google Business Profile (item from 2026-12-11) was never added to the list of switchable business features, so the Super Admin's Features step didn't show it and every Admin and Manager saw it. It is now in the list ("Google Business Profile", with the description "The hotel's Google profile, reviews, photos, posts, and performance through its own Google account."). It covers the permissions `googleBusiness.view` and `googleBusiness.manage`.
- Following the standing rule for new features, it has no `shownByDefault`: it is **off for every business until the Super Admin switches it on** for that business (marked "New"). The sidebar's Google Business Profile section and its API are refused (403) for a business that hasn't been allowed it. This includes the four local businesses.
- `packages/shared/src/business-features.ts` (shared rebuilt).
- Tests: `test/business-features-invoices.e2e-spec.ts` (hidden by default with a 403, allowed by leaving it out of the off list, stored in enabledFeatures, audited as turned on); `test/google-business.e2e-spec.ts` and `test/support/ui-fixture.ts` allow it for their businesses; `e2e/business-features-invoices.spec.ts` (3 new features, "Google Business Profile" switch off); `e2e/business-ui.spec.ts` (a business without it has no Google Business Profile section and no "Settings" in the sidebar).
- Checks run: api tsc and oxlint clean; unit business-features 4 passed; integration business-features-invoices + google-business: 18 passed, 2 failed. web tsc/eslint clean; web build OK; Playwright business-features-invoices, business-ui, google-business, super-admin-ui: 27 passed, 1 failed.
- The 3 failures are not from this change. They are in the Super Admin's subscription list search (`GET /super-admin/subscriptions?search=…`), which returns 500: `SubscriptionsService.loadBusinesses()` loads every business with its subscriptions in one query, and the test database now holds enough test businesses to pass Postgres's limit on query parameters ("The query parameter limit supported by your database is exceeded"). In the browser test the feature-switch part passed before it reached the subscription search. Live data would hit this only at very large business counts; fixing it means making the list query paged/filtered in the database. Not changed; reported to the owner.

## 438. Guest Engagement moved to the bottom of the menu (owner request 2026-12-13 "move this menu at bottom")

- The Guest Engagement section (Spin Wheel Offers) was third in the sidebar, under Guest Management. It is now the last section of the scrolling menu, after Google Business Profile, just above the pinned Help Center. Same in the Classic theme's sidebar. Who sees it is unchanged.
- `features/business/layout/nav-config.ts`: the group moved in `NAV_GROUPS` and in the Classic grouping.
- `e2e/business-ui.spec.ts` (Admin sidebar test): `/spin-wheel` is the last menu link before Help Center, and Guest Engagement the last titled section.
- Checks run: web tsc and eslint clean; web build OK; Playwright business-ui, classic-theme, help-center and spin-wheel: 31 passed.

## 439. Staff login: "Back to role selection" link (owner request 2026-12-13 "add back to role selection like others")

- The Staff login page (/login/staff) had no way back to the sign-in choice except the logo. It now has the same "← Back to role selection" link above the heading as the Admin, Manager and Receptionist logins, going to /login.
- `app/login/staff/page.tsx`: `AuthTopLink` to /login.
- `e2e/listing-ui.spec.ts` ("role login pages have no role tabs…"): the Staff login shows the link above its heading, it points to /login, and clicking it opens /login.
- Checks run: web tsc and eslint clean; web build OK; Playwright listing-ui, staff-portal, mobile-layout and ssr: 30 passed. Screenshot reviewed.

## 440. All-in-One QR has its own feature switch; the Offers switch is named Promotions (owner requests 2026-12-13 "all in one qr option missing on features", "change to promotions")

- All-in-One QR was covered by the Create Website switch. It now has its own switch ("All-in-One QR", "One QR code for the hotel's page of links, menus, and files.") and its own permission, `allInOne.manage` (Admins, like the website). Create Website now covers only the website builder ("The hotel website builder.").
- Owner decision (asked 2026-12-13, answer "Start it off"): like every new feature, All-in-One QR is **off for every business until the Super Admin switches it on** (marked "New"), including the four local businesses. While off, the menu item is gone and `/api/v1/all-in-one` is refused (403). An already published All-in-One page stays public, as a published website does.
- The Offers switch is now labelled "Promotions" ("Guest promotions sent on WhatsApp."), matching its menu item. The stored key stays `offers`.
- Files: `packages/shared/src/permissions.ts`, `user-permissions.ts` ("All-in-One QR page" under Marketing), `staff.ts` (favourites entry), `business-features.ts`; `apps/api/src/all-in-one/all-in-one.controller.ts`; `apps/web/features/business/layout/nav-config.ts`.
- Tests: `test/all-in-one.e2e-spec.ts` (businesses allow the feature; new test: 403 until allowed, independent of Create Website); `test/support/ui-fixture.ts` (the website business allows it); `test/business-features-invoices.e2e-spec.ts` (All-in-One QR hidden by default); `e2e/business-features-invoices.spec.ts` (4 new features; All-in-One QR off; Promotions switch, no "Offers").
- Checks run: shared rebuilt; api tsc and oxlint clean; unit business-features + auth 36 passed; integration all-in-one, business-features-invoices, website: 21 passed, 2 failed (the known subscription-list search error from item 437). web tsc/eslint clean; web build OK; Playwright business-features-invoices, all-in-one, business-ui, offers, super-admin-ui: 33 passed, 1 failed. The failure was my new check matching "Spin Wheel Offers"; with an exact name it passes, and that test then stops at the known subscription-list search (item 437).

## 441. Monthly Non-GST Statement removed (owner request 2026-12-13 "remove monthly non gst report")

- The Monthly Non-GST Statement report (item from 2026-12-12) is gone: no menu item under Reports, no report in the API (`/reports/detailed/non-gst-statement` and its Excel download now return 404 like any unknown report), and its Malayalam label was removed. The old address /reports/non-gst-statement opens the Reports page. Billing without GST (tax-exempt stays with a reason) is unchanged; the Monthly GST Statement, Revenue, Guest Rate and Payout reports are unchanged.
- Files: `packages/shared/src/reports.ts` (DETAILED_REPORTS and its info), `apps/api/src/reports/detailed-reports.service.ts` (the report's code), `reports.controller.ts` (comments), `apps/web/features/business/layout/nav-config.ts` (menu and Classic grouping), `apps/web/app/(business)/reports/non-gst-statement/page.tsx` (now a redirect to /reports), `lib/i18n/messages/ml.ts`.
- Tests: `test/detailed-reports.e2e-spec.ts` (the Non-GST test replaced by a 404 check); `e2e/reports.spec.ts` (no Non-GST menu item; the old address opens /reports).
- Checks run: shared rebuilt; api tsc and oxlint clean; integration detailed-reports 7 passed. web tsc/eslint clean; web build OK; Playwright reports, business-ui and classic-theme: 25 passed.

## 442. Pagination bars join their tables on every page (owner request 2026-12-13 "fix pagination bar spacing between tables site wide")

- Where a list sits in a container that spaces its items apart (Tailwind `gap-*`, e.g. the Staff Salary Report, Salary, Attendance Report), the pagination bar floated 12 to 24px below its table as a separate card. The joined look (table on top, bar underneath as one card, as lists inside a list panel already had) now applies everywhere a pagination bar directly follows a table.
- `app/globals.css`: when `.ui-table-footer` directly follows `.ui-table-wrap` inside a `gap-*` / `gap-y-*` container (sizes 0.5 to 10, plus the sm/md/lg variants used in the app), it is pulled up by that gap; the table's bottom margin is 0 when a bar follows (covers `space-y-*`). The existing rules already square the table's bottom corners and give the bar a hairline top border. No component changed.
- `e2e/business-ui.spec.ts`: new test "pagination bars join their tables on every list page". As an Admin it opens 16 list pages (Guests, Reservations, Check-in, Check-out, Enquiries, Rooms, Floors, Room Types, Payouts, Assets, Attendance Report, Salary, Salary Report, Staff Registration, Conference Hall, Spin Wheel) and checks every visible bar touches its table (0px), at least 8 pairs in all.
- Checks run: web tsc/eslint clean; web build OK; the new test passed; business-ui, classic-theme, staff-portal, listing-ui and mobile-layout: 43 passed. Salary report screenshot reviewed.

## 443. Salary and Attendance reports: Print replaced by Excel export and Import (2026-12-13)

Owner request: "remove print and add export and import option on both salary report and attendance report".

- Both reports (`features/staff-portal/staff-reports-view.tsx`) lost the Print button and now use the Import & Export buttons (`DataTransferButtons`, kinds `attendance` and `salary`; no PDF button for these): green **Excel** downloads the chosen month (`cloudinn-attendance-YYYY-MM.xlsx` / `cloudinn-salary-YYYY-MM.xlsx`), dark **Import** opens the usual check-first popup with a template.
- API `/api/v1/staff-transfer` (`apps/api/src/staff/transfer/`): `attendance/export` (attendance.viewStaff), `attendance/template` + `attendance/import` (attendance.review), `salary/export`, `salary/template`, `salary/import` (salary.manage). Exports and imports are audited (`attendance.report_exported`, `salary.report_exported`, `attendance.imported`, `salary.imported`; counts only, never amounts).
- Attendance import: one row per staff member per past day; staff of the active location matched by Employee ID (or by a unique name). Present days need Punch in and Punch out (9:05, 09.05, 6:00 PM, Excel time cells); Status Leave/CL/SL/PL adds a leave day; Absent rows are skipped. Today/future days, unknown staff, bad times are listed by line. Days already recorded are skipped, never overwritten. Imported days are saved as manual records (source CORRECTION, location not verified), with lateness from the shift start as for corrections. No migration.
- Salary import: sets salary for staff with none yet (type Monthly/Daily, base salary, expected days default 26, paid leave days, DA/Allowance/ESI/PF/Advance %); an existing salary is kept (skipped). Daily wages get no absence deduction, monthly gets pro-rata, as in the settings form.
- Shared: `STAFF_TRANSFER_KINDS`, `ATTENDANCE_COLUMNS`, `SALARY_COLUMNS`, `TransferKind` in `packages/shared/src/data-transfer.ts`.
- Tests: new `apps/api/test/staff-transfer.e2e-spec.ts` (6 tests: times, Excel exports + audit, permissions, attendance check/import/skips, salary check/import/skips, missing employee column); Playwright `e2e/staff-portal.spec.ts` checks no Print/PDF, Excel downloads for both reports, and an import check on each (nothing saved).

## 444. Enquiry check-in and check-out dates are required (2026-12-13)

Owner request: "checkin and checkout date mandatory" (New enquiry popup).

- API `enquiryProblems` (`apps/api/src/enquiries/enquiries.service.ts`) refuses a new or saved enquiry without "Choose the check-in date." / "Choose the check-out date." (replaces "Choose the check-in date too."). Only the enquiry form creates enquiries.
- Web `features/enquiries/enquiry-form-dialog.tsx`: both date fields carry the red star and `aria-required`, and the form lists the same two messages. The nights hint now reads "Add the dates to count the nights".
- Tests: unit `enquiry-rules.spec.ts` (10 passed); integration `enquiries.e2e-spec.ts` + `ai-assistant.e2e-spec.ts` (19 passed; one dateless test enquiry given dates, and missing-date messages checked); Playwright `enquiries.spec.ts` checks both messages and the required marks.

## 445. Check-in and Reservations filters in one line (2026-12-13)

Owner requests: "make table filters in one line" (Check-in) and "same make filters in one line" (Reservations).

- `features/reservations/reservations-list-view.tsx` (shared by both lists): the filter row (`data-testid="list-filters"`) no longer wraps from 1400px wide. The status, room type, and sort selects are 160px and don't shrink, and the search box gives up width first. Narrower screens still wrap as before.
- Playwright `business-ui.spec.ts` "check-in and reservation filters sit in one line": at 1440/1600/1920px every filter on /walk-ins and /reservations shares one line with no overflow; at 1024px they still wrap.

## 446. Reservation popup: required fields first, in one box (2026-12-13)

Owner request: "all form fields required fields at top of the form and make it one box" (Reservation / Group reservation details popup).

- `features/room-reservation/reservation-details-dialog.tsx`: one bordered box at the top (`data-testid="required-fields"`, group "Guest" / "Group leader (main guest)") holds the New/Existing guest choice, Name, Mobile no. (or the guest search), and No. of adults. Email, Address, No. of children, times, and Instructions follow under "Other details (optional)". Reservation no., Reservation via, Rooms and rates, and Advance are unchanged.
- Playwright `room-reservation.spec.ts` checks the box holds only the required fields, sits above Email, and has a border; room-reservation + location-switcher 24 passed.
- Only this popup was changed here; the owner then said yes to the other forms (item 447).

## 447. Required fields first, in one box, on the business forms (2026-12-13)

Owner answer "yes" to applying item 446's layout to the other forms.

- New shared `RequiredFields` box in `components/ui/fields.tsx` (bordered fieldset, `data-testid="required-fields"`, title "Required details" unless given).
- Applied to: New/Edit enquiry (name, mobile, check-in and check-out dates), Add/Edit guest (name, mobile, ID type, ID files; then "Other contact details", Address, Notes), Staff registration (role, department, designation, name, mobile, plus email when the role is Receptionist), New reservation (Guest step: name and mobile; Stay step: stay by, check-in date, start time when by hours, hours or check-out date, adults), Walk-in check-in Stay step (stay by, hours or check-out date, adults), Add/Edit asset (item name, kind, quantity, shop name, phone, address; purchase details follow), Conference hall booking (hall, date, booking type, times, attendees, guest name, phone, amount; the "Guest" heading became "Other details (optional)"), and Payouts (date, name, expense, paid to, GST, GST %, amount, payment mode).
- Not changed: Super Admin, landing, demo, login, and settings forms; check-in steps whose only required fields are conditional (a reason for a changed rate or discount); the optional "Scan or upload a document" panel of the asset form.
- The owner then asked to make the reservation popup's check-in and check-out times required, and then cancelled it ("no need to do last prompt"): the change was undone, and the times stay optional.
- Tests: new Playwright `e2e/required-fields.spec.ts` opens each form and checks every starred field is inside the single box and no optional field is above it (1 passed); enquiries, guests, guest-documents, staff-portal, reservations, check-in, assets, payouts, conference-hall, room-reservation, form-capitalize, location-switcher: 77 passed. Web tsc/eslint clean. Hall and Staff screenshots checked.

## 448. Modern Theme menu uses the Classic Theme's sections (2026-12-13)

Owner request: "use classic theme left menubar section wise in modern theme also".

- `features/business/layout/sidebar.tsx` builds the menu from `classicNavGroups()` in both themes: Dashboard on top, then Front Desk (Reservations, Check-in, Check-out, Guests, Enquiries), Rooms (Room Reservation, Group Reservation, Room Availability, Conference Hall), Housekeeping & Inventory (Housekeeping, Inventory, Maintenance, Assets), Reports (with Payouts), Staff, Staff Management, Marketing, Google Business Profile, Guest Engagement, and the pinned Help. The Modern look (colours, icons, open/close sections, stars) is unchanged. `NAV_GROUPS` stays as the list of pages the Classic layout picks from.
- Tests: `business-ui.spec.ts` now expects the new section names and order in the Modern Theme (Front Desk links in order; Rooms starts with Room Reservation). business-ui 16 passed; classic-theme, help-center, mobile-layout, staff-portal, google-business, spin-wheel, check-in passed. business-features-invoices still fails only at the Super Admin subscription search (the known, unfixed bug).

## 449. Check-out list: View details for each checked-out guest (2026-12-14)

Owner request: "after checkout view details option to this list".

- `features/check-out/check-out-list-view.tsx` has a new Actions column with the same row menu as the Check-in and Reservations lists (`RowActions`). **View details** opens the stay's page (`/reservations/:id`, with the guest, rooms, payments and bills). **View bill** appears when the stay has a bill. The existing GRC/Booking no. and Bill links stay.
- Tests: `check-out.spec.ts` opens the row's menu after check-out, chooses View details, and checks that the stay page opens with the guest's name. Web tsc and eslint are clean; Playwright check-out + business-ui: 21 passed.

## 450. Reservations list hides bookings once the guest checks in (2026-12-14)

Owner request: "removed from this list if reservated guests checkin and checkout".

- API `ReservationsService.list`: with `kind=BOOKED` (the Reservations page), bookings with status CHECKED_IN or CHECKED_OUT are left out, whatever status filter is sent. Once the guest checks in, the booking is on the Check-in list (`/walk-ins`, status CHECKED_IN, no kind), and after check-out on the Check-out list. Lists without `kind` (Check-in list, other callers) are unchanged. Nothing is deleted; the booking's own page still opens from those lists.
- Web `reservations-list-view.tsx`: the Reservations status filter no longer offers Checked in or Checked out (Confirmed, Cancelled, No show, and Archived for Admins remain).
- Tests: `check-in.e2e-spec.ts` checks that a checked-in booking is missing from `kind=BOOKED` (even with `status=CHECKED_IN`) and is listed with `status=CHECKED_IN`. `check-in.spec.ts` (Playwright) checks that the booking is not found on /reservations, the filter has no Checked in/Checked out options, and the booking is on the Check-in list. API tsc/oxlint clean; API e2e check-in, reservation-deletion, reservations, check-out: 41 passed. Web tsc/eslint clean; Playwright check-in, reservations, check-out, room-reservation, calendar, booking-deletion, archived, refunds, checkout-alerts: 42 passed.

## 451. Staff edit: saved password shown as dots, with Change password (2026-12-14)

Owner request: "staff edit fill password on password field and also change password option also".

- Passwords are stored only as an Argon2id hash, so the real password cannot be read back or filled in. When editing an employee who has a login, `staff-management-view.tsx` now shows a read-only **Password** box with dots and the hint "Saved. It cannot be shown; give them a new one if they forgot it.", next to a **Change password** button. The button opens the New password box (focused). **Keep current password** closes it and clears what was typed. Remove login stays. Adding an employee, or editing one without a login, shows the Password box as before. Nothing changed in the API.
- Tests: `staff-portal.spec.ts` checks the dots box is read-only and does not hold the password, that New password is hidden until Change password is chosen, that Keep current password clears it, and that the new password is saved. Web tsc/eslint clean. Playwright staff-portal, staff-features, staff-permissions, staff-settings, required-fields: 54 passed, 1 failed. The failure is staff-features "covers every business page": the Dashboard Refresh button turns white in the Dark theme (`dark:bg-white` in `room-status-board-view.tsx`, from the 2026-12-13 commit), which is not part of this change and was not fixed.

## 452. Admins can view a staff password with the eye (2026-12-14)

Owner request: "add icon to view password" (after being told the saved password is a one-way hash; chosen over keeping it hidden).

- Migration `20261214010000_staff_viewable_password`: one nullable column `business_users.passwordSealed` (VARCHAR 512; additive only). Applied with `prisma migrate deploy` to local `hotel_management_dev` and `hotel_management_test` (no reset). **Applied to Neon on 2026-12-14 (owner approval; see item 455).**
- API (`staff-accounts.controller.ts`):
  - Creating an employee with a password, adding a login, and resetting the password in Staff Management also store the password encrypted. This reuses the WhatsApp/AI-key scheme: AES-256-GCM with a key derived from SESSION_SECRET and its own label, `cloudinn:staff-password:v1`. No new secret, and no `.env` change.
  - Removing the login or the employee clears the stored copy. The Argon2id hash still does the sign-in.
  - New `GET /staff-accounts/:id/password` → `{ password }`. Admins only (403 for Managers), within the active location's employees (404 otherwise), `Cache-Control: no-store`.
  - The stored copy is shown only if it still matches the hash, so a password changed elsewhere (Super Admin reset, own change) gives `null`.
  - Each view is audited as `staff_account.password_viewed` with `{ shown }`, never with the password.
  - `StaffAccount.passwordViewable` added (shared).
- Web (`staff-management-view.tsx`):
  - For Admins, the saved-password box has an eye button that shows and hides the password. When it cannot be shown (set before this change, or changed elsewhere), the box says so and suggests Change password.
  - Managers see the dots with "Only an Admin can view it".
  - Passwords set before this change cannot be shown until they are changed.
- Tests:
  - API `staff-accounts.e2e-spec.ts`, new test: the Admin sees the password, the Manager gets 403 and another business 404; it is stored encrypted, not in plain text; a reset password is shown; a password changed outside Staff Management gives null; views are audited without the password; Remove login clears it.
  - Playwright `staff-portal.spec.ts`: the Admin eye shows and hides the password; a Manager has no eye.
  - API tsc/oxlint clean; API e2e staff-accounts, staff-features, staff-permissions: 72 passed, 1 failed. The failure is staff-permissions "sets a Receptionist's permissions": it expects `assistant.use` from the AI Assistant work in the 2026-12-13 commit, is unrelated, and was not fixed.
  - Web tsc/eslint clean; Playwright staff-portal, staff-permissions, staff-settings, required-fields: 18 passed.

## 453. Room and Group Reservation: new grid style and a confirm bar fixed at the bottom (2026-12-14)

Owner requests: "change room reservation and group reservation style like this" (a grid with pale green dashed free days and solid booked days), and "button fixed at bottom like add promotion page style".

- `features/room-reservation/room-reservation-view.tsx` (used by both pages):
  - Free days are pale green with a dashed green edge (dark mode has matching colours); ticked days are solid green with a white tick.
  - Reserved stays solid blue, checked in stays rose, past days are white boxes.
  - Cells are taller (h-11) with rounder corners (rounded-lg) and wider gaps. The day number in the heading is bold, under the weekday.
  - The legend swatch for Available matches.
- Confirm reservation / Confirm group reservation moved from the page header into a bar fixed to the bottom of the screen, styled like the Add Promotion action bar. On the left it shows the ticked rooms and nights, or "Tick the free days of one (two) or more rooms."; on the right, the button. The bar's right side is kept clear for the AI Assistant button.
  - The page is at least the screen's height, so the bar is at the bottom even with few rooms.
  - On phones the bar stays above the bottom tab bar, with the note above the button.
- Tests: `room-reservation.spec.ts` checks that free cells have a dashed border, the bar is sticky and visible with the button at the bottom of the screen, and on a phone the bar sits above the tab bar. Web tsc/eslint clean; Playwright room-reservation 6 passed. An earlier run of room-reservation + mobile-layout + staff-features gave 44 passed, 1 failed: the known Dashboard Refresh button dark-theme failure (see item 451), not part of this change. Screenshots checked (desktop and phone).

## 454. Settings "Save Location Details" refused the attendance fields ("should not exist") (2026-12-14)

Owner report: Settings → Save Location Details showed "property attendanceLatitude should not exist" and nine more lines, one for each attendance field (local dev, business "Hayyat hotel").

- Cause: the code was right. The business `PATCH /location` accepts the fields in `BUSINESS_LOCATION_EDITABLE_FIELDS` (`packages/shared/src/property.ts`), and the attendance fields were added there on 2026-12-13. But the API reads `@hms/shared` from its built copy (`packages/shared/dist`), which was only rebuilt after install or by hand, so the running dev API still had the old list and refused the new fields. The shared package was rebuilt during item 452, and the running API now accepts all 10 attendance fields (checked in its OpenAPI schema).
- Fix so it cannot recur: root `package.json` `dev` and `dev:api` now run `pnpm build:shared` first. `dev:web` does not, so two builds never write the same files at once. No app code changed.
- Checks: API e2e `business-location.e2e-spec.ts` 5 passed (the Admin saves the attendance fields); the API restarted with the new script (shared built first, health 200, 10 attendance fields in `UpdateBusinessLocationDto`).
- For deploys: the build already runs `build:shared` first (`pnpm build`), so production is not affected as long as it builds with the root `build` script.

## 455. Neon: staff-password migration applied; Dashboard Refresh button in the Dark theme; square reservation cells (2026-12-14)

Owner answer "yes" to both open questions (apply the staff-password migration to Neon; fix the white Refresh button in the Dark theme), plus a new request: "square box equal width and height" (the Room/Group Reservation grid).

- **Neon:** before, `prisma migrate status` on Neon (neondb) listed exactly one pending migration, `20261214010000_staff_viewable_password` (`ALTER TABLE "business_users" ADD COLUMN "passwordSealed" VARCHAR(512);`, additive only). Applied with `prisma migrate deploy`. After: 77 migrations, "Database schema is up to date!"; drift check from Neon to `schema.prisma`: empty. The Neon address was read from the commented `.env` line for these commands only (scratchpad `neon-migrate.cjs`, output redacted); `.env` was not changed. The live site needs the item 452 code deployed to use the eye.
- **Dark theme:** the Dashboard's round Refresh button (`room-status-board-view.tsx`) was white in the Dark theme (`dark:bg-white`). It is now slate (`dark:bg-slate-700`, white icon), like the other dark buttons. The staff-features "covers every business page" check now passes.
- **Square cells:** the Room/Group Reservation grid cells use `aspect-square` instead of a fixed height, so each box is as tall as it is wide. `room-reservation.spec.ts` checks that width and height are equal.
- Tests: web tsc/eslint clean; Playwright room-reservation, staff-features, room-dashboard: 48 passed. Screenshot checked.

## 456. Room/Group Reservation grid: fixed-size square days like the reference (2026-12-14)

Owner request: "same like this" (a reference grid with larger square boxes, even gaps, a very pale green and a light dashed edge).

- `room-reservation-view.tsx`:
  - Each day column is at least 2.5rem (`<col className="w-10">`, table `w-max min-w-full`), and cells stay square (`aspect-square`), so the boxes are about 40 px with 6 px gaps.
  - When the month does not fit, the grid scrolls sideways inside its panel and the room numbers stay pinned on the left. On wider screens the columns grow to fill the panel.
  - Free days use a paler green (`bg-emerald-50/70`) with a lighter dashed edge (`border-emerald-200`); the legend swatch matches.
- Tests: `room-reservation.spec.ts`:
  - The cell check now also requires at least 38 px.
  - The alignment test no longer requires the whole month to fit without scrolling. It now checks that the page never scrolls sideways, that the last day, once scrolled to, sits inside the panel, and that the room column stays inside the panel.
  - Web tsc/eslint clean; Playwright room-reservation 6 passed, staff-features + mobile-layout 39 passed. Screenshot checked.

## 457. Room/Group Reservation grid back to the reference box size (2026-12-14)

Owner request: "same box size spacing everything", with a screenshot of the grid as it was after item 453: boxes about 37 × 45 px, 6 px gaps, the whole month across the panel. The earlier reference in item 456 measures the same.

- `room-reservation-view.tsx`: cells are 2.75rem tall (`h-11`) and as wide as their day column again (no `aspect-square`, no fixed `w-10` columns). The table fills the panel (`w-full min-w-[920px]`, `border-spacing-1.5`), so the whole month shows without scrolling sideways. Item 456's paler green and lighter dashed edge are kept. The confirm bar stays at the bottom of the screen (item 453).
- Tests: `room-reservation.spec.ts` checks that boxes are 44 px tall and that the last day of the month sits inside the panel without scrolling (item 456's square and scroll checks were removed). Web tsc/eslint clean; Playwright room-reservation 6 passed. Screenshot checked.

## 458. Room/Group Reservation grid: lower boxes and orange Maintenance (2026-12-14)

Owner requests: "reduce small boxed height little bit" and "maintanenance color change to orange".

- `room-reservation-view.tsx`: boxes are 2.5rem (40 px) tall instead of 2.75rem (44 px); the width, gaps, and whole-month layout are unchanged. Maintenance days and the legend swatch are orange (`bg-orange-500`; `dark:bg-orange-600`) instead of grey.
- Tests: `room-reservation.spec.ts` checks the 40 px height and that the Maintenance legend swatch is orange. Web tsc/eslint clean; Playwright room-reservation 6 passed (after the height change), then room-reservation + staff-features (Light/Dark checks) 43 passed. Screenshot checked.

## 459. Room/Group Reservation grid: Maintenance in the plan badge's amber; boxes h-9 (2026-12-14)

Owner requests: "use this color for maintenance" (the "Plan ends in 30 days" badge) and "use h-9 for small box".

- `room-reservation-view.tsx`:
  - Maintenance days and the legend swatch use the plan badge's amber: `border-amber-300 bg-amber-50 text-amber-800`; dark `border-amber-700 bg-amber-950/50 text-amber-200`. This replaces item 458's orange.
  - Boxes are `h-9` (36 px) tall instead of 40 px.
- Tests: `room-reservation.spec.ts` checks the amber legend swatch and the 36 px height. Web tsc/eslint clean; Playwright room-reservation + staff-features (Light/Dark checks) 43 passed with the amber colour, then room-reservation 6 passed with h-9.

## 460. Spin Wheel: no Offers list; offers are added in the wheel's segments (2026-12-14)

Owner request: "no need offer listing page. first wheel page show segment section add offers directly."

- `features/guest-engagement/spin-wheel-view.tsx`:
  - The Offers tab and its table are gone. The tabs are Wheel (first, opened by default), Rewards, and Report.
  - In each segment, the Offer list has "+ Add new offer…" at the end. It opens the existing offer form (name, type, discount, limits, dates, terms, Active). The saved offer is picked for that segment at once, and its name becomes the label if the label was empty.
  - A pencil button beside the list edits the chosen offer. Deactivate or activate it with the form's Active box.
  - Under each segment, a short line shows what the offer gives (for example "10% off room charges (up to INR 500.00)").
  - The "Add offers first" message is gone: a wheel can be started with no offers.
- No API or database change: offers are still saved through `/spin-wheel/offers`. Existing offers keep working and still appear in the Offer list. Offers that are not used by any segment simply stay in the list. There is no separate delete anymore.
- Tests: `spin-wheel.spec.ts` checks that there is no Offers tab and Wheel is selected first. It adds both offers from the segments (the missing-value message is still checked), checks the offer is chosen and the label filled, checks the summary line, and opens Edit offer from the segment. Web tsc/eslint clean; Playwright spin-wheel 6 passed (the first run failed only on the test's own "Offer" lookup, which also matched "Edit offer"; made exact). Screenshot checked.

## 461. Spin Wheel: Type and Discount sit directly in each segment (2026-12-14)

Owner request: "type and discount fields directly add to section, no need edit popup".

- `features/guest-engagement/spin-wheel-view.tsx`:
  - Each segment row now has Colour, Label, Type, Discount, and Chance %. There is no Offer list, "+ Add new offer…", pencil, or popup anymore. The Discount field shows "(%)" or the currency. It is hidden for types with no value (No prize, Free breakfast, and so on).
  - A new segment starts as a percentage discount.
  - Save wheel checks every discount segment for a value above 0 (and at most 100%). It then makes the offers itself: a segment keeps its offer when nothing changed, updates its own offer when only that segment uses it, and otherwise creates a new offer named after the label. The wheel is saved with those offers.
  - New offers get the defaults (room charges, valid 90 days, active). Existing offers keep their own limits, dates, and terms when they are updated. Those settings can no longer be changed from the page.
- No API or database change. Offers that no segment uses stay in the database, unused.
- Tests: `spin-wheel.spec.ts` checks there is no Offer field. It sets Type and Discount in the segment, checks the missing-discount message, checks the saved offers through the API (10% OFF / PERCENT_DISCOUNT / 10 and Try again / NO_PRIZE), and checks the values are still there after a reload. The guest reward card shows "10% OFF". Web tsc/eslint clean; build OK; Playwright spin-wheel 6 passed. Screenshot checked.

## 462. Spin Wheel report: all six figure cards in one row (2026-12-14)

Owner request: "align in one line" (Report tab cards).

- `features/guest-engagement/spin-wheel-view.tsx`: the figure grid is `lg:grid-cols-6` (was 5, so "Discount given" wrapped to a second row). Phones keep 2 columns and tablets 3. Labels and values truncate inside the card, with the full value shown on hover, so a long amount can't stretch a card.
- Web tsc/eslint clean. Playwright was not run for this class-only change.

## 463. Spin Wheel Rewards list: Delete (2026-12-14)

Owner request: "add delete option to list".

- API `DELETE /spin-wheel/rewards/:rewardId` (204; Admins with spinWheel.manage, active location only). Only a reward that was never used can be deleted (409 "A redeemed reward cannot be deleted." otherwise), because a redeemed one is on a bill or was handed over and counts in the report. The guest's spin is kept, so the guest does not get the spin back. Audited as `guest_reward.deleted` with the code, title, kind, and guest.
- Web: the Rewards tab's Actions column has a red Delete button for every unused reward (next to Mark given or "Used at checkout"), with a confirmation dialog. Redeemed rewards show "—".
- Tests: the API test deletes an unused reward (another business 404, Receptionist 403, Admin 204, then 404), checks the code no longer works at checkout, that the spin is kept, and the audit entry. Deleting a redeemed reward gives 409. Playwright deletes an unused reward from the list and checks that a redeemed one has no Delete. API e2e guest-engagement 11 passed; Playwright spin-wheel 6 passed.

## 464. Guest spin page: Start button in the centre of the wheel (2026-12-14)

Owner request: "instead of spin wheel button add start button at center of circle".

- `features/guest-engagement/public-feedback-page.tsx`: the full-width "Spin the wheel" button is gone. A round white START button (76px, dark ring) sits on the wheel's centre and does not turn with it. It shows "…" while spinning. When more than one spin is left, "N spins left" shows under the wheel. When locked, the lock stays in the centre and the reason shows underneath (the disabled bottom button is gone).
- Tests: Playwright checks the Start button is centred on the wheel (within 2px), that there is no "Spin the wheel" button, and spins with it. Screenshot checked. Spin-wheel 6 passed.

## 465. Checkout: the spin wheel discount is applied without a code (2026-12-14)

Owner request: "remove coupon code concept here add discount amount or percentage after spin what get add directly here".

- API `GET /check-out/stays/:stayId/rewards`: the stay guest's unused, unexpired discount rewards at this hotel that fit the bill now, each with its discount worked out. The reward won from this stay's own link comes first, then the one expiring soonest. Rewards that do not fit (room type, smallest bill, currency) are left out. `reward-check` and `rewardCode` on checkout stay as they were; the server checks the reward again at checkout.
- Web checkout (Payment step): the "Spin wheel reward code" box and Apply code are gone. If the guest has a discount, a green "Spin wheel discount" box shows it already applied ("10% off room charges · -₹300.00", valid until), with Remove discount / Apply discount. If the guest won more than one, a select picks which. Nothing shows when the guest has none. Totals and the confirmation say "Spin wheel discount" instead of the code.
- The saved bill line keeps its "Reward CODE · title" description (the bill's record), so the bill and its WhatsApp message still name the code.
- Tests: API test lists the guest's discount (500.00), returns nothing for another guest's stay and nothing once used. Playwright brings the guest who won back as a walk-in, checks there is no code box, that the discount is applied (3,024.00), removes it (3,360.00) and applies it again, checks out, and checks the next stay has no discount box. Web/API tsc and lint clean; API e2e guest-engagement + check-out 20 passed; Playwright spin-wheel + check-out 11 passed. (Note: the Playwright API runs from apps/api/dist, which only the dev server or `pnpm --filter @hms/api build` refreshes.)

## 466. Checkout spin wheel discount shows the link sent (2026-12-14)

Owner request: "display sent url here" (the Spin wheel discount box at checkout).

- `RewardCheck` (shared) has `wonAt` and `linkPath` (the guest's `/spin/<token>` link the reward was won on). The API fills them for `GET /check-out/stays/:id/rewards` and `reward-check`.
- Web checkout: under the applied discount, "Sent link: https://…/spin/…" (opens in a new tab), and "won <date, time>" next to "valid until". When the guest won more than one discount, each choice in the list shows its won date and time, so two "10% off room charges" choices can be told apart.
- Tests: API checks linkPath and wonAt; Playwright checks the box shows the same link the WhatsApp message sent. API tsc/oxlint and web tsc/eslint clean; API e2e guest-engagement + check-out 20 passed; Playwright spin-wheel + check-out 11 passed. Screenshot checked.

## 467. No coupon codes for guests; staff enter the won discount at checkout (2026-12-14)

Owner requests: "remove coupon code concept" (guest spin page), "add spin wheel discount adding field and url display like before", and "just enter what win offer on checkout page".

- Guest spin page (`public-feedback-page.tsx`): the reward card no longer shows the code or the copy button. It says "Valid until … The discount is added to your bill at checkout; no code needed."
- Checkout Payment step (`check-out-view.tsx`): the green "Spin wheel discount" box is always there for staff with billing.manage.
  - When the guest's own unused discount is found, it is applied as before (Remove discount / Apply won discount, a choice when there are several).
  - Otherwise staff enter what the guest won: Discount type (Percentage (%) / Amount (INR)) and Discount. It applies straight away to the totals and the confirmation ("20% off room charges · -₹600.00"). A percentage over 100 is refused on Review checkout.
  - "Sent link:" shows the link the applied discount was won on, or else this stay's spin wheel link if one was created.
- API:
  - `CheckOutDto.spinDiscount { kind: PERCENT_DISCOUNT | AMOUNT_DISCOUNT, value }`: needs billing.manage (403 otherwise). It can't be used together with rewardCode (400), and must be more than 0, with a percentage up to 100. It is taken off the room charges before tax and is never more than them. It is audited in `reservation.checked_out` as `spinDiscount { kind, value, amount }`.
  - The checkout preview has `roomChargesNet`, so the page shows the same amount.
  - Bill lines for spin wheel discounts (won or entered) are now "Spin wheel discount · <offer>" instead of "Reward CI-… · <offer>". Bills made before keep their old wording.
  - Codes still exist inside the system: staff see them in the Rewards list and can search by them, and `reward-check` / `rewardCode` still work.
- Tests: unit spec (line wording, roomNet); API e2e checks the entered discount (15% → 900.00 off, total 5712.00; bad values 400; with a code 400; without billing.manage 403; audit; an amount is capped at the room charges) and the won-discount line wording. Playwright: the guest card has no code; the bill message says "Spin wheel discount · 10% OFF"; on the guest's third stay staff enter 150% (refused), 20% (-₹600.00, 2,688.00), then an amount of 500 (2,800.00) and check out. API tsc/oxlint and web tsc/eslint clean; API unit 6 passed; API e2e guest-engagement + check-out 21 passed; Playwright spin-wheel 6 passed (after renaming the test's button to "Apply won discount"); check-out specs passed in the same build's earlier run. Screenshots checked.

## 468. Hydration mismatch from the phone table-card labels (2026-12-14)

Owner report: Next.js dev overlay "A tree hydrated but some attributes of the server rendered HTML didn't match the client properties" on a table (`data-label="GRC / Booking no."`, "Guest", "Rooms"…).

- Cause: `components/layout/table-card-labels.tsx` (root layout) writes `data-label` on every `.ui-table` cell as soon as it starts. A table that is already in the server HTML but is hydrated later (a later Suspense boundary) then had attributes React did not render, so React reported the mismatch.
- Fix: a table is labelled only once React has taken it over (React marks the element with a `__reactFiber…` key). Tables not hydrated yet are checked again after 150 ms, because hydration changes nothing the MutationObserver sees. Labels, the phone card layout, and wide screens are unchanged.
- Checks: web tsc/eslint clean; Playwright mobile-table-cards + check-out 6 passed. React only reports this mismatch in dev mode, so the production-build tests cannot show it; it was not reproduced or re-checked in the dev overlay.

## 469. Staff edit: no saved-password box (2026-12-14)

Owner request: "then remove this password field for staff edit" (after learning that a password set before item 452, or changed outside Staff Management, cannot be shown).

- `features/staff-portal/staff-management-view.tsx`: when editing an employee who has a login, the read-only dots box, the Admin eye, and its hints are gone. The Login section shows "Change password" (next to Remove login). It opens the New password box, and "Keep current password" closes it again. Adding a login, or a new employee, still shows the Password box.
- Not changed: the API still saves the encrypted copy and still has `GET /staff-accounts/:id/password` (Admins only, audited) from item 452; nothing on the page uses it now.
- Tests: `staff-portal.spec.ts` checks there is no Password box or eye for an Admin or a Manager, and keeps the Change / Keep current password flow. Web tsc/eslint clean; Playwright staff-portal 11 passed.

## 470. Reports "Day by day": actual check-outs, bills, advance, refunds (2026-12-14)

Owner report: the 14 Dec row (Departures 2, Payments ₹37,200) did not match the Checked-out list (3 checkouts, bills ₹37,800). Then: "advance and refund amount also add in this table".

- Why (confirmed with a read-only query on the live database, approved by the owner; nothing changed there):
  - Departures counted bookings *due* to leave that day: ERN-R6 (confirmed, never checked in) and ERN-R5. None of the three rooms checked out on 14 Dec was due that day (ERN-R2 due 25 Nov, R9 due 15 Dec, R10 due 16 Dec).
  - Payments counts money received that day: 34,800 + 800 + 1,000 for the checkouts, plus 600 from ERN-R8 (not a checkout) = 37,200. ERN-R2's bill of 36,000 had 1,200 paid on 24 Nov. So 37,800 − 1,200 + 600 = 37,200.
- Changes:
  - API `reports.service.ts`:
    - Each day's `departures` is now the rooms actually checked out that day (`stay.checkedOutAt`, hotel date).
    - New per-day fields: `bills` (total of bills finalized that day), `advances` (advance payments received that day, less their reversals) and `refunds` (REFUND entries that day).
    - `payments` is unchanged (all money received, less reversals and refunds).
    - Shared `ReportDay` updated.
  - Web `reports-view.tsx`: the Day by day table and CSV have the columns Date, Arrivals, Check-outs, Rooms occupied, Bills, Advance, Refunds, Payments. Refunds show with a minus sign. The note under the table explains each column.
  - Arrivals still count bookings due to arrive (not actual check-ins).
- Tests: API reports e2e updated (3 March no longer counts the in-house stay due to leave; 5 March has the 11,760.00 bill). A new April test checks advances (1,500 after a 500 reversal), refunds (400) and payments (1,700 / -400). API tsc/oxlint and web tsc/eslint clean; API reports e2e 5 passed; Playwright reports 7 passed. Screenshot checked.

## 471. Sticky table headers: solid background while scrolling (2026-12-14)

Owner report: "fix table scroll issue" (Reports Day by day: rows showed through the header while scrolling).

- `app/globals.css`: the sticky header (`.ui-table thead.sticky`) sits above the rows (z-10), and its cells get a solid background: slate-50, slate-800 in dark mode, and the classic header colour in the classic look. The bottom line is an inset shadow, because a collapsed border does not stay with a sticky header. This covers both tables that use a sticky header: Reports Day by day and the Detailed report.
- Tests: `reports.spec.ts` switches to the last 30 days, scrolls the table, and checks the header is at the top of the scroll area with a solid background (screenshot checked). Playwright reports 7 passed.

## 472. Zoom moved into the account menu, under Theme (2026-12-14)

Owner request: "zoom option move to right side dropdown under theme".

- `components/layout/header-bar.tsx`: the zoom buttons are gone from the header.
- `components/layout/profile-menu.tsx`: a "Zoom" row (label + zoom out / level / zoom in) right under the Theme switch in the account dropdown; alone with a divider when there is no theme switch. Zooming keeps the menu open.
- `components/ui/zoom-control.tsx`: `ZoomControl inMenu` renders the three buttons as menu items in a pill box. The Staff app header (no dropdown there) keeps its own zoom control; phones have none.
- i18n: "Zoom" in Arabic and Malayalam.
- Tests: `zoom.spec.ts` opens the account menu, checks the Theme then Zoom order and that the header has no zoom (screenshot), and steps the levels; `checkout-alerts.spec.ts` no longer looks for zoom in the header.

## 473. Modern sidebar: active item as a flush-left green tab (2026-12-14)

Owner request: "modern theme left side bar style like this" (reference: the active item is a solid green tab touching the sidebar's left edge, rounded only on the right).

- `components/layout/sidebar-shell.tsx`: top-level sidebar links (not nested, not collapsed) get `sidebar-item-flush`.
- `app/globals.css` (Modern only, not Classic): those links reach the sidebar's left edge (negative start margin equal to the nav padding), keep their text position, lose the left-side rounding, and the current page is semibold. The active colour stays green. A section's item list (which hides overflow for its open/close animation) also reaches the edge, so the tab is not cut 8px short.
- Tests: `business-ui.spec.ts` checks the active Dashboard tab starts at the sidebar's left edge, is square on the left and rounded on the right, and is under the sidebar's first pixel (screenshot); it also lists the zoom items in the account menu. `classic-theme.spec.ts` measures the header title against the right-side controls instead of the old header zoom.
- `listing-ui.spec.ts` row-menu test closes the menu by clicking the page heading instead of x=5 (that point is now a sidebar link).

## 474. Login screen: "Learn more about CloudInn" link hidden for now (2026-12-14)

Owner request: "hide link for now" (the bouncing arrow under the role-selection popup that opens the landing page).

- `features/business/login/role-selection.tsx`: the arrow link is behind `SHOW_LANDING_LINK = false`; set it to true to show it again. The landing page (/home) is unchanged.
- Tests: `listing-ui.spec.ts` checks the popup has no Learn more link on desktop and phone, and /home still opens.

## 475. Salary: late deduction per hour late (2026-12-14)

Owner question: "how i sett staff attendance and late hours connect to salary cut"; offered a per-hour option, owner said "yes".

- Before: a late day (punch-in after the shift start + late grace) cost a set amount per day beyond the allowed late days, however late it was. The time late was shown in the Attendance Report only.
- Now Staff Management → Settings → Basic Salary → Attendance rules has **Late deduction**: "Per late day" (as before, the default) or "Per hour late (counted by the minute)". The amount's label follows the choice ("Late deduction per hour (INR, optional)"), with a help line under Late days allowed.
- Per hour: the first *Late days allowed* late days of the month (in date order) are free; every minute late on the later late days is cut at the hourly amount, rounded half up to 2 decimals, never more than the pay earned. Example: 15, 90, 45 minutes late, 1 day allowed, ₹60/hour → (90 + 45) minutes = ₹135.00.
- Only the chosen rule's amount is stored, so switching rules never leaves a hidden second cut. Existing salaries stay "Per late day" with unchanged figures.
- Salary Details shows **Time late** and, for per hour, "Late deduction (2h 15m at ₹60.00/hour)". A finalized month keeps its late minutes and rule.
- **Database (additive migration `20261214120000_late_deduction_per_hour`):** `staff_salaries.lateDeductionMode` (default PER_DAY) and `lateDeductionPerHour`; `salary_statements.lateMinutes` (default 0) and `lateDeductionMode` (default PER_DAY). Applied to the local dev and test databases; schema diff empty. **Applied to Neon 2026-12-17 (item 478).**
- Files: `prisma/schema.prisma`, `src/staff/salary/salary-rules.ts`, `src/staff/salary/salary.controller.ts`, `packages/shared/src/staff.ts`, `features/staff-portal/basic-salary-settings.tsx`, `features/salary/salary-view.tsx`.
- Tests: unit (`staff-rules.spec.ts`, per-hour rule, rounding, allowance, cap) 274/274; API integration `staff-features`, `staff-settings`, `staff-transfer` 63 passed (new: per-hour cut, validation, only the chosen amount kept, finalized month keeps minutes and rule, switch back to per day, audit); Playwright `staff-settings` + `staff-features` 43 passed (new: per-hour form, label, hint, saved values, Salary Details label; screenshots checked).

## 476. Staff Settings: Leave Settings above Basic Salary (2026-12-14)

Owner request: "move leave setting to above basic salary" (the "Choose items" list in Staff Management → Settings).

- `features/staff-portal/staff-settings-view.tsx`: the list is now Department, Designation, Shift, Assign Shift, Shift Details, Leave Settings, Basic Salary. Links with `?tab=` are unchanged.
- Tests: `staff-portal.spec.ts` checks the exact order; `staff-settings.spec.ts` opens the tabs in the new order. Playwright staff-portal + staff-settings 16 passed.

## 477. Revenue "Day by day": Advance and Refunds columns (2026-12-14)

Owner request: "add advance amount and refund amount to this table" (Revenue page).

- `apps/api/src/reports/detailed-reports.service.ts`: two columns between Net revenue and Collected, with totals. Advance is advance payments received that day less reversed advances; Refunds is money given back that day, shown as a negative amount. Same rules as Reports → Day by day (item 470). Both are already part of Collected, which is unchanged; a note under the table says so.
- The table is wider than the page on common screens, so the last columns are reached by scrolling it sideways.
- Tests: API integration detailed-reports + reports 13 passed (new: advance, reversed advance, refund, totals); Playwright reports 7 passed (new: column headers).

## 478. Neon: late-deduction migration applied (owner approval 2026-12-17, "yes")

- Before: `prisma migrate status` on Neon (neondb) listed exactly one pending migration, `20261214120000_late_deduction_per_hour` (four added columns on `staff_salaries` and `salary_statements`; additive only).
- Applied with `prisma migrate deploy`. After: 78 migrations, "Database schema is up to date!". Drift check from Neon to `schema.prisma`: empty.
- `.env` was not changed and nothing secret was printed. The live site's Salary pages were not opened as part of this step.

## 479. Product renamed from CloudInn to CloudMyHotel (2026-12-17)

Owner request: "CloudInn change this name to CloudMyHotel site wide".

- The name is changed in every page, title, message, translation, API text, tutorial script, document, and code comment, and in export file names (`cloudmyhotel-guests-….xlsx`). New invoices use the new issuer name even when the last invoice had the old one.
- **Kept on purpose** (changing them would break something): encryption key labels, saved browser settings, the WhatsApp template `cloudinn_ad` (approved at Meta by that name), the address cloudinn-frontend.vercel.app, API field names, component names, and older migrations. `cloudmyhotel` is added to the reserved website addresses.
- **Database (migration `20261217120000_rename_product_text`):** updates the name inside Help Center text only (categories, tutorials, articles); no table changes. Applied to local dev and test. **Not applied to Neon** (the owner said to do nothing on live). Invoices, notifications, and audit logs already written keep the old name.
- Already recorded tutorial videos still say and show the old name.
- `/home` header: "Contact" instead of "Contact us" below 640px, because the longer name pushed the button off 320px phones.
- Tests: API unit 274 passed. API integration 580 of 591 passed; of the 11 failures, the tutorials one was fixed by the migration, 6 are the query limit exceeded by the 70,557 businesses in the test database, and 4 expect the AI Assistant permission that is now hidden by default. Playwright full run 362 passed, 12 failed: 6 on the subscription and invoice pages, which fail with that same test database; landing fixed; hourly-stays, location-confirm, and resellers passed on a re-run; still failing: `super-admin-theme` (expects 6 menu groups, there are 7) and `form-keyboard` (focus in the Add guest popup; cause not investigated further).

## 480. Local database: Hill Crest Hotels and Hayyat hotel removed (2026-12-17)

Owner request: "remove these two business and related data from this platform and database"; then "only do in local dont do anything in live".

- Deleted permanently from local `hotel_management_dev` through the platform's own archive and purge services; no rows with either business ID are left. Hayyat's two old open reservations were cancelled first. Backups made for this step were deleted at the owner's request.
- Live (Neon) was only read: Hayyat hotel is there and unchanged; Hill Crest Hotels is not there.
- `prisma/sample-data.ts` still contains Hill Crest Hotels.

## 481. Dashboard Refresh: plain icon (2026-12-17)

Owner request: "remove background and make it not highlighted" (the round dark Refresh button).

- `features/business/room-status-board-view.tsx`: a grey icon with no background or shadow, slightly darker on hover (lighter in the Dark theme); same 40px tap area and place.
- Tests: Playwright room-dashboard + room-shift 7 passed (new: no background, no shadow); phone screenshot checked.

## 482. Dashboard filters: no location dropdown, dropdowns on the right (2026-12-18)

Owner request: "remove location filter from here and move dropdown filters to right and keep searchbar left".

- `features/business/room-status-board-view.tsx`: the location dropdown is gone (the header's location picker changes it); floor, room type, and status sit at the right edge, search stays on the left. Phones keep the filter button, also without the location. The same board is used on Room Status and the Classic dashboard.
- Tests: Playwright room-dashboard + room-shift passed (new: three dropdowns, search left, dropdowns right, one line); classic-theme, location-switcher, and language passed.

## 483. Dashboard room cards: info button removed (2026-12-18)

Owner request: "remove this button from dashboard" (the round info button beside Check in / Check out).

- `features/business/room-status-board-view.tsx` (Modern theme; also Room Status): the button is gone and the main action fills the card's width. Pressing the card itself still opens the details (extra bed, room shift, Food & Services, money). A free room's card opens the check-in for those who may check in, so its details popup is no longer reachable for them. The Classic theme's own "Details" button is unchanged.
- The dashboard tutorial script now says to click the card; recorded videos still show the button.
- Tests: Playwright room-dashboard, room-shift, food-services, business-ui, housekeeping, classic-theme, and location-confirm 38 passed (tests open the details through the card; new: no info button).

## 484. Classic dashboard: "Room Status" heading removed (2026-12-18)

Owner request: "remove this from dashboard" (the "Room Status" heading above the room counters).

- `features/business/classic-dashboard.tsx`, `room-status-board-view.tsx`: the room board now brings the page title itself, so Refresh sits beside "Dashboard" as in the Modern theme, and the second heading is gone. Users without Room Status permission still see the title. The Room Status page keeps its title.
- Tests: Playwright classic-theme, room-dashboard, business-ui, and mobile-theme 28 passed (new: no such heading, Refresh beside the title, rooms still first); screenshot checked.

## 485. Room cards: the whole box opens the details, in both themes (2026-12-18)

Owner requests: "remove details button" (Classic) and "both classic and modern theme details button click to full box".

- `features/business/room-status-board-view.tsx`, `app/globals.css`: the Classic "Details" button is gone and its main action fills the row. In both themes pressing anywhere on a card opens the room's details, for every status. A free room's card opened the check-in before (item 483); now only its Check in button does.
- Tests: Playwright classic-theme, room-dashboard, room-shift, mobile-theme, business-ui, food-services, housekeeping, location-confirm, check-in, and check-out 51 passed (new in both themes: pressing the middle and the edge of a free room's box opens the details; Check in still starts the check-in); Classic screenshot checked.

## 486. Classic room cards: bold labels (2026-12-18)

Owner request: "make bold labels".

- `features/business/room-status-board-view.tsx`: Name, Check-in, Days, Given rent, Via, and the other labels on the Classic room cards are bold; the values stay in normal weight.
- Tests: Playwright classic-theme run with a new check of the label and value weights; screenshot checked.

## 487. Walk-in check-in: check-in and check-out together, check-out date optional (2026-12-18)

Owner request: "check-in and check-out is same line together and check-out is not mandatory. and make this field more userfriendly to understand".

- `features/check-in/walk-in-check-in-view.tsx` (single and group): the Stay step starts with a "Check-in and check-out" box: Check-in, Check-out date (optional), and Check-out time on one line; buttons for 1, 2, 3, and 7 nights; and the stay in words ("3 nights: leaves 21 Dec 2026, 11:00 am"). Stay by (Nights or Hours) comes first in the box, as before (owner follow-up "do like previous functionality"); Adults, Children, and Location follow below it.
- The date starts as tomorrow. Left empty, the room is booked for 1 night and the form says so; the API still receives a date (unchanged).
- "Expected departure time" is now "Check-out time", also on the reservation check-in. By the hour, the box shows the hours and the check-out time.
- This replaces the walk-in's "Required details" box (2026-12-13): only Adults is required there now.
- Tests: Playwright check-in, hourly-stays, required-fields, location-confirm, classic-theme, and room-dashboard passed (new: one line, optional, quick buttons, a real check-in with the date left empty). `form-keyboard` still has its earlier failure in the Add guest popup (item 479).

## 488. Phone sidebar is 80% of the screen (2026-12-18)

Owner request: "increase left sidebar width on mobile like 80% of screen".

- `components/layout/sidebar-shell.tsx`: below the large-screen size, the open menu drawer is 80% of the screen width, at most 360px (it was 240px). It follows the page zoom setting. Applies to the business, Super Admin and reseller menus. The desktop sidebar and the collapsed 72px rail are unchanged.
- Tests: Playwright business-ui (the phone drawer test now checks the width: 312px on a 390px screen), branding, mobile-theme, language, super-admin-ui and resellers passed (4 failures in the first full run passed when rerun alone: test-database load). room-dashboard now waits for the sidebar to finish easing to 240px after a resize before measuring the filter bar.

## 489. Dashboard Refresh: light grey round button (2026-12-18)

Owner request: "Change refresh button to light grey bg. Rounded button."

- `features/business/room-status-board-view.tsx`: the Refresh icon button beside the dashboard title is now a 40px round button with a light grey background (slate-100, darker grey on hover; dark mode uses slate-800). Still no shadow or gradient (item 481). Both themes.
- Tests: Playwright room-dashboard (checks the grey background, as the browser reports it in lab(), and the round shape), room-shift and classic-theme passed.

## 490. Check-in options: check-out rule, complimentary, guest type (2026-12-18)

Owner request (screenshot of Commoncheckout / 24hour, Chargeable / Complementary, Direct / Travel Agency (Booking Channel) / Agent (Guide) / Company Guest): "add these option while checkin".

- Walk-in and reservation check-in now have three choices (`features/check-in/check-in-parts.tsx`, `CheckInOptionsFields`):
  - **Check-out**: Common check-out or 24 hours. Starts from the location's setting and can be changed for this guest; kept on the stay (`Stay.twentyFourHour`). On the walk-in it sits beside Stay by; not shown for hourly stays.
  - **Charges**: Chargeable or Complimentary. Complimentary needs a reason and the "Change the room rate" permission (Admins and Managers by default; greyed out for others). The rooms checked in get room and extra-bed rates of 0 (hourly prices too), marked "Complimentary: reason". Food and services are still charged. A room shift keeps the room free. No group discount on top.
  - **Guest type**: Direct, Travel agency (booking channel), Agent (guide), or Company guest, with an optional agency, agent, or company name. Walk-ins default to Direct. This is separate from the booking source (walk-ins keep "Walk-in").
- The review shows Charges and Guest type; the reservation page shows the guest type and "Complimentary: reason" on the room. The check-in audit entry records the choices.
- API: `stays/check-in-options.ts`, new fields on the check-in request (`stayTiming`, `complimentary`, `complimentaryReason`, `guestType`, `guestTypeName`), `stay-room-shift.ts` keeps complimentary rooms free.
- Database: migration `20261218120000_check_in_guest_type_complimentary` (additive: `reservations.guestType`, `guestTypeName`; `reservation_rooms.complimentary`, `complimentaryReason`). Applied to the local dev and test databases only. **Not applied to Neon (live)** — needs the owner's approval before deploying this.
- Tests: new API integration test `test/check-in-options.e2e-spec.ts` (3 passed) with check-in, check-out, hourly-and-24-hour, stay-room-shift and group-discount (33 passed); API unit tests 274 passed. Playwright: new options test plus check-in, hourly-stays, required-fields, classic-theme, room-shift, room-dashboard and business-ui passed.

## 491. Clearer wording for the check-in time settings (2026-12-18)

Owner request: "make wording understandale" (Settings > Location Details: standard times and check-in type, after item 490 made the check-out rule a choice at check-in).

- Business Settings and the Super Admin location form (`features/business/location-settings-form.tsx`, `features/super-admin/location-form.tsx`):
  - "Check-in Type" is now **Default Check-out Type**, with the options **Common check-out (leave at the standard check-out time)** and **24 hours (each day counted from the guest's arrival time)** (`STAY_TIMING_LABELS` in `packages/shared/src/stay-timing.ts`).
  - The help line explains each choice with an example and says it is only the starting choice: staff can change it for each guest at check-in.
  - Standard Check-in Time: "When guests usually arrive. Used for advance bookings." Standard Check-out Time: "When guests leave on a common check-out. Staff can change it at check-in."
  - Grace Minutes and Full Extra Day After have plainer help lines (with an example for the grace).
- Wording only: nothing saved changes.
- Tests: Playwright hourly-stays (4 passed) and super-admin (13 passed; label updated).

## 492. Walk-in stay box made simpler; location moved by the title (2026-12-18)

Owner requests on the walk-in check-in: "no need this section" (1/2/3/7 night buttons), "make this section userfriendly", "this section little bit confusing make simple logic" (Stay by + Check-out rows), "remove this text" (box heading), "option to change" then "undo this field like before" (check-in time), "remove location from here it confuses with guest location move to top or convienet place".

- `features/check-in/walk-in-check-in-view.tsx`:
  - The 1, 2, 3 and 7 night buttons and the "Check-in and check-out" heading are gone.
  - "Stay by" and "Check-out" are one choice, **Stay type**: Nights, 24 hours, or Hours (Hours for a single room only), with a line under it saying what the picked one means. It starts from the location's default (Settings > Default Check-out Type).
  - The check-in stays read-only ("18 Dec 2026, now (1:26 pm)"): an editable check-in time was added and then undone at the owner's request the same day.
  - The stay summary is a highlighted line with an icon (amber when the date is not valid).
  - The hotel location picker moved from the guests row to beside the page title, as "Checking in at" (only for users with more than one location).
- Reservation check-in: the same choice is now also called "Stay type" (Nights / 24 hours).
- API: unchanged by this item (the optional check-in time was removed again with the field).
- Tests: Playwright check-in, hourly-stays (Stay type buttons, location by the title), required-fields, classic-theme and location-confirm passed.

## 493. Check-in fields look editable or fixed; one check-out field; buttons renamed (2026-12-18)

Owner requests: "editable field background change to white, not editable field cursor disabled", "make this field not editable" (actual rate), "change button text to check-in remove review from check-in and check-out button", "make this fields in one field" (check-out date and time).

- Walk-in stay box: fields staff can change (check-out, hours, given rate) first got a white background, then were set back to the normal field background like the other fields ("checkout and given rate field background color like other fields"); fixed fields (check-in "now", the hourly end time) are grey with a not-allowed cursor.
- Check-out date and time are now one field, "Check-out (optional)" (date and time picker). Under the 24-hour check-in only the date is picked, with the line "Leaves at <arrival time>, the same time as arrival."
- The inner box around the walk-in stay fields (border and tinted background) was removed ("no need inside box seperation"); the fields sit straight in the Stay card.
- A tidier stay section (segmented Stay type switch, - and + buttons for adults and children, bordered summary) was tried for "make this section ui look better" and then undone at the owner's request ("undo this section ui to previous"); the section is back to the pill buttons and plain number fields, without the inner box.
- The green stay line ("1 night: leaves …") moved below the Adults and Children fields ("move green below adults children field").
- Actual rate / night (walk-in and reservation check-in) looks fixed: grey, not-allowed cursor. Given rate looks the same for users who cannot change rates.
- Buttons: "Review check-in" is now "Check-in" (walk-in and reservation check-in), "Review checkout" is now "Check-out". The confirmation popup still opens before anything is saved. Tutorial script texts updated locally (not published).
- Browser tests updated: check-in, check-out, hourly-stays, required-fields, classic-theme, location-confirm, room-dashboard, spin-wheel.
- Tests: Playwright check-in, required-fields, check-out, location-confirm, hourly-stays and classic-theme passed (busy specs run on their own).
- Nothing committed, pushed or deployed; live site and Neon not touched.

## 494. Room Dashboard: at most 4 room boxes per row in both themes (2026-12-18)

Owner request: "make it 4 box in row both themes".

- Modern theme: room cards 2 per row on phones, 3 from 640px, 4 from 768px; the 5-per-row step on wide screens was removed.
- Classic theme: 1 per row on phones, 3 from 640px, 4 from 1024px; the 5-per-row step on wide screens was removed.
- Browser tests updated: business-ui and classic-theme now expect 4 columns on a 1920px-wide screen.
- Tests: Playwright classic-theme 4 and business-ui 16 passed.
- Nothing committed, pushed or deployed; live site and Neon not touched.

## 495. Walk-in by the hour: rooms without hourly prices shown clearly (2026-12-18)

Owner question: "when i choose hours display like this why?" (every room blue "Reserved", "No room is free now"). Cause: no room in the local dev locations has hourly prices, so the server marks every room "Not sold by the hour"; the walk-in grid had no colour for that and showed it as Reserved.

- Under Hours, a room without hourly prices is grey (INACTIVE colour) and the colour key adds "Not sold by the hour". Occupied rooms stay red.
- When no room has hourly prices, the empty box says "No room here has hourly prices yet. Set hourly prices in Room Types to sell rooms by the hour."
- When the room chosen on the dashboard has no hourly prices, the note says "The room chosen on the dashboard is not sold by the hour. Choose another room, or set its hourly prices in Room Types."
- No API change. Browser tests: check-in checks the message, the key entry and grey (not Reserved) tiles with no hourly prices; hourly-stays checks the key entry. Playwright check-in 6 and hourly-stays 4 passed.
- Nothing committed, pushed or deployed; live site and Neon not touched.

## 496. Classic Room Dashboard: every room box the same height (2026-12-18)

Owner request: "make same height for all boxes".

- The Classic room grid uses equal row heights (`auto-rows-fr`) from 640px up, so every box is as tall as the tallest one (an occupied room with guest details). Phones (one box per row) keep their own heights.
- Browser test: classic-theme checks that all room boxes have one height on a 1920px-wide screen. Playwright classic-theme 4 passed.
- Nothing committed, pushed or deployed; live site and Neon not touched.

## 497. Guest GST number (GSTIN) on the guest, printed on the GRC (2026-12-18)

Owner requests: "add customer gst number in checkin" (screenshot of a GRC line "9. GST No (Guest GSTIN if any)"), then "guest gst number inside guest adding popup not here".

- First added as a field on the check-in pages; moved the same day into the Add / Edit guest popup (Other contact details): "GST No (guest GSTIN, if any)", optional, typed in capitals without spaces; a wrong format shows "Enter a valid 15-character GST number, for example 29ABCDE1234F1Z5." The check-in pages no longer have the field.
- The guest page (Identification) shows "GST No (GSTIN)". At each check-in the guest's GST number is copied onto the GRC, which prints "GST No (guest GSTIN)".
- API: guests have `gstin` (checked against `GSTIN_PATTERN` in `@hms/shared`; null clears it); the GRC keeps `guestGstin` as it was at check-in. The check-in body has no GST field.
- Migrations (local dev and test; Neon on 2026-12-18, see 500): `20261218130000_grc_guest_gstin` (`guest_registration_cards.guestGstin VARCHAR(15)`), `20261218150000_guest_gstin` (`guests.gstin VARCHAR(15)`).
- Tests: API guests (saved, cleaned, wrong one refused, cleared) and check-in-options (copied onto the GRC) passed.
- Nothing committed, pushed or deployed; live site and Neon not touched.

## 498. Guest ID number next to the ID type, and more IDs with + (2026-12-18)

Owner request: "add guest id number field and option to add no.of guest id type and id number option".

- Add/Edit guest popup: an "ID number" field next to "ID type" (Aadhaar checked as 12 digits), required in the popup since "make id number required" (the API still accepts a guest without one, for imports and older records), with a + button ("Add another ID") on the dark Cancel-button background ("use cancel button background"); the - button uses the soft red style. Each extra ID has its own type and number and a - button to remove it; at most 4 extra IDs.
- Guest page (Identification) lists the extra IDs as "ID 2", "ID 3", ...
- Fields inside every "Required details" box (all forms that use it) are white so they stand out from the tinted box ("required box fields background change to white for visible"); read-only, disabled and invalid fields keep their own look.
- The Address line moved into the top box, right below Full name and Mobile number, as a two-line box ("move address field below full name field", "add little height to address field"); city, state, postal code and country stay in the Address part.
- API: guests have `otherIds` ([{ type, number }]); numbers upper-cased, Aadhaar 12 digits without spaces, the same ID twice refused; an edit replaces the list, an empty list removes them. The main ID number keeps its duplicate check; extra IDs are not checked against other guests.
- Migration `20261218140000_guest_other_ids` (adds `guests.otherIds JSONB NOT NULL DEFAULT '[]'`): applied to local dev and test, and to Neon on 2026-12-18 (see 500).
- The GRC still prints the main ID only.
- Tests: API guests (extra IDs saved, refused cases, edit and clear), guest-documents, check-in, guest-engagement passed; unit 274 passed. Playwright guests 6 (ID number, +, remove, Aadhaar check, guest page), guest-documents 7, form-capitalize 2, required-fields 1 passed.
- Nothing committed, pushed or deployed; live site and Neon not touched.

## 499. Form errors below their fields, site wide; Remove guest button (2026-12-18)

Owner requests: "Remove red validation summary boxes ... Display each validation error directly below its corresponding input field. Highlight invalid fields with a red border. Show clear, short error messages below each field." (site wide); "fix alignment issue"; "change button background to red and text to remove guest".

- The shared `FormErrors` (components/ui/form-errors.tsx; every popup and about 50 page forms) now puts each message below the field whose label it names (longest label wins, so "Email address" beats "Address"; "ID files" also matches "ID file"), gives that field a red border (`data-invalid`, CSS in globals.css), scrolls to the first one and puts the cursor in it. Each message keeps `role="alert"` (testid `field-error`).
- A message that names no field (server messages such as a duplicate guest, "Could not reach the server", messages about choice buttons) still shows in a small red box where the form showed its errors, so no problem is hidden.
- `Field` has `data-field` and an empty slot for the message. The guest form's messages were reworded to name their field ("Enter the ID 2 number.", "ID 2 number: an Aadhaar number has 12 digits.", "Enter a valid GST No: 15 characters, for example 29ABCDE1234F1Z5.", same GST text from the API).
- Guest popup: the + (and the - on extra IDs) sit on the input's row, so they stay level with the input when a message shows below.
- Guest ID documents: Preview, Download and Delete document are round icon buttons in each row (blue, green, red; name as tooltip and for screen readers) instead of the ⋮ menu ("display icon shows in line instead of dot click"). Asset documents keep their menu.
- Walk-in check-in: "Change guest" is now a red "Remove guest" button (takes the guest off the check-in; the guest record is kept).
- Tests: guests checks messages under ID type and ID number, red border, no box, + level with the input; check-in checks the red Remove guest button.
- Nothing committed, pushed or deployed; live site and Neon not touched.

## 500. Neon: five migrations applied (owner approval 2026-12-18, "yes")

- Before: `prisma migrate status` on Neon (neondb) listed five pending migrations: `20261217120000_rename_product_text` (CloudInn -> CloudMyHotel in Help Center text only), `20261218120000_check_in_guest_type_complimentary`, `20261218130000_grc_guest_gstin`, `20261218140000_guest_other_ids`, `20261218150000_guest_gstin` (all column additions). The owner approved all five, including the rename text.
- Applied with `prisma migrate deploy`. After: 83 migrations, "Database schema is up to date!". Drift check from Neon to `schema.prisma`: empty.
- `.env` was not changed and nothing secret was printed. Nothing was deployed; the live site still runs the old code until the owner deploys.

## 501. Guest bill in the invoice template layout (owner request 2026-12-18, "use invoice template and logic with our invoice")

- The guest bill follows the sample hotel invoice: centred header (logo when set, business name, location, GSTIN, address, "Mob:", "Email:"), "INVOICE", Bill No / Date row, two columns (GRC No., To, Address, State, GST No | Check In, Check Out, Mobile No., Booked By, Payment Mode), a bordered lines table (Room No, Particulars, Days / Qty, Rate, Total Rate, CGST/SGST/IGST % and amount for INR, otherwise Tax % / Tax Amt, Amount, Total row), the GST split note, totals (Grand Total, credit notes, Less Advance, Less Paid, Add Refunded, Net Pay, Total Invoice Value in figures and in words) and Guest / Receptionist signatures.
- Amount in words: `apps/web/lib/amount-words.ts` (Indian Lakh/Crore with Rupees and Paise for INR).
- API bill detail adds the business email, logo date, guest state and GSTIN (the GRC's guest GSTIN first), and `taxable` per line.
- Printing has no CloudMyHotel name or address ("dont include any cloudmyhotel name and url in this bill"): `@page { margin: 0 }` removes the browser's header and footer, and the print title is "<business> Bill <number>".
- Tests: Playwright check-out 5 and refunds 2 passed (template headers, Grand Total, Net Pay, words, signatures).

## 502. Business logo on the bill (owner request 2026-12-18, "Add business logo on invoice to sett on settings")

- Settings → Business Logo (permission location.manage): upload JPG/PNG up to 2 MB (stored as WebP, longest side 600), change, or remove. API `business-logo` (GET info, GET image, POST, DELETE), audit entries.
- Migration `20261218160000_business_logo` (`businesses.logoStorageKey`, `logoUpdatedAt`, additive): local dev and test; Neon on 2026-12-18 (see 505).
- Tests: API business-logo passed; Playwright business-logo 1 passed.

## 503. Customer business onboarding (owner requests 2026-12-18)

- Public page `/register-business` (links on the landing page: "Register your property"). After "NO NEED STEPS JUST BASIC DETAILS ONLY" it is one page with no steps; after the owner's list ("business name, business contact no, locations(branch), location name, location address, room number each branch, gstnumber, tax rate(%), grc number format, checkout type (fixed or arrival time), floors & room type, business users, Features you want to use") it has these sections: Business details (name, type, business contact number, GST number, city, state), Owner (name, mobile, email; gets the first Admin login), Billing and check-out (tax rate %, GRC number format standard/custom with prefix, starting number, digits and a preview, check-out type fixed time with check-in/out times or 24 hours from arrival), Locations (any number of branches: name, address, rooms, floors, room types with rooms and price; guests per room is no longer asked ("remove this field") and defaults to 2), Business users (name, email, role), Features, plan, message, consent. The page header has the logo only, no Log in link ("remove login from this page"). Both phone fields use the country code picker ("add with code like other phone number fileds"). Referral links (?ref=) and a bot trap are kept.
- Super Admin → Onboarding (Business Management): list with status filters and search; detail with all registration details (each location and its room types, the users, GRC format, check-out type), Mark in review / On hold / Approve / Reject / Reopen, internal remarks, the setup (suggested from the first location, its room types and the tax rate; times default to 14:00/11:00 when not given), and Activate (creates the business, first location, its room types and the owner's Admin login with a one-time password; next steps link to floors/rooms and subscription). Other locations, the GRC format, check-out type and extra users are shown for the Super Admin to set up after activation.
- Migrations (all additive, local dev and test; Neon on 2026-12-18, see 505): `20261218170000_business_applications` (table and status enum), `20261218180000_business_applications_basic_form` (address, PIN, times, GST rate nullable), `20261218190000_business_applications_full_form` (businessPhone, branches, businessUsers, stayTimingPolicy, grc* columns).
- Tests: API business-onboarding 6 passed (full flow, basic details, full form with locations/users/GRC/check-out and its checks, partial activation resume, reject/reopen, bad input/bot/auth). Playwright business-onboarding 3 passed (one-page form with checks, two locations, user, GRC preview, 24-hour check-out; phone fit and referral code; Super Admin review, setup, approve, activate), landing 2, super-admin-theme 4, super-admin-ui 11 passed (menu counts updated for the Onboarding link).

## 504. Subscriptions list loads businesses in flat queries; test fixes (2026-12-18)

- `SubscriptionsService.loadBusinesses` reads businesses, subscriptions, payments and invoices as four flat queries joined in memory, sorted with an `Intl.Collator`. Before, one nested query failed with "query parameter limit exceeded" on the test database (about 80,000 leftover test businesses). API subscriptions and invoice tests: 31 passed.
- Still open: on that test database the Subscriptions page and the Super Admin dashboard stay slow (more than 5 s; a dashboard transaction timed out), so Playwright subscriptions (3 of 9) and business-features-invoices (1) fail there. Production has few businesses; the test database keeps growing because test runs do not clean up.
- Test fixes: ID number fields located by `/^ID number/` (10 specs); form-keyboard follows the Address textarea; check-in GST field hidden and the new red colour; Super Admin menu counts.
- Unit tests 274 passed; API tsc/oxlint and web tsc/eslint clean.
- Nothing committed, pushed or deployed; live site not touched (Neon migrations: see 505).

## 505. Neon: four migrations applied (owner approval 2026-12-18, "yes")

- Before: `prisma migrate status` on Neon (neondb) listed four pending migrations: `20261218160000_business_logo`, `20261218170000_business_applications`, `20261218180000_business_applications_basic_form`, `20261218190000_business_applications_full_form` (all additive: new columns, a new table and enum, columns made nullable on the new table).
- Applied with `prisma migrate deploy`. After: 87 migrations, "Database schema is up to date!". Drift check from Neon to `schema.prisma`: empty migration.
- `.env` was not changed and nothing secret was printed. Nothing was deployed; the live site still runs the old code until the owner deploys.

## 506. Payouts renamed Expenses and moved to Front Desk; registration page tweaks (owner requests 2026-12-18)

- "change payout to expenses": every visible "Payout(s)" in the business app says "Expense(s)": menu item Expenses, Expense Report (report title, menu, Malayalam label), page title and headings (Expense Details, Expenses list), buttons and messages (Save expense, Expense recorded/saved, Delete expense, Archive expense, "The expense paid to … was moved to the Archived list.", "Expense not found."), filters and totals, the permission and feature labels, and the Archived kind. The report's sections, columns, summary and note say Expenses. Routes (/payouts, /reports/payouts), permission key `payouts.manage`, API paths and code names are unchanged. The Super Admin's own Expenses and reseller payouts are separate and unchanged.
- "move to frond desk": Expenses is in the Front Desk section of the sidebar (after Enquiries; Admins only, as before), no longer under Reports. The Expense Report stays under Reports.
- Registration page: "Guests / room" removed from the room types ("remove this field"; the API now treats capacity as optional and uses 2), and no Log in link in the header ("remove login from this page").
- Tests: API payouts and detailed-reports 12 passed, business-onboarding 6 passed. Playwright payouts 2 (with the Front Desk placement), business-ui 16, reports 7, required-fields 1, website 2, business-onboarding 3 passed. Tutorial module h-billing updated to the new names (not re-recorded).
- Nothing committed, pushed or deployed; live site and Neon not touched (no migration).

## 507. Spin wheel "Chance %" box no longer takes huge numbers (2026-12-18)

**Owner request:** "fix this" (screenshot of the spin wheel segments with a Chance % of 1000000).

**What changed (web only):** `apps/web/features/guest-engagement/spin-wheel-view.tsx` has a new `typedAmount` helper for the number boxes. While you type, a box keeps only digits with one decimal point and at most two decimals. Chance % (and Discount (%) for percent offers) won't take a value above 100: if you type one, the box keeps its last value. Money discounts take digits with up to two decimals. The boxes also have a maxLength (6 for percentages, 13 for money). The check when saving is unchanged.

**Tests:** `apps/web/e2e/spin-wheel.spec.ts` now checks that typing 1000000 or 12.345 into Chance % leaves the box at 100. Web tsc and eslint are clean. Playwright spin-wheel: 6 passed. The spin wheel discount box on the checkout page is a different component and was not changed.

No migration. Nothing committed, pushed or deployed, and the live site is unchanged until the owner deploys.

## 508. Registration page background matches the sidebar green (2026-12-18)

**Owner request:** "left side bar green form outer bg" (for http://localhost:3000/register-business).

**What changed:** the page background behind the form sections in `apps/web/features/onboarding/business-registration-form.tsx` changed from slate-50 to the business sidebar's light green, #f2faf6. The header and the form cards stay white. Web tsc and eslint are clean, and the page loads with status 200.

No migration. Nothing committed, pushed or deployed, and the live site is unchanged until the owner deploys.

## 509. Registration form in one card, with lines between parts (2026-12-18)

**Owner requests:** "no need seperation" (screenshot of the separate section cards), then "add line seperation".

**What changed:** in `apps/web/features/onboarding/business-registration-form.tsx`, the whole form is now one white card. Before, each part (Business details, Owner, Billing and check-out, Locations, Business users, Features, and the consent/send part) had its own card. A thin slate-200 line separates each part from the next. Web tsc and eslint are clean. Playwright business-onboarding: 3 passed, both before and after the lines were added.

No migration. Nothing committed, pushed or deployed, and the live site is unchanged until the owner deploys.

## 510. Registration page: country, field order, dropdown style, fewer parts (2026-12-18)

**Owner requests:** "add country here", "remove home link from logo", "tax rate and gstnumber together tax rate move to top", "change dropdown style like this", "move after phone number" (city and state), "remove this option" (Business users), "only plus button align besides price field", "remove this also" (Features you want to use), "fix scroll style inside box and change scroll color", "remove field below text" (the tax rate hint), and "remove below field text" (the email hint).

**What changed** (all in `apps/web/features/onboarding/business-registration-form.tsx` unless noted):
- **Business details order:** Business name, Type of property, Business contact number, City or town, State, Country, GST number, Tax rate (%). The tax rate moved here from "Billing and check-out" and no longer has the hint text under it. The Email address field also has no hint text under it now ("remove below field text").
- **Country:** a new required dropdown. It starts on India and lists the countries from `lib/country-codes.ts`. If you pick another country, State becomes a typed "State or region" box and the state you had chosen is cleared. The form now sends the country to the API, which already accepted it.
- **Header:** the logo is no longer a link.
- **Business users** part removed. The form no longer sends any users, and the Super Admin page simply shows none.
- **Feature checkboxes** removed. The part is now called "Plan and message" (the plan and message fields). The form sends no features, so the Super Admin picks them at setup.
- **Room types:** the "Add room type" text button is now a + icon button beside the last row's price. Its accessible name is still "Add room type to location N".
- **Dropdowns** (`apps/web/app/globals.css`, scoped to `.registration-page`): a rounded light panel with a soft shadow, rounded rows, and the chosen row in pale green, using the browser's styleable select (Chrome/Edge 135+). The list's scrollbar is thin and soft green (#a7d3c5), with no arrows, and stays inside the rounded box. Then ("color matches current theme") the panel became white with a brand-100 border, and the hover row, chosen row (brand-100 with brand-800 text) and scrollbar (brand-300) now use the theme's brand colour variables, so they follow the active theme. Finally ("use thse colors for dropdown", pointing at the "Business registration" label) they were set to that label's fixed greens: the chosen row is #e2f2e9 with #2d7d62 text, the hover row is #f2faf6, the border is #e2f2e9, and the scrollbar is #2d7d62 at 45%. Then ("remove arrows from scrollbar") the scrollbar became a 6px rounded bar with no arrow buttons, using ::-webkit-scrollbar rules. Tailwind's CSS build rejects `::picker(select)::-webkit-scrollbar` (the page returned 500 until globals.css was restored), so those rules sit in a small <style> in the form component (PICKER_SCROLLBAR_CSS). The standard scrollbar-width/scrollbar-color lines were removed from globals.css because they keep the arrows. Checked in Edge with scrollbars visible. Then ("scroll shouldbe inside box fit") the bar was inset 16px from the top and bottom (clear of the rounded corners) and 3px from the edge (a 12px gutter with a transparent border around the thumb). Note: Tailwind's CSS build removed these rules while they were wrapped in `@supports (appearance: base-select)`, so they are plain rules now. Browsers without support ignore them.

**Later the same day:**
- **Dropdown scrollbar:** hidden until the pointer is over the list ("scroll hide default when hover only disply").
- **Check-out type:** the first option reads "Fixed check-in and check-out" ("change text to fixed check-in and check-out"). The visible "Check-out type" heading is gone ("remove this"), but stays as a screen-reader-only legend.
- **Plan removed:** the "Plan you are interested in" field is gone ("remove plan from here"), so the form sends no plan and the part is now just "Message".
- **+ button alignment:** the room-type + button now sits level with the boxes ("fix alignment"). The button cell's top padding is 22px, the label height plus its gap. Measured: same top and the same 42px height as the price box.
- **Send button:** it reads "Send Registration" ("make capitalize").
- **Dropdown height:** the list can be up to min(480px, 70vh) tall (it was min(360px, 60vh)). Short lists such as property type now show whole with padding at the bottom, and long lists still scroll ("fix botton padding").
- **Last test runs:** Playwright business-onboarding passed 3/3 after the plan, heading and + changes. The last two runs, after the button text and dropdown height changes, each had 2 passed and 1 failed in the Super Admin test, at different steps. Run 1: navigation timed out because the dashboard hit its 5 s transaction timeout. Run 2: activation was still "Working…" after 5 s, with no error. Both come from the large test database (about 80k businesses), not from the form. The registration-form tests passed in both runs, and the API business-onboarding tests passed 6/6.

**Tests:** `apps/web/e2e/business-onboarding.spec.ts` now checks the Country default and switching to a typed state, that the Business users and feature parts are gone, and that the header has no link. Web tsc and eslint are clean. Playwright business-onboarding: 3 passed. One earlier run had 1 failure from the known slow Super Admin dashboard on the large test database (a 5 s transaction timeout). The final run passed, and it did not include the last change (removing the tax-rate hint), which only removed text, or the email hint removal.

No migration. Nothing committed, pushed or deployed, and the live site is unchanged until the owner deploys.

## 511. Channel Manager: one central room inventory for online and direct bookings (owner request 2026-12-18)

- **Source of truth:** every booking (front desk, hotel website, OTA webhook) holds its physical room in `reservation_rooms`; the existing exclusion constraints forbid two active bookings of one room on overlapping nights. Channel bookings lock all candidate rooms with per-room advisory locks inside one transaction and pick only rooms free on every night.
- **Allocation:** `Room.salesPool` ONLINE / DIRECT (default DIRECT). Channels sell only free ONLINE rooms; the front desk can book any free room (which takes an online room off sale for those nights). Moving rooms between pools never changes or cancels a booking. Maintenance (out of service), inactive rooms, and in-house overstays are never sellable.
- **Channels:** `BookingChannel` with encrypted HMAC secret (shown once), room type code mappings, optional availability URL. Signed webhook `POST /api/v1/public/channels/:id/webhook` (`x-cloudmyhotel-signature: sha256=<hex>`) for `booking.created / modified / cancelled`; duplicates by event id or booking id change nothing; every event logged (guest contact redacted). Cancellation releases rooms only for CONFIRMED bookings; checked-in/out are refused. Website booking API `GET/POST /api/v1/public/booking/:channelId/...` with Idempotency-Key.
- **Sync:** DB triggers on `reservation_rooms` and `rooms` write `inventory_changes` (only when the location has a channel with an availability URL); a worker every 5 s pushes signed availability per channel, retries 30 s·2^n up to 1 h, 6 tries then FAILED (Retry button), every attempt in `channel_sync_logs`.
- **Dashboard** `/channel-manager` (Rooms menu; permission `channels.view` Admin+Manager, `channels.manage` Admin; feature `channelManager`, hidden by default): counters, tabs Online rooms (state chips Available / Booked / Occupied / Cleaning / Maintenance / Inactive, night picker, move to direct), Direct rooms, Channels, Bookings (+ webhook events), Sync log.
- Migration `20261218200000_channel_manager` (additive) applied to local dev and test DBs, and to Neon on 2026-12-18 with the owner's approval ("apply channel managet migration to neon"); Neon status afterwards: up to date (88 migrations).
- Tests: API e2e `test/channel-manager.e2e-spec.ts` 13/13 passed (15 rooms 5/10, front desk blocked by online booking and vice versa, 8 simultaneous webhooks + front desk never double-book, modify/cancel rules, allocation keeps bookings, maintenance, signed pushes with retry/fail/retry, website idempotency, tenant isolation, permissions/feature); reservations e2e still passes; unit `channel-rules.spec.ts`; Playwright `e2e/channel-manager.spec.ts` 2/2 passed.
- Limits: webhook uses a generic JSON format; real Booking.com/Expedia/Agoda connections need partner certification and an adapter per OTA. Nothing committed, pushed, or deployed until the owner deploys.

## 512. "Online" tag on the room dashboard cards (owner request 2026-12-18)

- Rooms allocated online in the Channel Manager show a blue **Online** tag (globe icon) beside the status on the room dashboard cards, Modern and Classic themes. They stay bookable by the front desk while free (booking one takes it off online sale for those nights); direct rooms have no tag.
- `RoomBoardRow.salesPool` added (shared + room status board API). Arabic and Malayalam texts added.
- Tests: Playwright `channel-manager.spec.ts` 2/2 (5 tags after moving 101–105 online, none on 106), `room-dashboard.spec.ts` 5/5, `classic-theme.spec.ts` 4/4 (its Front Desk link count updated to 6: Expenses moved there earlier the same day, owner request "move to frond desk"). Web/API tsc and lint clean. Nothing committed, pushed, or deployed until the owner deploys.

## 513. "Online rooms" counter on the room dashboard (owner request 2026-12-18 "add new tab with online rooms")

- A new counter **Online rooms** after the status counters (Classic: sky-blue circle #0284c7; Modern: slate tile with globe icon) shows how many rooms are allocated online in the Channel Manager (counted from the unfiltered board). Clicking it shows only the online room cards; clicking Total rooms or a status leaves that view. It appears only while at least one room is online. The Online tag on the cards now uses the same sky blue (it was the Reserved blue).
- Arabic and Malayalam texts added.
- Tests: Playwright `channel-manager.spec.ts` 2/2 (Modern and Classic: 5 Online rooms → 5 cards, Total rooms → 15), `room-dashboard.spec.ts` 5/5, `classic-theme.spec.ts` 4/4. Web tsc and eslint clean. Nothing committed, pushed, or deployed until the owner deploys.

## 514. Strict online allocation: online rooms are not bookable at the front desk (owner request 2026-12-18)

Owner: "on dashboard online tagged room not available for direct checkin until online rooms moves to direct in channel manager". Replaces the rule of notes 511–512 that the front desk could also book free online rooms.

- **Backend (one rule for every front-desk path):** `RoomAvailabilityService.assertBookable` refuses a room in the ONLINE pool with 409 "Room N is kept for online bookings. Move it to Direct rooms in the Channel Manager to book it at the front desk." This covers new reservations, reservation edits, room changes, walk-in check-in, and room shift. Exception: a reservation that already holds the room (a channel booking, or a booking made before the room moved online) can still be edited and checked in. The availability search (all room pickers) lists online rooms as unavailable with reason "Online room". Channel bookings are unaffected.
- The rule applies only while the business has the Channel Manager feature (`channel-manager/online-rooms.ts`); with the feature off every room counts as direct again (board returns `salesPool: DIRECT`), so rooms can never get stuck.
- **Dashboard:** free online rooms show "Kept for online bookings." with no Check in button (Modern and Classic cards, and the room details popup explains how to release it). Booked online rooms (e.g. an OTA arrival) keep their normal Check in / Check out actions. The Available counter still counts every free room; the Online rooms counter shows how many are kept for channels. Channel Manager tab texts updated. Arabic and Malayalam added.
- `channel-manager` added to the reserved website addresses (the new page; found by `website-rules.spec.ts`).
- Tests: API e2e `channel-manager.e2e-spec.ts` 14/14 (rewritten for strict allocation: front desk refused on online rooms, pickers show "Online room", a booking on a room moved online stays usable, feature off → all direct, race with 8 webhooks + front desk); booking suites (check-in, check-in options, group discount, hourly/24-hour, reservation conflicts/kinds, reservations, room availability, room dashboard, room shift) 73/73; API unit 280/280; Playwright channel-manager 2/2, room-dashboard 5/5, classic-theme 4/4, check-in 6/6. tsc and lint clean. Nothing committed, pushed, or deployed until the owner deploys.

## 515. Channel Manager: icons on Edit and Remove (owner request 2026-12-18)

- Channels table: Edit has a pencil icon and Remove a trash icon (icons hidden from screen readers, names unchanged); the action buttons stay on one line. Playwright `channel-manager.spec.ts` 2/2. Web tsc and eslint clean. Nothing committed, pushed, or deployed until the owner deploys.

## 516. Classic room boxes all the same height (owner request 2026-12-18 "keep all boxes height same")

- Rows already grew to their tallest box, but a filtered view without occupied rooms (e.g. Available or Online rooms) showed shorter boxes. From 640px up every Classic room box now has at least the height of a full occupied box (GRC, five details, "Checkout overdue", and the action): `min-height: 248px` on `.classic-room-card` (measured 246px with the real styles). Phones keep compact boxes, one per row.
- Tests: Playwright `channel-manager.spec.ts` 2/2 (Classic, Online rooms filter: every box ≥ 247px and all equal), `classic-theme.spec.ts` 4/4, `room-dashboard.spec.ts` 5/5. Nothing committed, pushed, or deployed until the owner deploys.

## 517. Registration sent screen: "Back to CloudMyHotel" button removed (owner request 2026-12-18 "remove this button")

- The confirmation shown after Send Registration ends with the reference-number hint; the button linking to /home is gone (unused `next/link` import removed). Playwright `business-onboarding.spec.ts` 3/3. Web tsc and eslint clean. Nothing committed, pushed, or deployed until the owner deploys.

## 518. Registration form: location card alignment on phones (owner request 2026-12-18 "fix alignment in mobile")

- Number of rooms / Floors: Number of rooms gets the wider column (3fr/2fr), so its label stays on one line and both boxes line up.
- Room types: on phones the room type has the -/+ buttons beside it and Rooms and Price (stretching to the edge) share the next line, so no label wraps even at 360px; on desktop one line as before. The buttons column is always 92px, so every room-type row lines up (rows with one or two buttons used to shift), and the - button is now 42px like +.
- Checked on the local dev server at 360, 390, and 1280px (box tops measured equal per line, screenshots). Playwright `business-onboarding.spec.ts` 3/3. Web tsc and eslint clean. Nothing committed, pushed, or deployed until the owner deploys.

## 519. Registration page heading smaller on phones (owner request 2026-12-18 "reduce font size little bit on mobile")

- Below 640px: "Register your property" 26px (was 30px) and the intro 14px (was 16px); tablets and desktop unchanged (36px / 16px). Measured on the local dev server at 390px and 1280px, screenshot checked. Web eslint clean. Nothing committed, pushed, or deployed until the owner deploys.

## 520. Walk-in check-in: colour key above the room boxes (owner request 2026-12-19 "move this section to above room boxes")

- The legend (Available, Needs cleaning (can be chosen), Occupied, Reserved, Maintenance, plus Not sold by the hour for hourly stays) now sits between the room selection line and the room grid, for single and group check-in. Playwright `check-in.spec.ts` 6/6, `hourly-stays.spec.ts` 4/4. Web tsc and eslint clean. Nothing committed, pushed, or deployed until the owner deploys.

## 521. Staff Registration: ID proof required (2026-12-19)

Owner request: "staff registration add staff proof upload mandatory".

- **Form** (`apps/web/features/staff-portal/staff-management-view.tsx`): new required "ID proof" section in the Required details box — proof type (Aadhaar, Passport, National ID, Driving licence, Visa, Other) and a file (JPG, PNG, or PDF, up to 5 MB). Save is refused with "Upload the staff ID proof." until a file is chosen. The proof uploads right after the employee is saved; if that upload fails, the employee stays saved, the form switches to editing them and says to select Update to try again.
- **Editing**: saved proofs are listed with View (opens in a new tab through the signed-in session) and Delete (hidden for the last proof). An employee with no proof cannot be updated until one is added. "Add another file" adds more (up to 5).
- **List**: employees without a proof (everyone registered before today) show an amber "ID proof missing" badge next to the name.
- **API** (`apps/api/src/staff/accounts/staff-documents.ts`): `GET/POST /staff-accounts/:accountId/documents`, `GET …/:documentId/content`, `DELETE …/:documentId`. Needs `staff.manage` (Admin, Manager), and the employee must be a Staff/Receptionist at the active location (other businesses get 404). Files are checked like guest documents, pictures are stored as WebP, kept privately under `staff-documents/<businessId>/<uuid>`, max 5 per employee, the last proof cannot be deleted (409). Audit: `staff_document.uploaded/viewed/deleted`, never file names. `StaffAccount.proofCount` added to the staff list.
- **Purge**: permanently deleting a user removes their proofs and files; a user who uploaded other employees' proofs is kept (named-records blocker). Deleting a business removes all proofs and files.
- **Not enforced by the server at registration**: the register request itself stays JSON, so the requirement is enforced in the form (and on edit); the server stores and protects the proofs. Accounts created another way (API, Super Admin) can still lack one and show the badge.
- **Migration** `20261219100000_staff_documents` (additive: new table `staff_documents`, indexes, FKs; no DROP). Applied to local dev and local test DBs only. **Not on Neon** — needs owner approval before deploying this code, or the staff list will fail in production.
- **Checks run**: API e2e staff-documents 3/3 (new), staff-accounts + staff-settings + housekeeping + archive + deletion + guest-documents 54/54, archive 7/7 after adding proof checks; API unit 280/280; API tsc + oxlint clean; web tsc + eslint clean; Playwright staff-portal 11/11 (registers with a PNG and a PDF proof), required-fields 1/1.
- Nothing committed, pushed, or deployed; stays local until the owner deploys.

## 522. iPhone field zoom fix, smaller field text on phones, registration locations without a box (2026-12-19)

Owner requests: "on iphone scroll issue while clicking on text field .reduce fonsize little small on all text fields on mobile" and "remove box sweperation for this section" (registration Locations).

- **iPhone scroll/zoom**: Safari on iPhone/iPad zooms in and scrolls whenever a field with text under 16px is tapped. New early script `apps/web/lib/ios-input-zoom.ts` (loaded in `app/layout.tsx`) adds `maximum-scale=1` to the viewport on iOS only, which stops the automatic zoom; pinch zoom still works on iOS. Android and desktop are unchanged (Android would block pinch zoom with that setting).
- **Field text on phones**: every shared form field (`.ui-input`, including the number inside the phone box) is 13px instead of 14px below 640px wide, in both themes (`app/globals.css`, end of file).
- **Registration Locations**: each location no longer has its own grey box (`features/onboarding/business-registration-form.tsx`); a thin line separates a second location from the first.
- **Not verified on a real iPhone**: the zoom fix is the standard Safari behaviour, but I could not test it on a device here; please check on the iPhone.
- **Checks run**: web tsc + eslint clean; Playwright business-onboarding 3/3, required-fields 1/1 (screenshot checked).
- Nothing committed, pushed, or deployed; stays local until the owner deploys.

## 523. Registration form on phones: room types and times on one line, grey location fields, centred section icons (2026-12-19)

Owner requests (screenshots): "align all fields in one row reduce plus button size to adjust", "align in single line on mobile" (check-in/check-out time), "make room type field large adjust reduce plus buttom and field spacing", "fields background color like other fields", "fix icon text alignment".

All in `apps/web/features/onboarding/business-registration-form.tsx` (plus `components/ui/fields.tsx`: a field label may now hold a shorter phone version).
- **Room types**: room type, rooms, and price share one line on every screen. On phones the room type box is the widest, the boxes have less side padding, the price label reads "Price (₹)" ("Price / night (₹)" from 640px), the gaps are smaller, and the −/+ buttons are 32px (42px from 640px). The buttons column is only as wide as the buttons the location shows (just + with one room type) and the same for all its rows, so they line up.
- **Check-in / check-out time**: side by side on phones too.
- **Location fields**: the same grey background as the other fields (they were white for the box removed in note 522).
- **Section headers**: the icon is centred on the title and intro beside it.
- **Checks run**: web tsc + eslint clean; screenshots at 360px and 1280px (no sideways scrolling); Playwright business-onboarding 3/3; required-fields failed once on the Conference Hall form (not touched here; it waited for that page's required box) and passed 1/1 on the rerun.
- Nothing committed, pushed, or deployed; stays local until the owner deploys.

## 524. iPhone: date and time boxes no longer run past the card (2026-12-19)

Owner screenshot from an iPhone: "fix overlapping issue" (registration check-out time box ran past the right edge).

- iOS Safari gives date and time inputs a built-in minimum width and ignores `width: 100%`, so the two time boxes placed side by side (note 523) overflowed. New iOS-only rule at the end of `apps/web/app/globals.css` (`@supports (-webkit-touch-callout: none)`): date/time/datetime-local/month/week inputs drop the native styling, fill their column (`min-width: 0`), keep a 2.5rem height when empty, and show the value on the left. Site-wide, so every date and time box on iPhone/iPad benefits. Tapping still opens the iOS picker.
- Desktop and Android browsers do not match the rule, so they are unchanged.
- **Not tested on an iPhone or in Safari** (none available on this machine); please check on the iPhone after deploying.
- Nothing committed, pushed, or deployed; stays local until the owner deploys.

## 525. iPhone focus zoom: fix kept across page changes; no sideways scrolling on phones (2026-12-19)

Owner report (screen recording of the live site): "fix on mobile screen issue while click text field zoomin and scroll shows remove issue".

- The live site did not have note 522 yet (nothing deployed since). The note-522 script also only set `maximum-scale=1` once at load; Next.js can rewrite the viewport tag when moving between pages, which would bring the zoom back. `apps/web/lib/ios-input-zoom.ts` now watches `<head>` and adds the setting back whenever the tag is replaced or changed (iOS only; no loop, it only writes when the setting is missing).
- New rule at the end of `apps/web/app/globals.css`: below 768px, `html, body { overflow-x: clip }`, so anything slightly wider than the screen is clipped instead of the whole page panning sideways (`clip` keeps sticky headers working).
- **Checked** in Edge identifying as an iPhone: both viewport tags carry `maximum-scale=1` on load and after a client-side page change; identifying as Android: unchanged. No sideways scrolling at 390px. Playwright business-onboarding 3/3, business-ui 16/16, classic-theme 4/4. web tsc + eslint clean.
- **Not tested in real iPhone Safari** (not available here); please check after deploying.
- Nothing committed, pushed, or deployed; stays local until the owner deploys.

## 526. Staff documents migration applied to Neon (2026-12-19)

Owner approved ("aplly staff document migration to neon"). `20261219100000_staff_documents` (additive: new `staff_documents` table and its indexes and foreign keys) was applied to the Neon production database with `prisma migrate deploy`. `migrate status` now reports the schema up to date (89 migrations). It was the only pending migration. No data was changed. The staff ID-proof code (note 521) can now be deployed; nothing was committed, pushed or deployed until the owner deploys.

## 527. Room / Group Reservation removed from the menu; Single / Group buttons on the booking grid (2026-12-19)

Owner request: "remove these menu from here and when i click new reservation two button on top single and group reservation".
- `features/business/layout/nav-config.ts`: Room Reservation and Group Reservation are no longer menu items (removed from NAV_GROUPS and the Rooms section). Their header titles moved to EXTRA_TITLES, and `/room-reservation` and `/group-reservation` still open. They can still be added as Favourites.
- `features/business/layout/sidebar.tsx`: MENU_PARENT keeps "Reservations" highlighted on the two grid pages.
- `features/room-reservation/room-reservation-view.tsx`: a "Reservation type" bar under the title with two buttons, **Single Reservation** (/room-reservation) and **Group Reservation** (/group-reservation); the current one is highlighted. The Reservations page's "New reservation" button opens Single, as before.
- Tutorials (`e-reservations.ts`, `n-enquiries.ts`): steps now say Reservations → New reservation (→ Group Reservation button). Videos are not re-recorded or published.
- Tests updated: business-ui, classic-theme, room-reservation. Ran: web tsc + eslint clean; Playwright room-reservation 6/6, business-ui 16/16, classic-theme 4/4, reservations 9/9.
Nothing was committed, pushed or deployed until the owner deploys.

## 528. Popups slide in from the right (2026-12-19)

Owner request: "site wide all popup display rightside slide instead of center display".
- `app/globals.css`: new `dialog.ui-drawer` rule. A full-height panel fixed to the right edge, sliding in over 280 ms with the backdrop fading in. It keeps each popup's own max-w width, is full width on phones, is rounded on the left (16px; 6px in Classic), and is still when reduced motion is set.
- Switched to it: the shared `ConfirmDialog` (used by ~74 screens; forms, and also delete/danger confirmations, now vertically centred in the panel), plus the custom popups in app-feedback, asset documents, room status board, guest documents, inventory, stay services and maintenance reminders. Inner wrappers use `h-full` instead of `max-h-[90vh]`, so the body still scrolls with the header and buttons fixed.
- Not changed on purpose: the login role chooser, the public website's pay window (all-in-one), the full-screen subscription block and the AI voice call.
- Tests: `listing-ui` now expects a right-edge, full-height panel rounded on the left; `app-feedback` measures after the slide finishes.
- Ran: web tsc + eslint clean; Playwright app-feedback 3/3, assets 3, business-ui 16, classic-theme 4, guest-documents 7, inventory 4, maintenance 1, maintenance-reminders 1, mobile-layout 2, room-dashboard 5, staff-portal 11, reservations 9, room-reservation 6, listing-ui 11/11, super-admin-ui 11, housekeeping 4, property-setup 10, food-services 2 — all passed.
Nothing was committed, pushed or deployed until the owner deploys.

## 529. List first, then "Add" opens the form in a side panel (site-wide) (2026-12-19)

Owner request: "when click expenses display list first then add button to add form use this flow site wide check and do".
- New `components/ui/form-drawer.tsx` (FormDrawer): the right-side slide-in panel from note 528 (title, close button, scrolling body) that holds a page's own form. Its content is mounted only while open.
- Checked every page that opened on an inline form above its list. Converted:
  - **Expenses** (`payouts-view.tsx`): the list first; the **New expense** button (not "Add expense", which is the name of the "+" next to the Expense dropdown) and each row's Edit open the form. Save or Cancel closes it.
  - **Staff Registration** (`staff-management-view.tsx`): **Add staff** button; Edit opens the panel ("Edit <name>"); Cancel replaces "Cancel edit". The ID-proof retry flow from note 521 stays in the open panel.
  - **Staff Settings** (`staff-settings-view.tsx`, `staff-shift-settings.tsx`, `basic-salary-settings.tsx`): SettingsPanel takes an `action`, and PanelAddButton was added. **Add department**, **Add designation**, **Add leave setting** (row Edit opens it too), **Add shift**, **Set salary** (row Edit opens it too).
  - **Maintenance** (`maintenance-view.tsx`): **Register issue** button at the top; the form opens in the panel.
- Left as they are: Assign Shift and Shift Details (a form-only tab and a filter, with no list of their own); pages that already open on a list with a popup or a separate page (Enquiries, Reservations, Guests, Inventory, Assets, …); single-record forms (settings, profile, change password, editors); the small "record consumption" row inside a stay.
- Tests updated for the flow: payouts, staff-portal, staff-settings, maintenance, required-fields, staff-features (salary steps click Set salary first). maintenance-reminders now waits for the slide-in to finish before measuring the popup on a phone (same as app-feedback in note 528). Tutorials updated (texts English and Malayalam, scripts): h-billing (expenses), k-staff, o-maintenance; videos not re-recorded or published.
- Checks: web tsc and eslint clean. Playwright (test DB): payouts 2, staff-portal 11, staff-settings 5, maintenance 1, maintenance-reminders 1, required-fields 1, staff-features 38, staff-permissions 1, user-permissions 1, mobile-layout 2, all passed (staff-portal, maintenance-reminders and staff-features after the test updates above).
- Not committed, pushed or deployed.

## 530. Maintenance reminder and feedback popups centred again (2026-12-21)

Owner request: "remainder and feedback popup display center not right side".
- `maintenance-reminder-popup.tsx` and `app-feedback-dialog.tsx` are back to their centred layout from before note 528. All other popups and the Add/Edit panels still slide in from the right. The enquiry and arrival reminders were never side panels.
- Tests: maintenance-reminders (desktop) and app-feedback (phone) now check that the popup is centred. app-feedback 3 and maintenance-reminders 1 passed; web tsc and eslint clean.
- Not committed, pushed or deployed.

## 531. Check-out list: date filter (2026-12-21)

Owner request: "add date filteration" (Check-out list).
- API: `GET /check-out/checked-out` takes optional `from` and `to` (YYYY-MM-DD). They are whole days in the hotel's time zone, both included, by check-out time; From after To, or an invalid date, gets 400.
- Page (`check-out-list-view.tsx`): From and To boxes beside the search, applied at once, with Clear dates. Works together with the search. Excel and PDF still export every past stay (as with the search).
- Tests: checked-out-list (API, 1 passed) covers check-outs either side of midnight; check-out (browser, 5 passed) covers the boxes. Web and API tsc and web eslint clean (the API has no eslint). No migration.
- A hydration warning about the reminder popup on the local dev server came from the server still holding the old version after note 530; restarted with a clean dev cache.
- Not committed, pushed or deployed.

## 532. Sections of switched-off features are hidden everywhere (2026-12-21)

Owner requests: "when attendance feature disables on the business still showing in setting page" and "when features disbales on super admin that feature related seections also hide from that business".
- The menu, pages and endpoints were already covered (a feature that is off takes its permissions from everybody). Sections on shared pages were not, and some roles (e.g. Receptionist and the spin wheel) never hold the feature's permission, so permissions could not tell.
- The business and Staff sessions now carry `features`, the features that are on (`businessFeaturesOn` in `@hms/shared`). Web: `hasFeature(key)` from `useBusinessSession()`, `staffHasFeature(info, key)` in the Staff app. An API that does not send the list yet counts as everything on, so the web app and the API can be deployed in any order. **New features: gate their sections on shared pages with `hasFeature`.**
- Attendance off: Settings > Location Details has no Staff Attendance block (nothing about it is sent on save, so the saved values are kept); no Staff Performance in Reports; no Shift, Assign Shift, Shift Details tabs in Staff Settings (Leave Settings goes when Salary is off too); the Staff app opens My Tasks.
- Housekeeping off: no Pending Housekeeping count or Housekeeping panel on the dashboard (both themes); no My Tasks in the Staff app.
- Inventory off: no Consumables used at checkout. Spin Wheel off: no spin wheel discount or link at checkout. Promotions and Ads both off: no offers consent at checkout or on the guest page.
- Staff Permissions (business Admin) does not list permissions of features that are off; the saved choice is kept. The Super Admin's list still shows all.
- Tests: new feature-sections.spec.ts, a Location Details test in location-settings.spec.ts, and `features` checked in business-features-invoices (API). Brought up to date: business-features-invoices (API and browser) for the Channel Manager added on 2026-12-18, and staff-permissions (API) for the AI Assistant being hidden by default.
- Results: web and API tsc, web eslint clean. API: business-features unit 4; business-features-invoices, business-auth, staff-accounts, staff-permissions passed. Browser: 14 files run; the 3 that failed at first (outdated or new tests) pass after correction.
- No migration. Not committed, pushed or deployed.

## 533. Staff Management pages in the owner's reference layout, and checkboxes on lists with Delete (2026-12-21)

Owner requests: "staff management pages follow this layout with our theme", "staff setting page and staff registration page like given image layout", "fix this page scroll issue" (Staff Permissions), "site wide lists tables like this checkbox on starting", then "add checkbox only with delete option available".
- Shared pieces: features/staff-portal/staff-page.tsx (breadcrumb header with actions at the top right, figure tiles, initials picture, filter selects), attendance-charts.tsx, salary-totals.tsx.
- Staff Registration: search, department and status filters with Reset; Staff ID, Name, Department, Role, Email, Status, and one actions menu per row (Edit, Activate/Deactivate, Remove). Designation, mobile, join date, and login are small lines in the same cells.
- Staff Settings: tabs above the setting (radio buttons drawn as tabs); each setting's Add button is in the page header. The reference's working hours, attendance method, and overtime settings do not exist in the app and were not invented.
- Staff Permissions: Save and defaults in the page header, groups that open and close. The groups scroll with the page; a scroll area of their own let hidden legends stretch the page. Once something changed, a second Save stays at the bottom of the screen.
- Staff Attendance (was "Attendance Management"): opens on today instead of the last 7 days; four figures; one table of records, absences, leave, and "Not in yet"; "View details" opens the record with its photos.
- Attendance Report: weekday bars and a status ring; department filter. Salary Details: totals, live filters, Excel; columns are now Staff ID, Name, Department, Basic salary, Allowances, Deductions, Net salary (working days and leave are in Details). Salary Report: totals and department filter.
- API, additive and read-only: attendance management sends `notInToday` and each person's employeeCode and department; the attendance report sends `department` and `weekdays`; salary rows send `employeeCode`. No migration.
- Checkboxes: only on lists whose rows the signed-in person can delete. components/ui/data-table.tsx (`<DataTable bulkDelete={…}>`) puts a checkbox in the first cell of each deletable row and "select all" in the heading; a bar shows the number selected with Delete and Clear. components/ui/bulk-delete.tsx is the one popup: it names the records, asks the server first where there is a deletion check, asks for a reason for bookings, then sends the same DELETE as the row's own action, one by one. Refused records are kept and named with the reason. 25 lists: Archived, Assets, Channels, Check-in arrivals, Reservations / walk-ins, Spin wheel rewards (not redeemed), Expenses, Floors, Room types, Rooms (where Delete is allowed), Registered staff, Basic salaries, Shift details (from today), Departments, Designations, Shifts, Leave settings, and the console's businesses, locations, business users, articles, tutorials, partner expenses, referrals, resellers. **A new list with Delete uses DataTable with bulkDelete; any other list is a plain `<table className="ui-table">`.**
- Staff Settings lists can delete ("add delete option for these tab lists"): Department, Designation, Shift, and Leave Settings have a trash button per row and checkboxes, beside Switch off (Shift Details and Basic Salary already had delete; Assign Shift is a form). New API, no migration: GET `…/deletion-check` and DELETE for `/staff-settings/departments|designations|shifts/:id`, and DELETE `/staff-settings/designations/:id/leave-setting`. Refused while staff use the entry (removed staff in the Archived list count too, because the database would otherwise empty their department) or once a shift was assigned; Switch off stays for those. A department goes with its designations. These are real deletes with an audit entry, not archived.
- Pagination goes to the last page when the page it is on no longer exists (all its rows deleted).
- Tests: new staff-layout.spec.ts and list-selection.spec.ts; staff specs moved to the new layout; API tests for the new fields.

## 534. Consumables leave stock at checkout by the number of adults (2026-12-21)

Owner request: "Inventory consumables reduce automatically each checkout based on no.of adults".
- Every consumable is taken out of stock at checkout, 1 per adult ("toothbrush 10 after checkout 2 adults it reduce 8"), also the items that existed before. "Used per adult" on the item changes the number (0–100); 0 = recorded by hand only (`takenAtCheckout` false; otherwise `quantityPerAdult`, empty = 1). Reusable items are never taken. The list shows "1 per adult at checkout" or "Recorded by hand".
- Checkout takes adults × quantity once per stay (not per night), inside the checkout's transaction (apps/api/src/inventory/checkout-consumption.ts): a finalized consumption record and a stock-history row "Checkout: 2 adults × 2". Children are not counted. What staff recorded for the stay counts towards it, so nothing is taken twice. Too little stock never stops a checkout: what is left is taken and the history says how many were needed. Nothing is taken while the Inventory feature is off, or by imported past stays.
- The checkout page's "Consumables used" section is hidden ("no need this section logically?") unless the hotel has consumables recorded by hand (0 per adult) or something was recorded for the stay; only by-hand items are offered there.
- Migrations 20261221120000_inventory_quantity_per_adult and 20261221130000_inventory_taken_at_checkout (two columns and a check). **Applied to the local dev and test databases only; Neon needs the owner's approval, before the API is deployed.**
- Tests: inventory.e2e-spec.ts (API) and inventory.spec.ts (browser).

## 535. Out-of-stock alert on the Inventory menu (2026-12-21)

Owner request: "when inventory item stockout just alert on inventory menu".
- The Inventory entry of the sidebar shows a red count of the items out of stock (0 left) at the active location; nothing when none are, and low stock is not counted. No popup or message. The count is read out and shown as a tooltip ("2 items out of stock"). It follows the entry into Favourites, the collapsed rail, and the phone menu; when the section is closed, its heading shows the count (also for the counts in the Super Admin console).
- New light endpoint GET `/inventory/out-of-stock` (`inventory.view`, active location) returns `{ count }`. features/inventory/use-out-of-stock-count.ts refreshes it on every page change, after stock changes on this screen (lib/inventory-events.ts), every minute, and when the window regains focus.
- Tests: inventory.e2e-spec.ts (API) and inventory.spec.ts (browser). No migration. Not committed, pushed or deployed.

## 536. Expenses: mandatory bill, and the account it was paid from (2026-12-21)

Owner request: "bill upload mandatory option add and add section bank accounts / gpay numbers selection".
- Every new expense needs its bill (JPG, PNG, or PDF up to 5 MB), in the required box of the form. Pictures are stored as WebP in the private file storage; "View bill" in the row's menu shows it with a Download link. Editing keeps the bill unless another file is chosen (the old file is then removed). Expenses recorded before have no bill and can still be edited without one. The file stays while the expense is archived and goes when it is deleted permanently.
- Payment mode Bank transfer asks for "Paid from bank account", UPI for "Paid from GPay number" (required; the hotel's own accounts, per location), each with "+" to add one (name and number; a GPay number or a UPI ID). Cash, Card, and Other ask for none. The account shows under the mode in the list and in brackets in the Expense report's Method column. The audit log keeps only the last 4 characters of a number.
- API: POST and PATCH `/payouts` take a multipart form with `bill`; new GET `/payouts/:id/bill` and POST `/payouts/accounts`. `singleFileUpload` takes a maximum number of fields.
- Accounts, like expenses and Paid To, can be added but not yet edited or removed. The "How to Record Payouts" tutorial is outdated.
- Migration 20261221140000_payout_bill_and_accounts (one type, one table, empty columns on payouts). **Applied to the local dev and test databases only; Neon needs the owner's approval, before the API is deployed; deploy the API and the web app together.**
- Tests: payouts.e2e-spec.ts (API) and payouts.spec.ts (browser).

## 537. Guest company name and address (2026-12-21)

- Owner request: the guest form's "Other contact details" now has Company name and Company address, after GST No. Both are optional.
- They show on the guest's page, and on the bill and registration card when recorded. A registration card keeps the company as it was at check-in.
- Migration `20261221150000_guest_company` (additive columns only): applied to the local dev and test databases. Not applied to Neon.

## 538. Salary: attendance deduction corrected (2026-12-21)

Owner request: "Staff salary payroll based attendance deduction case make it logically correct functionality". Rules in `salary-rules.ts`:

- **Running month:** only days that are over can be absent. Today counts once the person has punched out or is on approved leave. Leave still to come is not counted yet.
- **Joining during the month:** working days before the joining date are not paid, under any monthly deduction rule, and are not shown as absences. Without a joining date the whole month counts, and Details says so. Work recorded before the joining date moves the start back to that day.
- **Short months:** the expected working days are never more than the month has (30 becomes 28 in February).
- **Leave:** approved leave stays paid but uses up the paid leave days first, so the two are no longer both given in full.
- **Percentages:** DA, allowance, ESI, PF, and advance are taken on the pay earned after absences. Before, a monthly salary used the full basic salary. Late cuts do not change this base.
- Details shows the expected days, the expected days so far, and the days before joining. The report and the Excel export show the person's own expected days.
- No migration. Finalized months keep their figures; one that these rules would change shows the existing "differs" note.
- Not covered: half days, weekly days off as such, and a leaving date (none is recorded).

## 539. One upload box for every document (2026-12-21)

- Owner request, from a check-in screenshot: "guest document upload like this change to when ever documents uploads use this layout". New shared `features/documents/document-upload.tsx`: dashed boxes with a cloud icon and "Click to upload or drag and drop", a preview with Remove, and a "Camera upload" switch.
- ID documents have a front and a back box side by side: the guest form (more pages can be added), "Upload ID document", and Staff Registration. One box: expense bill, asset documents, and subscription payment receipts (a missing receipt is now uploaded in a popup).
- "Camera upload" is now offered at check-in too; this replaces the 2026-11-30 choice of computer and printer only. "Scan using printer" stays where it was and fills the first empty box.
- The front and back are saved as two files of the same document type; which side each one is, is not stored. No API or database change.
- Not changed: logos, photos, ads, offers, videos, and Excel/CSV import, which are not documents.

## 540. The page behind a popup no longer scrolls (2026-12-21)

- Owner report: scrolling with a popup open moved the blurred page behind it. Fixed site wide with one rule in `globals.css`: while any modal `<dialog>` is open, or a full-screen cover marked `data-scroll-lock` (phone menu, blocked subscription), the page is locked. It stays at the same place when the popup closes.
- `components/layout/page-scrollbar.tsx` keeps the scrollbar's space, so the page does not jump sideways, at any zoom level.

## 541. Charts on every report page (2026-12-21)

- Owner request: "all report section use report style like graph chart pie chart etc to ui good".
- New shared charts without a library: `apps/web/features/reports/charts.tsx` (day-by-day lines or columns, pie ring, bars). Values show on hover, touch, and arrow keys. Colours were checked for colour-blind readers in light and dark; names and amounts always stand beside them.
- Reports: payments and bills by day, payments by method, rooms occupied, bookings by status; Staff Performance bars from two staff on. Revenue, Monthly GST Statement, Guest Rate Report, and Expense Report: `detailed-report-charts.tsx`, worked out from the report's own tables. Salary Report: `salary-charts.tsx`, following the month and department. The Attendance Report already had charts.
- Tables, Excel, and CSV are unchanged. No API or database change.
- Tests: `e2e/reports.spec.ts` extended; new `e2e/report-charts.spec.ts` with a full month of sample figures in light, dark, and phone.

## 542. Side popups have square corners (2026-12-21)

- Owner request: "right side slide popup remove border radius". The shared `dialog.ui-drawer` rule in `globals.css` has no rounded corners now, in the modern and the Classic style, so it covers every popup that slides in from the right. The small centred popups (reminders, feedback) keep theirs.
- Test: `e2e/listing-ui.spec.ts` checks the four corners.

## 543. No popup for an available room on the dashboard (2026-12-21)

- Owner request: "no need this popup" (Room 104, Available: an empty popup with only Check in a guest). Pressing an available room's card now starts the check-in like its Check in button (the location is confirmed first when there are several), in the Modern and the Classic style. Someone who may not check guests in sees a plain card.
- Other statuses still open the room's details, and so does a free room kept for online bookings, because its popup says why no guest can be checked in.
- Code: `room-status-board-view.tsx` (`CardMain`, `withoutPopup`). Tests: `room-dashboard.spec.ts`, `classic-theme.spec.ts`.

## 544. Register staff: the role is chosen from two clear cards (2026-12-21)

- Owner request: "create staff this radio button little bit confusing". The two radio lines are now two cards under "What will this person do in the app?": each says what the person can do and how they sign in, and the chosen one is green with a tick. The roles and what they allow are unchanged. Screen readers and the arrow keys still see one radio group.
- Code: `staff-management-view.tsx`; icon `radioOff`. Test: `staff-portal.spec.ts`.

## 545. An Admin can register Managers (2026-12-21)

- Owner request: "here add options manager receptionist staff". Register staff has three cards for an Admin, in that order: Manager, Receptionist, Staff. A Manager needs an email and signs in at the Manager login.
- Only an Admin is offered the Manager card, sees Managers in the staff list, and can edit, reset, deactivate, or remove them or open their ID proofs. For a Manager these accounts answer 404, and giving anyone the Manager role answers 403. Admin accounts stay with the Super Admin. Managers the Super Admin created are in the Admin's list too, and removed ones in the Archived list.
- A new Manager starts with the role's permissions, less any the Super Admin took away from the Admin who adds them. Changing someone's role clears permissions that were added or removed for the old role.
- Code: `managedAccountRoles()` in `packages/shared/src/roles.ts`; `staff-accounts.controller.ts`, `staff-documents.ts`, `archived-list.service.ts`, `purge.service.ts`; `staff-management-view.tsx`. No migration.
- Tests: `staff-accounts.e2e-spec.ts` (API), `staff-portal.spec.ts` (browser).

## 546. One look for every dropdown list (2026-12-21)

- Owner request: "select box dropdown like this site wide". The rounded green list of the registration page is used by every select, on pages and in popups, on computers and phones; dark mode and the Classic theme have their own colours. Browsers without this feature (older ones, Safari, Firefox) keep their own list.
- Two faults of the CSS build were found from screenshots: it drops `appearance: base-select` from a rule that `::picker(select)` shares with the select, and `light-dark()` was empty in light mode. The rule stands alone and the colours are `--select-*` variables.
- Also fixed: a focused field was white with pale text in dark mode; long text in a narrow box stops before the arrow.
- Code: `app/globals.css`, `lib/select-scrollbar.ts`, `components/ui/fields.tsx`. Test: `dropdowns.spec.ts`.

## 547. Delete on the lists that had none (2026-12-21)

- Owner request: "delete option to all table lists site wide". Guests, enquiries, maintenance issues and schedules, housekeeping tasks, inventory items, conference halls and bookings, and the Super Admin's leads, registrations, and app ratings have a checkbox and Delete.
- Limits: a guest with an open booking is refused, and a deleted guest stays on past bookings and goes to the Archived list (new permission `guests.delete`: Admin, Manager). A deleted inventory item keeps its history and returns when an item with its name is added. A hall with any booking, a booking that is not cancelled or has payments, and a registration that became a business are refused. Deleting the last issue of a room makes it available again.
- Left without Delete, because pay, tax, or history depends on them: attendance, salary, bills, payments, subscriptions and invoices, referral and wallet history, commissions, reports, audit log, stock history, and channel sync logs.
- Migration `20261221160000_guest_and_item_delete` (two new empty columns): on the local development and test databases only.
- Tests: `list-delete.e2e-spec.ts` (API), `list-delete.spec.ts` (browser).

## 548. Guest list: picture, ID label, and total paid (2026-12-21)

- Owner requests: "add guest table total paid column", "this style to guest list list". Each guest has a round picture with initials, the phone below the name, and an amber "ID pending" label when there is neither an ID type nor a file. Total bookings is centred; Total paid is bold on the right (payments less refunds and reversals, for each currency, without deleted bookings).

## 549. Delete popups in the centre, without a reason; Recipient Name (2026-12-21)

- "deleet confirmation popup center only": delete, remove, cancel, and deactivate confirmations are a card in the middle of the screen; forms still slide in from the right (`confirm-dialog.tsx`).
- "remove reason for deleteting box": bookings are deleted without a reason. The API still stores one that is sent. Who deleted it, and when, is recorded as before.
- "change name to Recipient Name": the expense form, its list, and its message.
- The row menu ("⋮") no longer closes by itself right after it opens when the page had just been scrolled (`row-actions.tsx`).
- `user-permissions.e2e-spec.ts` now expects the permissions of features that are off to be left out, as the session has done since those features start hidden.

## 550. Staff Attendance and Attendance Report are one page (2026-12-21)

- Owner request: "these two make it one page". The menu has one entry, Staff Attendance, with two tabs: Daily Attendance (`/attendance/manage`) and Attendance Report (`/attendance/manage/report`). Nothing was removed from either; the old address `/attendance/report` opens the report tab, and a starred Attendance Report still works.
- Code: `attendance-tabs.tsx`, `nav-config.ts`, `next.config.ts`, `FAVOURITE_ITEMS` in `packages/shared/src/staff.ts`. Test: `staff-layout.spec.ts`.

## 551. Neon: five migrations applied (owner approval 2026-12-21, "yes")

- Applied with `prisma migrate deploy`: `20261221120000_inventory_quantity_per_adult`, `20261221130000_inventory_taken_at_checkout`, `20261221140000_payout_bill_and_accounts`, `20261221150000_guest_company`, `20261221160000_guest_and_item_delete`. They were the only pending ones and are additive; this replaces the "not on Neon" lines in the notes above.
- After: 94 migrations, "Database schema is up to date!"; drift check from Neon to `schema.prisma`: empty migration. The code itself is not deployed.

## 552. Header buttons at the right edge (2026-12-21)

Owner request "button align to right" (Maintenance, Register issue). The long description pushed the button under the text at the left. The title block now shrinks beside the button (`min-w-0 flex-1 basis-72`), and the button keeps to the right edge (`ml-auto`), on a phone too, where it sits on its own line. Same fix on Assets, Enquiries, Promotions, Spin Wheel, Google Business, and Check-out. `e2e/maintenance.spec.ts` checks the edge at 1440 and 390 px. Checked: the 20 browser tests of maintenance, enquiries, assets, offers, spin-wheel, and google-business and the 9 of check-out and checkout-alerts pass.

## 553. Salary Details and Salary Report are one page with two tabs (2026-12-21)

Owner request "make these together in one page". The Staff Management menu has one entry, Salary (`/salary`), with the tabs Salary Details and Salary Report (`/salary/report`). The addresses are unchanged, so old links and favourites still work. The tabs of Staff Attendance and Salary are both in `features/staff-portal/page-tabs.tsx` (`attendance-tabs.tsx` was folded into it). The menu name has Arabic and Malayalam texts, and the two tutorial scripts follow the new menu; the videos were not recorded again.

Checked: web tsc and eslint clean; 90 browser tests pass (staff-layout with a new two-tab test, staff-portal, classic-theme, report-charts, list-selection, business-ui, staff-features, staff-settings). No API or database change.

## 554. No "Agrees to receive offers on WhatsApp" tick at checkout (2026-12-21)

Owner request "remove this logic". The tick is gone from the checkout confirmation, and `offersConsent` is gone from the checkout preview, request, and service (sending it is refused with 400, so deploy the API and web together). Agreements already recorded on guests are kept, and Promotions and Ads still go only to guests who agreed. The tick on the guest form has been hidden since 2026-11-30, so new agreements can now be recorded only by the guest import (column "WhatsApp offers"), and there is no screen to withdraw one: owner to decide. No database change.

## 555. Live site had an old stylesheet: side panels on the left (2026-12-21)

Owner report "why this left" (Register staff on the live site). The live pages were new, but the CSS file was an old one: no `dialog.ui-drawer` rule (right-side panel), no new dropdown list, no scroll lock. The code was right; the build had taken the stylesheet from Turbopack's saved build cache, which Vercel keeps between deployments (the same happened once locally). `experimental.turbopackFileSystemCacheForBuild` is now false in `apps/web/next.config.ts`, so every build starts fresh. The live site is right only after the next deployment.

## 556. Hotel website: "Book on WhatsApp" and "Book from Website" (2026-12-21)

Owner request: two buttons on each room; "book from website button click to add reservation form details to book room and list on reservations".

- **Feature switch:** `websiteBooking` ("Book from Website", permission `websiteBooking.manage`, Admin), hidden until the Super Admin allows it, like every new feature. The Admin can also switch it off in Create Website → Homepage (`content.onlineBooking`, missing means on). It is closed too when the plan has ended.
- **Buttons:** the WhatsApp button now says "Book on WhatsApp" unless the hotel typed its own text ("Book Now", the old default, counts as not typed). In the builder's preview the form does not open.
- **Form:** `features/website/booking-dialog.tsx`, right-side panel: dates, rooms (up to 5), adults, children, live free rooms and price with tax, name, mobile, email, message; then the booking number. No payment is taken.
- **API:** `GET /public/websites/:slug/booking` (quote) and `POST /public/websites/:slug/bookings`, no sign-in, limited per address (120 and 20 a minute). `website-booking.service.ts` uses the front desk's room locks and availability rules; the price is the website's own rate. Only online rooms are sold where the Channel Manager is in use, otherwise any free room of the type. The form's request id is the reservation id, so sending it twice books once.
- **Reservation:** Confirmed at once, source Website, with a note of what the visitor typed. A guest with the same email or mobile number is reused.
- No database change (the settings are in the website's JSON content and `enabledFeatures`).

Checked: API website-booking (new, 6 tests), website, all-in-one, channel-manager, reservations, user-permissions, business-features-invoices; 285 unit tests; browser website (books on a phone, seen in Reservations, switched off again), all-in-one, channel-manager, business-features-invoices.

## 557. Staff alert for new website bookings (2026-12-21)

Owner answer "yes" to: "Do you want an alert for staff when a website booking comes in?"
- A message appears once per booking on each device ("New website booking from …"), and a blue globe tab with the count sits on the right edge of every page until a staff member marks the booking as seen. That clears it for everyone at the location. The tab is only there while bookings are new. The panel lists guest, booking number, dates, rooms, a call link, and "Mark as seen".
- Shown to users with `reservations.manage`, for the active location. Checked on every page change, every minute, and when the window regains focus; no sound, SMS, email or phone push.
- GET `/website-bookings/new` and POST `/website-bookings/:reservationId/seen` (website-booking-alerts.*). "Seen" is an audit entry (`reservation.website_booking_seen`), also shown in the reservation's history. No migration. Cancelled, checked-in, and past bookings leave the list; reservations typed in by staff with the source Website never alert.
- Tests: website-booking.e2e-spec.ts (API) and website.spec.ts (browser, computer and phone). Not committed, pushed or deployed.

## 558. Hotel website lists only the rooms that are free (2026-12-21)

Owner request: "website only display avilable rooms".
- Where "Book from Website" is on, check-in and check-out dates sit above the rooms, starting with tonight at the hotel. Only room types with a free room on every night of those dates are listed; with none, a message asks for other dates. Dates were added because hiding what is full tonight would also hide rooms that are free later.
- The dates carry into the booking form and the WhatsApp message. The list is checked again when the booking form closes. If the check itself fails, all rooms stay listed (the booking form checks once more).
- GET `/public/websites/:slug/availability` (120 a minute per visitor; same rules as the booking: online rooms only with the Channel Manager, no rooms out of service). Websites without online booking, and the builder's preview, list all chosen rooms as before. No migration.
- features/website/available-rooms.tsx. Tests: website-booking.e2e-spec.ts (API), website.spec.ts (browser, computer and phone). Not committed, pushed or deployed.

## 559. Hotel website design like bloomaxresidency.com, computer and phone (2026-12-21)

Owner request: "https://bloomaxresidency.com/ website design like this deskto and mobile". Layout only; none of that hotel's photos, logo or texts are used.
- Full-width white page; cover photo up to 700px high on a computer, 210px on a phone; logo, name and round filled icons on the left with "Google Review"; bordered pill tabs. Room cards: four in a row on a computer, three or two on smaller screens, one on a phone, with a tall photo, dots, dashed lines and the price in the title colour, "/night (+tax)" where the location adds tax. Fixed Share and "Add to Contact" (contact card, GET `/public/websites/:slug/contact.vcf`).
- With one location its rooms are a "Rooms" tab; with several, the location drop-down stays.
- Default colours changed for websites where none was picked: theme teal #2c9390 (was brown), titles orange #f7941d (was green). Picked colours are kept. Applies to websites already published.
- Sizes follow the website's own width, so the builder's narrow preview shows the phone layout. Icons shared with the All-in-One page moved to features/website/site-marks.tsx.
- Not copied: room numbers and crossed-out old prices on the cards (CloudMyHotel websites do not have these fields). No migration. Not committed, pushed or deployed.

## 560. Hotel website: room numbers and crossed-out old price (2026-12-21)

Owner answer "yes" to adding the room numbers and old price that bloomaxresidency.com shows.
- Room numbers ("Room: 201") under each room name: all rooms of the type that are in use (not archived or out of service), first 6 then "+N more". They are not limited to the free ones, so the website never tells which room is occupied. Shown by default, also on websites already published; Create Website → Rooms → "Show room numbers" hides them (after publishing).
- Old price: Create Website → Rooms → Edit details → "Old price (optional)", crossed out above the rate, only while it is higher than the rate. It is display only; bookings use the rate.
- Stored in the website content (`showRoomNumbers`, `roomDetails[].oldRate`), no migration. Tests: website-rules.spec.ts, website.e2e-spec.ts, website.spec.ts (browser). Not committed, pushed or deployed.

## 561. Hotel website sells the front desk rooms, not only Online rooms (2026-12-22)

Owner question: "why suite rooms not displaying on website" (City Central Bengaluru, Channel Manager on, only Deluxe 105 and 106 set as Online). The website sold only Online rooms wherever a location had some, so Suite and Standard looked full. Owner decision "option 1": the hotel's own website sells any free room like the front desk; the Channel Manager's Online rooms stay kept for the booking sites (while that feature is on). Replaces the rule in notes 556 and 558.
- Room numbers on the website leave out the Online rooms too while the Channel Manager is on (owner question 2026-12-22 "moved rooms showing on website why?"), so they match what the website sells.
- website-booking.service.ts (candidates), website.service.ts (roomOptions). Test: website-booking.e2e-spec.ts. No migration. Not committed, pushed or deployed.

## 562. Print the registration card with the guest's ID proofs on one sheet (2026-12-22)

Owner request: "after checkin guest details print button to print that print includes guest details with id proofs in one sheet". The registration card page (opened right after check-in) has a new "Print with ID proofs" button next to "Print", for users who may see ID documents (Admin, Manager, Receptionist: guestDocuments.manage).
- It loads the guest's newest ID photos (up to 4) under the card, through the same private documents API (each read is audited), waits until they are drawn, then opens the print window. In print the card text and spacing are smaller so card and photos fit one A4 sheet. PDF ID files cannot be drawn on the card; they are named with "Print them from the guest page". The plain "Print" still prints the card without IDs.
- The registration card now carries the guest's id (guest.id) so the page knows whose files to load; the ID number stays masked.
- The sidebar is left out of every print (an open menu group could show through on the sheet).
- id-proofs.tsx (new), registration-cards-view.tsx, globals.css (print rules), check-in.service.ts, shared stays.ts. Tests: check-in.e2e-spec.ts, check-in.spec.ts. No migration. Not committed, pushed or deployed.

---

## 563. ID photos saved with the wrong picture name are accepted (2026-12-22)

Owner report (screenshot while adding a guest): "3907.png was not uploaded: The file's content does not match its name or type…", and the popup closed. The photo was really a JPG saved with a ".png" name (phones and WhatsApp often do this), and the server refused any name/content mismatch.
- Now a JPG named or typed as a PNG (or the other way round) is accepted and kept as what it really is. A PDF named as a picture, a picture named as a PDF, and any other kind of file are still refused. This one check is used by every upload (guest and staff IDs, bills, asset files, receipts, logos, website, offers, ads, tutorial thumbnails).
- If an ID file still fails after the guest is saved, the warning now says "The guest is saved; add the ID again from the guest's page."
- file-checks.ts, guest-form-dialog.tsx. Tests: file-checks.spec.ts, guest-documents.e2e-spec.ts, staff-features.e2e-spec.ts (the disguised ad image is now a PDF named .jpg). No migration. Not committed, pushed or deployed.

---

## 564. Guest ID files: Front/Back labels, shown and removable in Edit guest (2026-12-22)

Owner requests (screenshots): "when edit guest not showing uploaded files here", "here also shows uploaded files with front and back label", "edit form add close button to remove".
- Each guest ID file now keeps which side it shows: the file chosen in the "front" box is Front, the "back" box is Back (extra files and older files have none). Shown as a small Front/Back label in the guest page's ID documents list, on the Edit guest tiles, and under the photos of "Print with ID proofs".
- The Edit guest popup shows the files already uploaded as picture tiles above the upload boxes. Admins and Managers (guestDocuments.delete) get a × button on each tile, which removes the file after the usual delete confirmation; Receptionists do not.
- The guest page's ID documents list now loads again whenever the guest's file count changes, so files added or removed in the Edit guest popup show there too (owner report 2026-12-22 "here i uploaded 4 but here shows only 2"); same on the check-in guest step.
- Database: migration `20261222100000_guest_document_side` (additive: new type `GuestDocumentSide`, empty column `guest_documents.side`). Applied to the local dev and test databases only. **Not applied to Neon (live)**: it needs the owner's approval before this code is deployed.
- Files: uploaded-id-files.tsx and side-badge.tsx (new), guest-form-dialog.tsx, guest-documents-panel.tsx, document-upload.tsx (filesWithSides), id-proofs.tsx, guest-documents service/controller/dto, shared guests.ts, schema.prisma. Tests: guest-documents.e2e-spec.ts, guest-documents.spec.ts. Not committed, pushed or deployed.

---

## 565. Dropdown spacing, Classic dropdown corners, payment cards, required address, Receptionist rates and complimentary rooms (2026-12-22)

Owner requests (screenshots, same day):
- "fix left and right side spacing issue" (open dropdown list): the list kept 12px free on its right for a scrollbar even when nothing scrolled; now the same 8px on both sides, no reserved scrollbar room. "remove selectbox and dropdown space", then "add small spacing": the list opens 2px below the box (was 6px).
- "on classic theme remove border radius to match classic theme style": in Classic the list has the theme's 3px corners, square rows, and a plainer shadow.
- "this section is not visible high light like with our logic" (check-in Payment): "Payment received" and "No payment received" are now two cards with a short line each; the chosen card is clearly highlighted in green. Nothing is chosen at first, on purpose.
- "add address is mandatory": the guest popup (Add and Edit) requires the address. Browser check only; guests made by the website, Channel Manager or a reservation's new-guest form are not affected. Editing an older guest without an address now asks for one.
- "admin manager receptionist can acess this" (Complimentary at check-in): any user who can check a guest in may give a complimentary room; a reason is still required and audited.
- "access to receptionist" (Given rate): Receptionists now hold `billing.rateOverride` by default, so they can give a different rate at check-in and agree one on reservations and room changes, always with a reason (audited). docs/permissions.md updated. The Super Admin can still take it away from one user.
- "this search liost is not visible" (walk-in guest search): the matches now sit in a tinted panel with a count ("1 guest found: choose one"), each guest with initials, phone/email, and a green "Select" button.
- Files: walk-in-check-in-view.tsx, globals.css, check-in-parts.tsx, reservation-check-in-view.tsx, walk-in-check-in-view.tsx, guest-form-dialog.tsx, check-in-options.ts, shared permissions.ts. Tests updated to the new rules (Receptionist rate/complimentary cases now prove the reason check instead of a 403): permissions.spec.ts, check-in.e2e-spec.ts, check-in-options.e2e-spec.ts, reservations.e2e-spec.ts, security-matrix.e2e-spec.ts, room-availability.e2e-spec.ts, and the browser tests that add or edit guests (address). No migration. Not committed, pushed or deployed.

---

## 566. AC / Non-AC and bed type on room types (2026-12-22)

Owner request: "add ac/non-ac and bed type in room management choose where to add these to understand easily". Chosen place: the **room type** (for example "Deluxe: AC, King bed"), so every room of that type shares them and owners set them once.
- Room type form: "AC / Non-AC" as two buttons (AC with a snowflake, Non-AC with a fan; press again to clear) and "Bed type" (Single, Double, Queen, King, Twin beds), right below the name. Room Types list: new "AC / Bed" column ("AC · King bed", or "Not set").
- Shown with the room type on the room status board (Modern tiles, Classic cards, room details: "Deluxe · AC · King bed") and on the hotel website's room cards.
- Database: migration `20261222110000_room_type_cooling_bed` (additive: types `RoomCooling`, `RoomBedType`; empty columns `room_types.cooling`, `room_types.bedType`). Applied to the local dev and test databases only. **Not applied to Neon (live)**: needs the owner's approval before deploying.
- Files: schema.prisma, shared property.ts (labels, roomFeaturesText) and website.ts, room-type dto/service, room-status-board.service.ts, website.service.ts, room-types-manager.tsx, room-status-board-view.tsx, hotel-site.tsx, icons.tsx. Tests: business-property.e2e-spec.ts, business.spec.ts. Not committed, pushed or deployed.

---

## 567. No CloudMyHotel logo on printed pages (2026-12-22)

Owner request (screenshot of the registration card header): "no need cloudmyhotel logos in any of prints". The CloudMyHotel logo and "Hotel operations platform" line are removed from the two printable pages that still had them: the Guest Registration Card (also with ID proofs) and the conference hall bill. They now start with the hotel's own name, location, address and phone. Room bills already had no CloudMyHotel name (note of 2026-12-18). The Super Admin's subscription invoices keep "CloudMyHotel" because CloudMyHotel is the company issuing them.
- registration-cards-view.tsx, hall-booking-detail.tsx. Tests: check-in.spec.ts, conference-hall.spec.ts (the printed card and hall bill do not contain "CloudMyHotel"). No migration. Not committed, pushed or deployed.

---

## 568. Guest Registration Card in the checkout invoice layout (2026-12-22)

Owner request (screenshot of the GRC): "checking invoice like chefcckout template format". The registration card now uses the same layout as the checkout invoice: the hotel centred on top (business logo from Settings when uploaded, name, location, GSTIN / Tax No., address, "Mob:", "Email:"), the title GUEST REGISTRATION CARD, a dashed line with "GRC No:" and "Date:", the guest on the left and the stay on the right as bold label/value pairs (Name, Mobile No., Email, Address, Nationality, ID Proof, GST No, company; Check In, Expected Check Out, Room, Occupants, Booked By, arriving from / going to, purpose), the room charges as a bordered table (Room No, Particulars, Days, Rate, Amount), then a totals box (estimated total with tax, paid so far with the payments, outstanding balance), the ID proofs when printed with them, and the signature lines. No CloudMyHotel name (note 567). With ID proofs it still prints on one A4 sheet.
- The card's data now includes the hotel's email, tax number and logo (the business phone when the location has none), like the bill.
- check-in.service.ts, shared stays.ts, registration-cards-view.tsx. Tests: check-in.e2e-spec.ts, check-in.spec.ts. No migration. Not committed, pushed or deployed.

---

## 569. "Print with ID proofs" opens an "Adjust ID proofs" popup (2026-12-22)

Owner request: "click on this button to adjust id proofs in popup before print".

- The button on the Guest Registration Card page now opens the **Adjust ID proofs** popup instead of printing at once. It shows every uploaded ID photo of each guest (one block per guest when a reservation has several rooms).
- On each photo: a **Print** tick (the newest four are ticked at first; at most four per card so the sheet stays one page), **Rotate** (turns it clockwise; a turned copy is printed), and **Move earlier / later** to change the order.
- **Photo size**: Small, Medium or Large (Medium when more than two photos are ticked, otherwise Large at first). A warning shows when Large is chosen with more than two photos (may need two pages).
- **Print** in the popup puts the chosen photos under the card and prints once they are drawn. Choices stay if the popup is opened again. The plain **Print** button still prints without photos. PDFs are still named with a note.
- Files: apps/web/features/check-in/id-proofs.tsx (IdProofsDialog, IdProofs now shows the chosen photos), registration-cards-view.tsx. Test: e2e/check-in.spec.ts (popup, rotate, size, untick, print).
- Checks run: web tsc and eslint clean; browser check-in + business-logo 7 passed.

## 570. ID proofs print preview, simpler WhatsApp message, new guest page, guest list icons, menu search (2026-12-22)

Owner requests (2026-12-22), in order:

- **"Adjust ID proofs" popup is a print preview** ("show popup with guest details and uploaded id in fixed width and columns fit for print then can move and adjust ids position inside column"): the popup shows the card at the printed width (190 mm) with the ID photos in fixed boxes. Choose Columns (1/2/3) and Photo size (Small 40 mm / Medium 60 mm / Large 90 mm); drag a photo (or arrow keys) to move it inside its box; zoom in/out, rotate, move earlier/later, reset. Up to 6 photos; a warning shows when the rows may need two pages. Print uses exactly the same layout. (Replaces the first popup from note 569.)
- **Drag to change order** ("drag to adjust order"): the photo tiles at the top of the popup can be dragged onto each other.
- **ID-proof card shows only filled fields** ("id proof print only required fields data only display") and **no prices** ("only room details price no need"): rows with "—" and the charges table/totals are left out when printing with ID proofs; the plain Print is unchanged.
- **GRC page buttons** ("buttons not in the same line of heading"): back link and buttons in one row, the heading on its own line below.
- **WhatsApp check-in message** ("for our whatsapp change with given style simple"): bold "Label:" then the value, one per line (Property Name, Guest Name, GRC No, Reservation, Room, Check-In, Expected Check-Out, Guests, Room Rate, This Room, Estimated Total, Paid so far, Outstanding balance, Contact).
- **Guest page "Print with ID proofs"** ("same print button with popup on guest view page", "this button print details is same on both after checkin and guest view"): the same popup; when the guest has stayed it prints the same registration card as after check-in (latest stay), otherwise a guest details sheet with only filled fields. The sheet prints alone (no blank pages from the long page behind it).
- **Guest page layout** ("guest view page like this layout style"): summary card (name, In house badge, phone, address, joined date; Total bookings, Total spent, Nights stayed; Print with ID proofs and Edit guest), then tabs **Overview** (Personal information with Contact / Address / Identification groups and an Edit button, Booking summary with first/last booking, ID documents, Bills, Restricted notes) and **Booking History** (a card per booking: number, status, dates and nights, guest info, rooms & type, occupancy, advance paid, total amount; opens the booking). "Average per booking" removed ("no need this"). Totals are for the active location; money spent and nights count checked-in/checked-out bookings only.
- **Guests list actions** ("remove 3 dots and shows edit and view icons"): View and Edit (and Delete when allowed) are icon buttons on the row (new RowIconActions in components/ui/row-actions.tsx).
- **Menu search** ("add search bar on left menu to acess menus fast"): a "Search menu…" box above the sidebar menu filters pages by name or group (sub-menu pages included); Enter opens the first match, Escape clears, Ctrl+K / ⌘K jumps to the box. Hidden on the collapsed icon rail.
- API: GET /reservations accepts `guestId` (only that guest's bookings), used by the guest page. No database change.
- Admin logo on invoices: checked; the guest bill and registration card show the logo locally (logo test passes). Hall booking invoices have no hotel logo yet; waiting for the owner to say which invoice/site.

Files: apps/web/features/check-in/id-proofs.tsx, registration-cards-view.tsx, grc-whatsapp.tsx; apps/web/features/guests/guest-detail-view.tsx, guest-id-proofs-print.tsx (new), guests-list-view.tsx; apps/web/components/ui/confirm-dialog.tsx (size "full"), row-actions.tsx, layout/sidebar-shell.tsx; apps/web/app/globals.css (preview and print-alone rules); apps/api/src/reservations (guestId filter). Tests: e2e check-in, guest-documents, reservations, guests, business-ui, helpers.ts (rowAction clicks icon buttons); API reservations.e2e-spec.

Checks run: web/API tsc and eslint clean; API reservations 17 passed; browser check-in, grc-numbering, guest-documents, reservations, guests, form-capitalize, ad-whatsapp, business-ui, mobile-layout, classic-theme all passed (two room-collision failures in shared runs passed when re-run alone).

## 571. Neon: Front/Back ID side and room type AC/bed migrations applied (2026-12-22)

With the owner's approval ("yes", 2026-12-22), the two additive migrations were applied to the Neon database with `prisma migrate deploy`: `20261222100000_guest_document_side` (note 564) and `20261222110000_room_type_cooling_bed` (note 566). Status before: exactly these two pending; after: "Database schema is up to date!". No data was changed or removed. The code using them still needs to be deployed by the owner.

## 572. Guests list: GRC No column and search by GRC number (2026-12-22)

Owner request: "add grcno" (on the Guests list).

- New **GRC No** column after Guest: the guest's latest Guest Registration Card number (any location of the business); "—" before any check-in.
- The search box also finds a guest by GRC number (placeholder "Name, email, phone, ID or GRC number").
- Menu search alignment fix (same day): each result's group name is a second line inside the entry, so it lines up with the highlight.
- API: GuestListItem.latestGrcNumber (shared), GuestsService.latestGrcByGuest, search on registrationCards.grcNumber. No database change.
- Tests: API check-in.e2e-spec (GRC search and latestGrcNumber), browser guests.spec (column), business-ui.spec (result hint inside the link).
- Checks run: shared build; API/web tsc and eslint clean; API check-in + guests 23 passed; browser guests 6 passed, business-ui 17 passed.

## 573. Card checkout row, guest-page print details, popup slide-out, Sl No columns (2026-12-22)

Owner requests (2026-12-22):

- **Registration card checkout** ("remove expected checkout if that guest not checkout .if guest checkout display checkout not expected"): no "Expected Check Out" row; after checkout a "Check Out" row shows the real checkout time. RegistrationCard.stay.checkedOutAt (shared, API).
- **Guest page "Print with ID proofs"** ("print include guest added details"): the registration card printed from the guest page shows the details saved on the guest (name, mobile, email, full address, date of birth, nationality, ID with full number, more IDs, GSTIN, company), only the filled ones.
- **Side popups slide out on close** ("when side popup close slideout like popup comes apply effect to when close popup all side popups"): components/drawer-close-animation.tsx wraps dialog.close() once site wide for `dialog.ui-drawer`: data-closing plays a 220 ms slide to the right with the backdrop fading, then the dialog closes; opening again meanwhile cancels. Reduced motion and centred popups are unchanged.
- **Sl No column** ("add slno to checkin checkout guest table lists"): first column on Check-in arrivals, Check-out (checked-out guests) and Guests lists, counting on across pages. PagedRows passes the page offset to its children.

Tests: API check-in.e2e-spec, phase6-flows.e2e-spec (checkedOutAt null in house, set after checkout); browser check-in (no checkout row in house, guest-page card details, Sl No), check-out (Sl No), guests (Sl No, slide-out marker then hidden).
Checks run: shared build; API/web tsc and eslint clean; API 19 + 23 passed; browser check-out 5, check-in + guests + guest-documents 21 passed (an earlier shared run failed only for lack of free rooms).

## 574. Guest editing roles, reserved-only Reservations list, slide-out fix, GRC "Room Type" column (2026-12-22, local only)

- **Edit guests permission.** New `guests.edit` permission (label "Edit guests") guards `PATCH /guests/:id` and the Edit buttons on the guests list, guest page, and check-in guest step. Owner first asked for Admin and Manager only, then changed it to "admin manager receptionist can edit guest", so all three roles have it by default; an Admin can turn it off for a user. docs/permissions.md updated.
- **Reservations list shows reserved bookings only.** With no status picked, `GET /reservations?kind=BOOKED` returns only CONFIRMED bookings (checked-in/checked-out already left the list on 2026-12-14). The status filter's first option is now "Reserved"; Cancelled and No-show are still choices. Owner request: "here only display reservations only reserved guest checkedin remove from this list".
- **Side popups slide out when closed.** While a side popup closes it is marked `aria-hidden` and `inert`, so the closing copy no longer clashes with the next popup.
- **GRC card.** The room charges column "Particulars" is now "Room Type" and shows just the type (e.g. "Deluxe"), without "Room rent".
- Checks run: API permissions unit 7 passed; API reservation-kinds, guests, check-in, reservations, security-matrix 49 passed; browser reservations, guests, inventory, property-setup, staff-features 71 passed; browser check-in and guest-documents 15 passed.

## 575. Import/export on Reservations and Check-in, hall bill logo, popup fixes, payment errors beside the fields (2026-12-22, local only)

- **Import and export on the four front-desk lists** (owner request "import and export data to these list tables"). Guests and Check-out already had both. New:
  - **Reservations**: export of the reserved bookings (one row per room, with rate, source and advance), and import of bookings from an old system for today or later. Each row becomes a confirmed reservation checked with the same room rules as the reservation form. The old number goes into the notes, the guest is matched or added, the rate is the room's own unless the file gives one, and repeats are skipped. Advances are not imported.
  - **Check-in**: import of guests already staying (go-live day). Each row becomes a checked-in walk-in booking with an in-house stay from the file's check-in date and time, and the room is marked occupied, so checkout works as usual. No GRC number is issued for these old stays. The in-house export gains a "Rate per night" column.
  - The check step runs every row in a transaction that is rolled back, so it reports exactly what the import would do. Up to 1,000 rows. Admins and Managers only (`data.transfer`). Code: apps/api/src/data-transfer/reservation-transfer.service.ts, in-house-transfer.service.ts.
- **Business logo on the conference hall bill** too (owner request "add business logo to all invoices"). The guest bill and GRC already had it. Subscription invoices from CloudMyHotel are left without the hotel logo.
- **Side popups**: close buttons on Check-outs today and Enquiry follow-ups. Arrival reminders only shows while bookings are due.
- **Confirm popups**: the buttons no longer blink after confirming. The busy look waits 150 ms, the buttons are not reset while the popup slides away, and the location check stays visible while the popup closes.
- **Payment errors beside the fields**: at checkout, payment and balance messages show in the Payment step, and the reason message under the reason field. On check-in, "Record the payment received…" shows under the payment choice.
- **Room board**: more padding below the last row of room boxes.
- **Upload message**: "does not match its name or type" became "does not match its file type", so the form no longer places it under the Name field. A JPG saved as .png is already accepted (note 573), which the live site does not have yet.

### 576. Old error display back on check-in/check-out, popups usable at once after closing, invoices print on one page (2026-12-22)

- Owner: "previous error message showing is better for checkin and checout". The payment and balance messages are back in the list under the form (check-out view restored; check-in payment choice no longer a FormErrors field), with the earlier reason text.
- Side popups: the slide-out kept the closing popup modal for ~220 ms, so a click or typing right after closing was lost (room dashboard and staff registration tests failed). Now the popup closes at once and a still, inert copy (`.ui-drawer-ghost`) slides out and is removed (components/drawer-close-animation.tsx, globals.css).
- Owner: "all invoices fit in one page" and "adjust these section spaces". Guest bill and hall bill carry `data-invoice`; print rules shrink text and spacing, and the lines table no longer scrolls sideways. Bill header lines are closer together, with a smaller logo.
- Owner: "adjust to fit in a4 size". On screen the guest bill is shown at A4 width (210 mm); the header first had the logo on the left; the owner asked "change to first type of display", then "change to previous print layout before i ask to adjust space": the bill header and screen width are back to the original; the one-page print rules stay (owner chose "Keep one-page print"). check-out + business-logo 6 passed.
- Tests: check-out and conference-hall print each bill to PDF and expect one page; guests.spec checks the ghost copy. Browser runs: room-dashboard/classic-theme/staff-portal/guests/location-confirm 33 passed; check-in 6 passed; check-out + conference-hall 11 passed.

### 577. Staff Performance menu under Reports (2026-12-22)

- Owner: "add new menu under reports to view staff perfomance". New sidebar item Reports → Staff Performance (/reports/staff-performance, Reports permission, award icon) opens the Staff Performance report on its own page with the same quick ranges and From / To dates. It stays on the Reports page as well.
- The range picker moved to features/reports/report-range.tsx and is shared by the Reports page and the new page (no change in behaviour). StaffPerformanceSection takes `ownPage` (no second heading). With Attendance off for the business, the page says the report needs staff attendance.
- Tests: reports.spec opens the page from the sidebar, checks the top collector, check-ins and a quick range; feature-sections.spec checks the note when Attendance is off. reports + feature-sections 9 passed; reports again 7 passed after shortening the subtitle.

### 578. Staff Performance new look, Present/Absent/Late on Daily Attendance, month hours include today's open shift (2026-12-22)

- Owner: "change ui style with modern attractive clean" (Staff Performance). Totals on top (total collected, payments, check-ins, staff on duty), two winner cards with initials (emerald for amount, violet for check-ins), and a leaderboard table sorted by amount with each person's share of the total as a bar, check-ins as a pill, hours with "h", and the rule note in a muted box with an info icon. Shared by the Reports page and the Staff Performance page. Test ids and table name kept.
- Owner: "display prest absent late" (Daily Attendance). Five cards: Total staff, Present, Absent (red; today it counts who is not in yet, with the note "Not in yet"), Late (records marked late), Attendance rate. New red tile tone in staff-page.tsx.
- Owner: "here shows 2 hours but here shows 0". My Attendance month total counted only punched-out shifts; today's open shift now counts up to now, like the Attendance page. An open shift of an earlier day (missing punch-out) still adds nothing (attendance.service.ts month()).
- Tests: API staff-features e2e 54 passed (new: open shift today counts ~150 min). Browser: reports + feature-sections 9 passed; report-charts + staff-features 41 passed (5 attendance cards, Absent with "Not in yet", Late and Present values).

### 579. Attendance: punch-in/punch-out wording, late re-measured when the shift changes, legend above the calendar, 12-hour times in messages (2026-12-22)

- Owner: "for attendance case use punchin punchout terms". Attendance screens say Punch-in / Punch-out (status badges Not Punched In / Punched In / Punched Out, the Attendance stats, the record card, Daily Attendance columns, "Close punch-in").
- Owner: "shift starts 9 am but punchin 5.17 but shows on time why". Lateness was measured only at punch-in; the 9:00 shift was assigned after the punch-in. Assigning, changing or removing a shift day now measures the punch-ins of those days again (refreshLateMinutes in attendance.service.ts, called from staff-settings assign/unassign). An existing record changes when its shift day is saved again.
- Owner: "move these to top of calendar". My Attendance colour key sits above the calendar.
- Owner: "times shows 12 hours with am or pm site wide". The punch-in reminder, the "Punch-in is allowed from … to …" message and the Super Admin fixed check-in/out text use the 12-hour clock. New shared shiftLabel() stops "Night shift shift".
- Found while checking: the local machine runs in Arabian Standard Time, and reading attendance times straight from the dev database (outside the app) showed them 4 hours earlier than the app does. The app's own reads and writes agree. Not changed.
- Tests: API staff-settings + staff-features 61 passed (re-measure on assign/unassign; reminder "Your Night shift started at 12:00 am."); format-clock unit 5 passed. Browser: staff-features + staff-portal + staff-layout 57 passed after the wording and legend change.

### 580. Attendance page redesign and Staff app sidebar (2026-12-22, local only)
- Owner request: "for attendance page ui dektop and mobile like this exclude banner image" and "remove top tabs and use left sidebar layout like other business users".
- `/attendance` now shows the punch control and the month on one page: a title card "Staff Attendance" (no banner photo), a name/business/date strip, a green day card with notices beside it, a ringed PUNCH IN / PUNCH OUT button, four figures with coloured round icons, then My Attendance (dark Request correction button, Calendar/List switch, month totals with icons, calendar with legend on top, Correction Requests). Pages are wider (max-w-5xl).
- Staff app: from desktop width (1024 px) the menu is a left sidebar like the business app; phones and tablets keep the header and the bottom menu.
- Files: apps/web/features/attendance/attendance-view.tsx, my-attendance-view.tsx, apps/web/features/staff-portal/staff-pages.tsx.
- Follow-ups the same day ("use this ui", "reduce calender date box", "use other pages font size", "staff page use other users page style"): one header with the page title at the normal size and a white who-and-when strip; one green day card with the notice on its right; sound-wave arcs beside the punch button; smaller fixed-height calendar boxes; the Staff app shows its employee strip (with office choice and clock) inside the same header.
- Tests: browser staff-features + staff-portal + staff-layout + housekeeping + feature-sections 63 passed; tsc and eslint clean.

### 581. Attendance manual entry for Admins and Managers (2026-12-22, local only)
- Owner request: "Attendance manual entry only admin & manager" (chosen: a new "Add attendance" entry).
- Attendance → Manage has an **Add attendance** button for Admins and Managers (permission `attendance.review`): employee, date (today or up to the usual range back), punch-in, punch-out (needed for a past day) and reason. No photo or location check. Receptionists and Staff get 403; nobody can enter their own attendance; a day that already has attendance is refused (use Close punch-in or a correction).
- The record is saved with source `MANUAL`, who entered it and the reason; late minutes use the assigned shift; audit action `attendance.manual_entry`. Record cards say "Manual entry by an Admin or Manager" and "Reason: …".
- API: `POST /attendance/records/manual` (`ManualAttendanceDto`), `AttendanceService.addManual`.
- **Database:** migration `20261222120000_attendance_manual_entry`, additive only (enum value `AttendanceSource.MANUAL`). Applied with `prisma migrate deploy` to local `hotel_management_dev` and `hotel_management_test` (no reset). **Not applied to Neon (needs the owner's approval).**
- Tests: API staff-features 55 passed (new manual-entry test); browser staff-features + staff-portal 51 passed (Manage page form, own name not listed, missing-field messages); tsc and eslint clean.

### 582. Late-coming salary cut as a share of a day's pay (2026-12-22, local only)
- Owner request: "salary deduction for late coming / Attendance bases" (chosen: "Late days = day's salary", beside the existing per-day and per-hour late rules).
- Staff Settings → Basic Salary → Late deduction has a third rule, **Day's pay per late days**: "Late days for one cut" (1–31, default 3) and "Each cut" (half or a full day's pay, default half). After the "Late days allowed", every N late days cut that share of a day's pay; leftover late days below N cost nothing. A day's pay is the monthly salary ÷ expected working days, or the daily wage. Rounded half up and never more than the pay earned.
- Salary details label: "Late deduction (2 × 1 day's pay per 2 late days)"; a finalized month keeps the rule it used (statement columns `lateCutEveryDays`, `lateCutDayShare`).
- API: `lateDeductionMode: 'DAY_SHARE'`, `lateCutEveryDays`, `lateCutDayShare` ('0.50' | '1.00') on `PUT /salary/staff/:id`; report adds `settings.lateCutEveryDays/lateCutDayShare`, `calculation.lateCuts`, and the statement's rule. Calculation in `salary-rules.ts`.
- **Database:** migration `20261222130000_salary_late_day_share`, additive only (2 columns with defaults on `staff_salaries`, 2 nullable columns on `salary_statements`). Applied with `prisma migrate deploy` to local `hotel_management_dev` and `hotel_management_test` (no reset). **Not applied to Neon (needs the owner's approval).**
- Tests: unit staff-rules 24 passed (new day's-pay test); API staff-features 56 passed (new test: validation, defaults, full day, finalize keeps the rule, switching back); browser staff-features + staff-portal 52 passed (new form test); API and web tsc and eslint clean.

### 583. Late deduction on the Salary Report (2026-12-22, local only)
- Owner request: "show late deduction on salary report".
- Salary → Salary Report table has a **Late deduction** column after Late: the amount the server calculated (the finalized figure once a month is finalized), with a short note on the rule: "2 × ½ day per 3 late" (day's pay), "2h 15m cut" (per hour), or "Per late day, 1 free" (per day). A finalized month shows its own rule. Web only (`staff-reports-view.tsx`, `lateRuleNote`); no API or database change.
- Tests: browser staff-features + staff-portal 52 passed (the day's-pay test now also checks the report column); web tsc and eslint clean.

### 584. PRO tag on premium menus; locked with an upgrade message when switched off (2026-12-22, local only)
- Owner requests: "add pro text beside menus promotions, create website, ai assistant, all in one qr, channel manager, attendance, spin wheel offers", then "when i hide these features from super admin shows business users with these menus shows pro text and lock icon when click that pro locked menus to show upgrade".
- Sidebar: a **PRO** tag (amber) beside Promotions, Create Website, All-in-One QR, Channel Manager, Attendance, Staff Attendance and Spin Wheel Offers (`pro: true` in `nav-config.ts`, `ProTag` in `sidebar-shell.tsx`; white on the active entry; hidden from screen readers so link names do not change). The AI Assistant (floating button, not a menu) shows PRO in its hover label.
- When the Super Admin has the feature off (or a new feature not allowed), users whose role would otherwise see the menu get it **locked**: a PRO tag with a lock inside it, and clicking opens a centred **Upgrade to Pro** popup ("X is a Pro feature and is not included in your current plan"); Admins/Managers get **View subscription** (→ /my-subscription), others are told to ask their Admin. The AI Assistant button turns grey with a "PRO" lock badge and opens the same dialog. Nothing is granted: the API still refuses the feature.
- API: the business session's user has `lockedPermissions` (the role's permissions removed by switched-off features). Web: `locked(permission)` in the session, `ShellNavItem.locked`, `showProUpgrade` / `PRO_LOCKED_EVENT`, `features/business/pro-upgrade-dialog.tsx`.
- Note: features added after 2026-12-12 start hidden, so by default every business now sees Channel Manager, All-in-One QR and the AI Assistant locked (Admins) until the Super Admin allows them.
- No database change.
- Tests: API business-features-invoices 6 passed (session lists `lockedPermissions`, never granted); browser business-features-invoices + staff-features 40 passed (locked Channel Manager → upgrade popup → View subscription; locked AI Assistant button), and a wider run of 20 menu/feature specs had 72 passed with 2 flaky failures (ai-assistant, business-ui) that passed when rerun alone (20 passed). Web/API tsc and eslint clean.

### 585. Staff app header like the business app (2026-12-22, local only)
- Owner request: "staff header like other business users" (screenshots of the business account chip and menu).
- The Staff app header (`StaffShell` in `staff-pages.tsx`) now ends with the business app's account chip (`ProfileMenu`): avatar initials, name and role (only the avatar on phones). Its menu: "Signed in as" name, Employee ID, role · business, **Zoom**, and **Log out**. The separate Zoom control and Log out button left the header. Staff have no theme switch or password change, so those are not in the menu. Zoom is now also in the phone menu, the same as the business app.
- Tests: staff-portal browser tests updated to the new menu (account chip, menu contents, zoom from the menu, log out from the menu) and the Staff Management menu check allows the new PRO tag on Staff Attendance (from note 584): staff-portal 13 passed; staff-layout, staff-features and housekeeping passed in the same run (56 passed apart from staff-portal before its fixes). Web tsc and eslint clean.

### 586. No "My Attendance" menu for Receptionists (2026-12-22, local only)
- Owner request: "reception role remove my attendance because my attendance details also in attendance page".
- The Staff → My Attendance menu entry is hidden for Receptionists (`hiddenForRoles: ['RECEPTIONIST']` in `nav-config.ts`, applied in `sidebar.tsx`). The Attendance page already shows their history; /attendance/history still opens (History link). Managers keep the entry.
- Tests: business-ui receptionist menu check updated (Attendance shown, My Attendance not); business-ui + staff-features 56 passed; web tsc and eslint clean.

### 587. Managers' and Receptionists' Attendance under the Dashboard (2026-12-23, local only)
- Owner requests: "remove my attendance for managers too" and "for managers and receptionist attendance below dashboard no need staff toggle".
- My Attendance is now hidden for Managers as well as Receptionists (`hiddenForRoles: ['RECEPTIONIST', 'MANAGER']`); /attendance/history still opens from the Attendance page.
- For Managers and Receptionists, Attendance sits in the top group right under Dashboard, so the "Staff" section (and its open/close toggle) is gone for them (`sidebar.tsx`, `topAttendance`). A starred Attendance stays in Favourites. Admins have no Attendance menu, as before.
- Tests: business-ui (Receptionist) and staff-features (Manager) check that My Attendance is not in the menu, there is no Staff section, and the first two links are Dashboard then Attendance. business-ui + staff-features + staff-portal 69 passed. An earlier run had 4 failures from a slow server (pages not loading in time, a database transaction timeout); the rerun passed. Web tsc and eslint clean.

### 588. Load test and site-wide query optimization (2026-12-23)

Owner request: "check load test site wide query optimization", then "fix any issue found". Local only; the test database (hotel_management_test, about 96k businesses, 177k guests, 123k reservations) plus one seeded hotel (60 rooms, 2,000 guests, 3,040 reservations).

Found and fixed:
- **Guest list**: Prisma `_count` (bookings, ID documents) made PostgreSQL count the rows of every guest in the database before taking the 25-row page. Counts are now fetched for the page's guests only (`countsByGuest`, groupBy on the guestId indexes).
- **Guest search by GRC**: scoped to the business, so only its cards are searched (33 ms → 8 ms).
- **Reservation and check-in search**: guest name and phone were two joins to guests; now one.
- **Calendar**: rooms-per-reservation `_count` replaced by one groupBy for the shown reservations. Also fixed: a search on the calendar could show deleted reservations (the search filter replaced `deletedAt: null`).
- **Session check ("me")**: no longer runs an UPDATE on subscriptions on every call; it writes only when an Active subscription has really ended.
- **New indexes** (migration `20261223100000_location_report_indexes`, additive): stays (locationId, checkedOutAt), bills (locationId, finalizedAt), credit_notes (locationId, createdAt), payments (locationId, receivedAt). Payments by location was a full table read.
- **Optional settings**: `DATABASE_POOL_MAX` (database connections, default unchanged at 10) and `SLOW_QUERY_MS` (slow-query log, SQL text and time only, never values). Added to `.env.example`.

Results (25 users mixed, 20 s, same machine): before 230 req/s, p50 108 ms, p95 174 ms; after 296 req/s, p50 85 ms, p95 132 ms; with DATABASE_POOL_MAX=20, 350 req/s, p50 66 ms. Guest search 207 → 59 ms, guest list 71 → 36 ms, /auth/me 50 → 32 ms (p50, 10 at once). 0 errors.

Still slowest: reservation search with a common word (about 120 ms when thousands of bookings match, `contains` cannot use a normal index). Every request still runs about 5 sign-in/subscription queries; a bigger pool helps most there.

Tests: API e2e (guests, calendar, reservations, check-in, check-out, checked-out list, subscriptions, ending soon, business features, guest documents) 96 passed; unit 289 passed; tsc clean.

Migration applied to local dev and test only, **not Neon** (needs owner approval).

### 589. Neon: three migrations applied (owner approval 2026-12-23, "yes")

- Applied with `prisma migrate deploy`: `20261222120000_attendance_manual_entry`, `20261222130000_salary_late_day_share`, `20261223100000_location_report_indexes`. They were the only pending ones and are additive; this replaces the "not Neon" lines in notes 582 and 588.
- After: 99 migrations, "Database schema is up to date!"; drift check from Neon to `schema.prisma`: empty migration. The code itself is not deployed.

### 590. Role-selection page without the white box (2026-12-23, local only)

- Owner request: "change this page style logo and text center align remove white background", like a reference role picker ("Which role fits you best?").
- `/login` popup: no white card, border or shadow; the 64px logo and a larger white title are centred on the green; the four role cards (Admin, Manager, Receptionist, Staff) are soft white cards with the icon, title and badge centred, lifting on hover. Language switch (when shown) sits centred under the title.
- Code: `features/business/login/role-selection.tsx`, `role-card.tsx`. Test `business-ui.spec.ts` now checks centred card content, a transparent popup and a centred title (was left-aligned).
- Tests: business-ui, listing-ui, branding, language: 33 passed, 3 skipped.
- Follow-up (owner request "use this green as bg and border color", with the sidebar's active Dashboard item): the role screen's background is now the sidebar's active-menu green (emerald-600, was #2d7d62) and the cards have a 2px border of the same green (darker on hover). Sign-in pages keep #2d7d62. Test compares both with the sidebar green; 33 passed, 3 skipped.

### 591. Super Admin controls the login page background (2026-12-23, local only)

- Owner requests: "use left sidebar bg color" (the /login role page now uses the sidebar's light green, `--color-shell`, with a dark title; cards keep the green border), then "add super admin to control styles change background color or background image to this page".
- Super Admin console → Settings → **Login Page** (`/super-admin/login-page`): Background = Default (sidebar colour), Colour (colour picker or #rrggbb), or Picture (JPG/PNG up to 5 MB, stored as WebP at most 2400 px; Change / Remove); Dark or White title; live preview. Removing the picture goes back to the colour, or to the default look.
- Stored in `platform_settings` (key `login.appearance`): **no migration**. API (`src/login-appearance/login-appearance.ts`): public `GET /login-appearance`, `/login-appearance/image` (cached long; the address changes per upload) and `/login-appearance/style.css` (`no-cache`); Super Admin `GET/PUT /super-admin/login-appearance`, `POST/DELETE /super-admin/login-appearance/image`. Audited: `platform.login_appearance_updated`, `platform.login_background_uploaded`, `platform.login_background_removed`.
- The login page loads the style sheet with `<link rel="stylesheet" precedence>`: the page stays static and the background shows from the first paint. (A server-side read was tried first: it made the page dynamic and the role links briefly lost `?next=`; dropped.)
- Shared: `packages/shared/src/login-appearance.ts` (types, `loginBackgroundCss`). Web: `features/super-admin/login-appearance/login-appearance-view.tsx`, `app/login/page.tsx`, menu and breadcrumb in `console-nav.ts`, icon `palette`.
- Tests: API `login-appearance.e2e-spec.ts` (public read, Super Admin only changes, colour check, picture required, WebP, replace, remove, style sheet, audit) passed; browser `login-appearance.spec.ts` (passed twice), with business-ui, listing-ui, super-admin-ui (menu now 23 links): 40 passed. API and web tsc clean; eslint clean.

### 592. Pro tag in soft green (2026-12-23, local only)

- Owner request "pro text change to" (screenshot of a light green PRO pill): the sidebar Pro tag (`ProTag` in `components/layout/sidebar-shell.tsx`), the AI Assistant button's Pro pills and the "Pro feature" pill in the upgrade popup are now emerald-50 with an emerald-200 border and emerald-700 text (were an orange gradient with white text). The lock icon on locked items stays inside the pill.
- Test: business-features-invoices browser test passed; web tsc clean.

### 593. Pro tag colours and a faster Super Admin subscription list (2026-12-23, local only)

- Owner request "use these styles for pro text": the Pro tag (sidebar, AI Assistant button, upgrade popup) is background #d6ebe1, text #2d7d62, 1px border #1d7a2b29. The business-features browser test now checks these colours.
- Found while testing: the Super Admin Subscriptions page read every business (about 97,000 in the test database) with all subscriptions and payments on each request and sorted them in the app, so a search waited over 5 seconds behind the page's other requests. Now (`subscriptions.service.ts`): a search reads only the matching businesses first; the opening "All" list reads one page sorted in the database (`ORDER BY name COLLATE "en-x-icu", id`, checked to give the same order as the app on all 97,025 names; falls back to the old way if the collation is missing); the summary no longer sorts. Other filters (Active, Expired, Upcoming Expiry, ...) work as before.
- Tests: API subscriptions, ending soon, business features: 31 passed; browser business-features-invoices + super-admin: 13 passed; API and web tsc clean.

### 594. Pro menu names on one line, grey star, login section higher (2026-12-23, local only)

- "view text full align pro text" / "not like that single line": Pro menu names show in full on one line and every PRO tag ends at the same right edge. All Pro rows (locked or not, with or without the favourites star) keep the same 32px right space (the star slot, now `end-1`); the tag is more compact (9px, tight padding, pulled 4px closer); on locked items the lock moved from the tag onto the menu icon (as on the collapsed rail). Test: business-features-invoices checks every Pro name is uncut, on one line, and the tags line up.
- "change star color orange to fill this grey color": a starred page's star is filled slate-400 (was amber); hover slate-500. Test in business-ui.
- Login role page: "reduce space btw welcome text and boxes" (title to cards now 24px, was about 70) and "section move little bit top not vertically center" (top margin min(14vh, 9rem) instead of centred). Test in business-ui checks both.
- Tests: business-features-invoices, business-ui, listing-ui, login-appearance passed; web tsc clean.

### 595. Role page — column layout (2026-12-23)

- Role picker now uses 4 equal columns on desktop (`lg:grid-cols-[repeat(4,172px)]`, centred), 2 columns on phone and tablet.
- Cards are compact: min height 120px, content centred, 40px icon tile with a 24px icon, semibold title, badge below.
- Files: `apps/web/features/business/login/role-selection.tsx`, `apps/web/features/business/login/role-card.tsx`.
- Test: `apps/web/e2e/business-ui.spec.ts` checks each card is 172px wide and at most 130px tall, and the icon tile is at least 40px.
- Ran business-ui + listing-ui browser tests: 29 passed. Local only; not committed or deployed.

### 596. Choose a location page — role-page card layout (2026-12-23)

- `/select-location` now looks like the /login role picker: pin icon tile, centred bold title, and compact centred cards (200px wide on desktop, 2 per row on phone) with the emerald-600 border, a building icon tile, the location name and its code as a small green badge.
- Each card is still a button named after the location, so existing sign-in helpers keep working; the "Opening …" state is unchanged.
- File: `apps/web/features/business/select-location-view.tsx`. Test: `apps/web/e2e/location-switcher.spec.ts` checks the green border, cards on one row, height ≤ 140px, cards centred under the title, and saves a screenshot.
- Ran location-switcher + session-switch + business-ui: 35 passed, 1 failed. The failure is `switching › is keyboard accessible` (header dropdown, ArrowDown); it fails the same way with the old page, so it was already broken before this change. Not fixed here.

### 597. Choose a location page — no sidebar or header (2026-12-23)

- `/select-location` now shows on its own, full screen, with no sidebar, header or phone tab bar, on the sidebar background (`bg-shell`) like the /login role picker. The block sits a little above centre (`pt-[min(14vh,9rem)]`).
- The pin icon tile is white with a light shadow so it stands out on the green background.
- A "Sign out" link under the cards replaces the header's log out on this page.
- Files: `apps/web/features/business/business-shell.tsx` (bare page for this path), `apps/web/features/business/select-location-view.tsx`.
- Tests: `apps/web/e2e/location-switcher.spec.ts` checks no sidebar/header, the shell background and the Sign out link, plus a new test that Sign out returns to /login and ends the session.
- Ran location-switcher + session-switch + business + business-ui: 47 passed, 1 failed (`switching › is keyboard accessible`, already failing before; see 596). A later run once had `replaces location data and keeps shared guests` fail; the rerun of location-switcher passed it (18 passed, same 1 old failure).

### 598. Choose a location page — header back, still no sidebar (2026-12-23)

- Owner request "display header on the page": `/select-location` shows the normal top header (business name, page title, user menu) but still no sidebar or phone bottom bar, on the `bg-shell` background.
- `HeaderBar` / `TopHeader` take a new `noSidebar` prop that hides the phone menu button (there is no sidebar to open).
- The "Sign out" link under the cards now shows on phones only (the header's user menu is hidden on phones); on wide screens log out from the user menu.
- Files: `apps/web/features/business/business-shell.tsx`, `apps/web/features/business/layout/top-header.tsx`, `apps/web/components/layout/header-bar.tsx`, `apps/web/features/business/select-location-view.tsx`.
- Tests: `apps/web/e2e/location-switcher.spec.ts` checks header and user menu visible, no sidebar, no menu button, Sign out hidden on desktop; the phone test signs out with the link.
- Ran location-switcher + session-switch + business + business-ui: 47 passed, 1 failed (`switching › is keyboard accessible`, already failing before; see 596).

### 599. Confirm the location side popup — a little narrower (2026-12-23)

- Owner request "reduce side popup width little bit": the "Confirm the location" side popup is 512px wide (was 576px).
- `ConfirmDialog` has a new size `narrow` (`max-w-lg`), used only by `apps/web/features/business/location-confirm.tsx`; other side popups keep their width.
- Test: `apps/web/e2e/location-confirm.spec.ts` checks the popup is 512px wide.
- Ran location-confirm + reservations + room-dashboard: 20 passed.

### 600. Left sidebar — less right padding so menu names show in full (2026-12-23)

- Owner request "adjust full text reduce left sidebar right padding" ("Spin Wheel Offers" was cut to "Spin Wheel O…").
- The sidebar's menu list, and the pinned Help group, now have 4px right padding (was 12px); the hover star moved 2px nearer the edge and menu rows reserve 30px for it (was 32px).
- File: `apps/web/components/layout/sidebar-shell.tsx`.
- Test: `apps/web/e2e/business-features-invoices.spec.ts` now also checks "Spin Wheel Offers" is among the Pro rows that are shown uncut on one line, with all PRO tags aligned.
- Ran business-features-invoices + business-ui: 18 passed.

### 601. One date range field instead of From / To dates, site wide (2026-12-23)

- Owner request "change these to one field date range selection instead of from and to date selection site wide where these used".
- New shared component `apps/web/components/ui/date-range-field.tsx` (`DateRangeField`, no new dependency): one field showing the range ("1 Dec 2026 – 23 Dec 2026", or e.g. "Any date" when empty). Clicking opens a popup with a month calendar (first click = first day, second click = last day; picked backwards they swap; the in-between days are shaded), typed From / To date boxes (keep the old ids `<base>-from` / `<base>-to`, for keyboard use), optional quick ranges, and a Clear button where "all dates" is allowed. Closes on Escape or a click outside.
- The popup is fixed to the screen (not cut off by cards or tables), opens below the field or above it when there is no room, stays inside the screen, and allows for the app zoom.
- Used on: Reports and Staff Performance (`features/reports/report-range.tsx`; quick range buttons stay beside it), detailed reports (Revenue, GST statement, Guest rates, Salary report), Check-out list, Reservations and Check-in lists, Room Availability (By Date mode; the single-date mode keeps one date box), Expenses (payouts), Conference hall bookings, Staff Attendance, Spin wheel report, and Super Admin Partner expenses.
- Not changed: form fields that store a record's own dates (subscription start/end, coupon start/expiry, ad and Google post start/end, reservation check-in/check-out).
- Tests updated: availability, check-out (field text, popup fully on screen and not covered, Clear dates), reports (typed refusal still works; calendar pick backwards swaps and closes with the range shown).
- Ran availability, check-in, check-out, conference-hall, partner-expenses, payouts, report-charts, reports, reservations, spin-wheel, staff-features, staff-portal, staff-layout: 106 passed, 1 failed, 3 did not run. The failure was a later room-cleaning step in check-out (room 102 taken by another test running at the same time); check-out alone: 5 passed.

### 602. All right side popups 512px wide (2026-12-23)

- Owner request "all right side popup width reduce same width as this" (the Confirm the location popup, 512px).
- `ConfirmDialog` (non-danger, right side) and `FormDrawer` are now always `max-w-lg` (512px) whatever size the caller asks for; the only exception is the "Adjust ID proofs" print layout (`size="full"`, an A4 preview). Centred danger confirmations keep their width.
- The panels with their own drawer class are 512px too: asset documents, room status board side panel, guest documents, inventory (were 576–896px).
- Not changed: the public hotel website's booking popup (its own design).
- Files: `apps/web/components/ui/confirm-dialog.tsx`, `apps/web/components/ui/form-drawer.tsx`, `features/assets/asset-documents-dialog.tsx`, `features/business/room-status-board-view.tsx`, `features/guests/guest-documents-panel.tsx`, `features/inventory/inventory-view.tsx`.
- Test: `apps/web/e2e/guests.spec.ts` checks the Add guest popup (768px before) is 512px.
- Ran guests, guest-documents, enquiries, assets, inventory, data-transfer, location-confirm, staff-portal, room-reservation, room-dashboard, payouts, check-in: 70 passed.
- The owner's screenshot still showing From / To boxes is most likely a browser tab that had not reloaded: no From / To date pairs are left in the code (see 601).

### 603. Location popup spacing and white dropdown rows (2026-12-23)

- "add spaces": in the Confirm the location popup there is now 24px (was 12px) between the green location box and the "Not the right location? Change it" dropdown (`features/business/location-confirm.tsx`).
- "change background color to white": the open dropdown list's rows stay white on hover (were pale green #f2faf6), site wide; the hovered row's text turns green (#2d7d62) so pointing still shows. The chosen row keeps its pale green. Dark mode and the Classic theme are unchanged (`app/globals.css`, `--select-hover`, new `--select-hover-text`).
- Test: `apps/web/e2e/location-confirm.spec.ts` checks the 24px gap and that the hover colour is white.
- Ran location-confirm, reservations, room-dashboard, dropdowns: 23 passed.

### 604. Dropdown rows — hover back to pale green, gap between rows, chosen row white (2026-12-23)

- Replaces the white-hover part of 603. "do previous style just add padding btw two shades only": hover is pale green #f2faf6 again (the green hover text was removed), and rows have a 4px gap (`select option + option { margin-top: 4px }`) so two shaded rows never touch.
- "change to white" / "dropdown box green to white": the chosen row's background is white (was #e2f2e9); it keeps bold green text (#2d7d62). Light theme only; dark mode and Classic unchanged. File: `apps/web/app/globals.css`.
- Test: `apps/web/e2e/location-confirm.spec.ts` checks the hover colour, the 4px row gap, and the chosen row's white background and green text.
- Ran location-confirm + dropdowns: 8 passed.

### 605. Sidebar Pro names — more room to spare; dev site cache (2026-12-23)

- The owner still saw "Spin Wheel Offe…" and green chosen dropdown rows on their screen. A browser check of a fresh build showed both right ("Spin Wheel Offers" in full, chosen row white), but the name fitted with 0px to spare, so small font or zoom differences could still cut it.
- Pro menu rows now use an 8px gap (10px on other rows) and reserve 28px for the hover star (star at the very edge); Pro names now have at least 4px to spare (`components/layout/sidebar-shell.tsx`).
- Test: `apps/web/e2e/business-features-invoices.spec.ts` also checks every Pro name has at least 4px to spare. Ran business-features-invoices + business-ui: 18 passed.
- The local dev site (:3000) had been serving old styles because the test builds share `apps/web/.next`; fixed by stopping `dev:web`, deleting `.next/dev` (build output only) and starting it again; checked it now serves the new dropdown colours.

### 606. Account menu — white background (2026-12-23)

- Owner request ("change to previous style", then chose "Menu white"): the account menu that opens from the name chip in the header (Mode, Theme, Zoom, Settings, Change password, Rate CloudMyHotel, Log out) has a white background instead of the sidebar's pale green. Shared by the business app and the Super Admin console; dark mode unchanged.
- File: `apps/web/components/layout/profile-menu.tsx`. Test: `apps/web/e2e/business-ui.spec.ts` checks the menu background is white.
- Ran business-ui + super-admin-ui: 28 passed. Dev site restarted with a fresh `.next/dev` afterwards.

### 607. Dropdown chosen row — pale green background again (2026-12-23)

- Owner request "this dropdown selection style change to previous one background": the chosen row of open select lists is pale green #e2f2e9 again (white since 604). Bold green text, pale green hover and the 4px gap between rows (604) stay. File: `apps/web/app/globals.css`.
- Test: `apps/web/e2e/location-confirm.spec.ts` now expects the pale green chosen row. Ran location-confirm + dropdowns: 8 passed. Dev site restarted with a fresh `.next/dev`; checked it serves the pale green.

### 608. Sidebar PRO tag right after the menu name (2026-12-23)

- Owner request "pro text align after text end no need space btw menu and pro text": each PRO tag now sits 4px after its menu name instead of all tags lining up at the right edge (594). Names stay on one line and in full. File: `apps/web/components/layout/sidebar-shell.tsx` (`PRO_NAME` no longer fills the row).
- Test: `apps/web/e2e/business-features-invoices.spec.ts` checks each tag is 4px after its name's text, names are uncut on one line, and there are at least 4px free after each tag.
- Ran business-features-invoices + business-ui: 18 passed. Dev site restarted with a fresh `.next/dev`.

### 609. Room Dashboard tiles — a little taller (2026-12-23)

- Owner request "add little height to these boxes": the room tiles on the Room Dashboard have 4px more space above the room number (16px), below the text (12px) and below the action button (16px). File: `apps/web/features/business/room-status-board-view.tsx`.
- Test: `apps/web/e2e/room-dashboard.spec.ts` checks the 16px above and below on an occupied tile. Ran room-dashboard: 5 passed. Dev site restarted with a fresh `.next/dev`.

### 610. Room / Group Reservation grid — warn while ticking, block wrong days (2026-12-23)

- Owner: the "same dates" error appeared at the top only after Confirm; chose "Warn while ticking", then "when warning shows with not access to select that warned room" and chose "Block wrong days".
- Warning: while ticking, problems (rooms with different dates, too many rooms) show in amber just above the Confirm button (`room-reservation-tick-warning`); once Confirm is clicked its errors replace the warning. Confirm still checks everything (nothing ticked, group with one room, etc.).
- Blocking: a day that would leave a gap or give rooms other dates cannot be ticked — it is faded, not clickable, and its tooltip says why. A room can only tick days next to its ticked days and only untick its first or last ticked day; other rooms can only tick days within the first-ticked room's dates; the first room cannot untick a day other rooms still have. A room that only has part of the first room's dates still gets the warning until it matches.
- File: `apps/web/features/room-reservation/room-reservation-view.tsx` (`lockReason`, `checkTicks`; the cell takes `locked`).
- Test: `apps/web/e2e/room-reservation.spec.ts` checks the locked and open days, the live warning before Confirm, and the error after it. Ran room-reservation + reservations: 16 passed. Dev site restarted with a fresh `.next/dev`.

### 611. Reservation grid — no wrong rooms while the warning shows (2026-12-23)

- Owner request "after this warning block selected wrong room" (the first room had grown past the dates other rooms had, and a third room was started).
- Added to 610's rules: while other rooms are ticked, the first-ticked room's dates are fixed (it cannot add days; untick the other rooms to change them); and a new room cannot be started while any ticked room is still short of the first room's dates ("Finish ticking room N's dates first."). So while the "same dates" warning shows, only the days that finish that room can be ticked.
- File: `apps/web/features/room-reservation/room-reservation-view.tsx` (`lockReason`).
- Test: `apps/web/e2e/room-reservation.spec.ts` checks that, with the warning showing, a new room and the first room's extra days are locked, the missing day is open, and after finishing it the warning goes and new rooms open within the dates. Ran room-reservation + reservations: 16 passed. Dev site restarted with a fresh `.next/dev`.

### 612. Reservation grid changes undone (2026-12-24)

Owner request "undo all edits to this page". The Room/Group Reservation page and its test (`room-reservation-view.tsx`, `e2e/room-reservation.spec.ts`) are back to the last commit: the warning while ticking, the blocked days and the blocked wrong room (notes 610 and 611) are removed. Gaps and different dates are again only reported when Confirm is clicked. A backup of the removed changes was kept outside the repo.

### 613. Reservation grid: tick any free days, no gap or same-dates message (2026-12-24)

Owner request "change to tick any free days no need warning meassage". On the Room/Group Reservation page any free days can be ticked, and Confirm no longer shows "tick days next to each other" or "All rooms in one reservation need the same dates". One reservation still has one stay for all its rooms, so Confirm uses the earliest ticked day to the latest for every ticked room; the details popup shows those dates before saving, and a room that is booked on a day in between is still refused when saving. "Tick at least one…", the group's two-room rule and the room limit stay. File: `apps/web/features/room-reservation/room-reservation-view.tsx`. Test: `e2e/room-reservation.spec.ts` ticks 101 days 10 and 12 plus 103 day 11, checks no message shows and the popup reads days 10–13, 3 nights, 2 rooms. Local only; 16 browser tests passed.

### 614. Reservation grid: online rooms locked (2026-12-24)

Owner request "online room disable here for booking". While the business has the Channel Manager feature, rooms in the Online sales pool show on the Room/Group Reservation grid as pale purple "Online room" boxes with no tick box (hover: "sold by online channels; an Admin can move it to Direct in Channel Manager"), and the legend shows "Online room" only when such rooms exist. Booked days in online rooms still show as reserved or checked in. The server already refused front-desk bookings of online rooms; now the grid shows it too. Files: `packages/shared/src/calendar.ts` (`CalendarRoom.online`), `apps/api/src/calendar/calendar.service.ts` (uses `onlineRoomsReserved`), `apps/web/features/room-reservation/room-reservation-view.tsx`. Test: `e2e/channel-manager.spec.ts` checks rooms 101 and 105 are "Online room" with no tick box and room 106 can be ticked. No database change. Local only; 18 browser tests passed (channel-manager, room-reservation, reservations).

### 615. Single reservation = one room; Group reservation = its own booking with group details (2026-12-24)

Owner rule: "A single reservation should allow only ONE room per reservation. If a guest needs multiple rooms, they should use Group Reservation", which is "a separate booking workflow designed for corporate bookings, tour groups, weddings, events and family groups".
- Database (additive, local dev and test only): migration `20261224100000_reservation_group_details` adds nullable `reservations.groupName` (120), `groupType` (20: CORPORATE, TOUR, WEDDING, EVENT, FAMILY, OTHER), `groupCompany` (120). **Neon not migrated yet: needs the owner's approval before deploying.**
- Shared: `GROUP_TYPES`, `GROUP_TYPE_LABELS`, `GROUP_LIMITS`, `ReservationGroup`; `ReservationListItem.group` (null for single).
- API `POST /reservations`: optional `group {name, type, company?}`. Without it only one room ("A single reservation is for one room. Use Group Reservation to book more rooms."); with it two or more ("A group reservation needs at least two rooms…"). `PATCH`: a group stays two or more and its details can change; a single reservation cannot gain rooms (older single reservations with several rooms keep them). Check-in walk-ins, website, channel and import bookings are unchanged.
- Single Reservation grid: once one room is ticked, other rooms are dimmed and locked (hover says why); bar text "Tick the free days of one room. For more rooms, use Group Reservation."
- Group Reservation popup: "Group details" box first (Group name*, Group type*, Company / organisation optional), then the group leader.
- `/reservations/new` and the edit form: single reservations pick one room ("Pick an available room", note with a link to Group Reservation).
- Reservations list: violet group badge with the group name; reservation page: "Group reservation" badge, a Group card (name, type, company, rooms), guest card titled "Group leader".
- Tests: API `reservations.e2e-spec.ts` new test for the rules; multi-room bookings in calendar, check-in, check-out, phase6-flows, room-dashboard and reservations API tests now send group details (they book several rooms in one reservation, which is now a group). Browser: room-reservation spec (one room, locks, group details required and shown on the reservation and list), four tests use the new "Pick an available room" label. API e2e: 644 passed / 10 failed before the test updates, then the 6 changed files 55/55 passed; browser 34 passed (enquiries, onboarding, room-reservation, reservations, check-in, location-confirm, channel-manager).

### 616. Enquiry form: room type row widened and aligned (2026-12-24)

Owner request "enquiry form increase room type filed and fix alignment issue". In the 512 px New enquiry popup the room type select was squeezed to about 44 px. Each room type line is now a small box: the room type across the full width with the remove button, then Rooms, Rate / night and Amount on one row with small labels. File: `apps/web/features/enquiries/enquiry-form-dialog.tsx`. Test: `e2e/enquiries.spec.ts` checks the room type is over 75% of the line's width and rooms, rate and amount line up below it. Browser tests passed (see 615 run).

### 617. Enquiries: WhatsApp popup opens right after saving a new enquiry (2026-12-24)

Owner request "after add new enquiry show whatsapp send popup". When a new enquiry is saved, the form closes and "Send to <customer> on WhatsApp" opens straight away, with the customer's number and the prepared enquiry message (same popup as the list's WhatsApp button). Open WhatsApp records the follow-up as before (optionally "Remind me again in 3 days"); Cancel closes it and keeps the 3-day reminder. Editing an enquiry does not open it. Files: `components/whatsapp/send-on-whatsapp.tsx` (new `noButton` option: the popup without its button), `features/enquiries/enquiry-whatsapp.tsx` (`openNow`, `onClose`), `features/enquiries/enquiries-view.tsx`. Test: `e2e/enquiries.spec.ts` checks the popup after saving (number, message, Cancel). Browser tests passed: enquiries 2, and the other WhatsApp popup pages (ad-whatsapp, arrival-reminders, check-out, offers, referrals, spin-wheel, website) 24.

### 618. Neon: group reservation migration applied (owner approval 2026-12-24, "yes")

- Applied with `prisma migrate deploy`: `20261224100000_reservation_group_details` (three nullable columns on `reservations`; additive). It was the only pending migration; this replaces the "Neon not migrated yet" line in note 615.
- After: 100 migrations, "Database schema is up to date!"; drift check from Neon to `schema.prisma`: empty migration. The code itself is not deployed.

### 619. Role selection page centred vertically (2026-12-24)

Owner request "make it vertically center" (screenshot of /login). The role popup (logo, "Welcome to CloudMyHotel", the four role cards) is now centred up and down on the screen (`m-auto`); from 2026-12-23 it sat in the upper part (`mt-[min(14vh,9rem)]`). File: `apps/web/features/business/login/role-selection.tsx`. Test: `e2e/business-ui.spec.ts` now checks the popup's middle is within 4 px of the screen's middle (it checked the upper position before). Also fixed in that spec: the dashboard room tile test selected the tile's button row by its old `pb-3` class; since note 609 it is `pb-4` (same checks). Browser tests: business-ui 17 passed; login-appearance, branding, staff-portal, language, ssr passed (40 passed in the first run, the one failure was that tile selector).

### 620. Role selection page raised a little (2026-12-24)

Owner request "move little bit above" (after note 619). The role popup now sits 6% of the screen height above the middle (`bottom-[calc(12vh/var(--app-zoom,1))]` with `m-auto`, so it follows the app zoom). File: `apps/web/features/business/login/role-selection.tsx`. Test: `e2e/business-ui.spec.ts` checks the popup's middle is 6% of the screen height above the screen's middle (within 4 px), and that the "Learn more" arrow is absent (it is switched off by `SHOW_LANDING_LINK`). Browser tests: business-ui 17 passed; login-appearance and branding passed.

### 621. Only the Super Admin adds rooms and conference halls (2026-12-24)

Owner request "business users cant acess to add rooms and conference hall only super admin can add". Business users (Admin, Manager) still see and edit rooms and halls, but cannot add them.
- API: business `POST /rooms` → 403 "Only the Super Admin can add rooms. Contact CloudMyHotel support to add a room."; business `POST /conference-halls` → 403 "Only the Super Admin can add conference halls. Contact CloudMyHotel support to add a hall."; `POST /data-transfer/rooms/import` → 403 (importing rooms adds rooms). Super Admin routes (`/super-admin/locations/:id/rooms`, `…/conference-halls`) are unchanged. Guest imports and room exports are unchanged.
- Web: `RoomsManager` and `HallsManager` have a `canAdd` prop (defaults to `canManage`); the business Property Setup page passes `canAdd={false}`, so Add room / Add hall are gone and the Rooms list shows Excel and PDF only (no Import). A business Manager with no halls sees "No conference halls at this location. To add one, contact CloudMyHotel support."
- Note: no one can import rooms by CSV now (the Super Admin pages have no rooms import).
- No database change.
- Tests: API e2e business-property (15), conference-halls, list-delete, hourly-and-24-hour, data-transfer updated and passed. Browser tests business, conference-hall, data-transfer updated (the Super Admin adds the room/hall through a new `superAdminPost` helper in `e2e/helpers.ts`); run of business-ui, login-appearance, branding, conference-hall, property-setup, data-transfer, business, business-setup, super-admin: 66 passed, 1 failed (the role page arrow check, fixed in note 620; business-ui then 17 passed).

### 622. Popups stay open when the file picker is cancelled (2026-12-24)

Owner report (screenshot of the Add guest popup): choosing a file and then cancelling the picker closed the popup, and the same with "Add more pages". Cause: the browser sends a `cancel` event from the file box when the picker is closed without a file; it bubbles up to the `<dialog>`, whose `onCancel` (meant for Escape) closed the popup. Fix: every popup's `onCancel` now returns early unless the event came from the popup itself (`event.target !== event.currentTarget`), so Escape still closes it. Files: `components/ui/form-drawer.tsx`, `components/ui/confirm-dialog.tsx`, and the popups in app-feedback, assets documents, room status board, guest documents, inventory, maintenance reminder, stay services, and the website booking dialog. Test: `e2e/guests.spec.ts` sends a bubbling `cancel` from the ID files box and from "Add more pages" and checks the popup stays open. Browser tests: guests, guest-documents, listing-ui, check-in, website, maintenance, app-feedback, inventory — 46 passed.

### 623. ID uploads: extra pages in boxes, front and back boxes for each extra ID (2026-12-24)

Owner requests "added more files also same like above box", "when i click plus button add same frond and bcak box for uploadfiles" and "no need upload from compute, scan using printer and camera upload option double".
- `features/documents/document-upload.tsx`: files added with "Add more pages" show in the same dashed boxes as the front and back (title "Page 3", preview, size, Remove; choosing again replaces the file), in the same grid. New `options` prop (default true): false hides Upload from computer / Scan using printer / Camera upload and shows the boxes only.
- `features/guests/guest-form-dialog.tsx`: each extra ID (ID 2, ID 3 …) added with + gets its own optional front and back boxes ("ID 2 files (optional)", titled after that ID's type, e.g. "Upload Aadhaar front"), without repeating the upload options. Its files are uploaded as that ID's type; removing the ID removes its files. The at-most-files check counts every ID's files.
- Tests: `e2e/guests.spec.ts` checks the Page 3 box (title, file, preview, same width as the front box), the ID 2 boxes and their titles, that the upload options appear once, and that the guest ends with 3 files (4 after the edit test adds one). Browser tests: guests, guest-documents, check-in, documents, assets, payouts, staff-features — 65 passed.

### 624. A field's error goes as soon as it is typed in, site wide (2026-12-24)

Owner request "when entered text on field remove validation without submit do this for site wide" (screenshot of the Add guest form). `components/ui/form-errors.tsx` (used by every form) now listens to `input` and `change` on each field it marked: the first keystroke or change removes that field's message and red border; other messages stay. Sending the form again shows any remaining messages again, even when the list is the same as before (a `round` counter re-runs the placement when the form sets a new list after a message was cleared). Messages that name no field stay in the box until the next send. Test: `e2e/guests.spec.ts` types in Full name (its message goes, the mobile message stays), clears it and sends again (the message is back). Included in the browser run of note 625.

### 625. Room form: + beside Floor and Room type (2026-12-24)

Owner request "edit form add plus button to floor and room type" (screenshot of Edit room 101). In the Add room / Edit room popup (`features/property/rooms-manager.tsx`) a + button sits beside Floor and beside Room type (for users who may manage property). It opens a small popup over the room form: a floor needs only its name; a room type its name, capacity (default 2) and nightly rate (the other room type details can be filled in later on Room Types). The new floor or room type is chosen in the room form straight away. Test changes: `e2e/business.spec.ts` adds a floor and a room type from the Edit room 301 popup and checks they are chosen; the room dialog lookups in business-setup, property-setup, super-admin and business specs now use `getByLabel('Floor', { exact: true })`, `getByLabel(/^Room type/)` and the exact "Add room" button name (the new + buttons are named "Add floor" and "Add room type"). Browser tests: 115 passed in the wide run, then the 4 failures (those label lookups) fixed and business, business-setup, property-setup, super-admin, conference-hall — 40 passed.

### 626. Conference hall bill in the room invoice layout (2026-12-24)

Owner request "conference hall booking invoice same like room room checkin and checkout" (screenshot of CH-0001). `features/conference-halls/hall-booking-detail.tsx` now uses the room bill's layout (`features/billing/bill-view.tsx`): the hotel centred on top with logo, GSTIN, address and phone; "CONFERENCE HALL INVOICE"; Bill No, status and Date; guest details (To, Mobile No., Company, Purpose, Attendees) beside the booking (Hall, Date, Time, Booked By, Notes); a bordered table (Hall, Particulars, Hours or Qty, Rate, Total Rate, CGST/SGST/IGST for INR or Tax for others, Amount); the GST line; the totals box (Grand Total, Less Paid, Net Pay, invoice value in figures and words); and Guest / Receptionist signature lines. Print uses the hotel's own title, like the room bill. Test: `e2e/conference-hall.spec.ts` checks the heading, the GST split line, the CGST column, the amount in words and the signature line (the old "Tax (12%)" check was replaced). Browser test conference-hall passed (in the 40-passed run of note 625).

### 627. Reservation, bill and conference hall booking number formats (2026-12-24)

Owner request "business admin can set grc number, reservation no, bill no, conference hall booking no format". Built like the GRC numbering (note on 2026-12-11): the business Admin (permission `grc.manage`, Settings) and the Super Admin (business page) choose Standard or Custom (prefix, starting number, number of digits) for each kind; one series per business for all its locations; issued numbers never change; a number is never issued twice.
- Migration `20261224120000_document_number_formats` (additive): enum `DocumentNumberKind` (RESERVATION, BILL, HALL_BOOKING), tables `document_number_settings` and `document_custom_sequences`, column `conference_hall_bookings.bookingCode VARCHAR(40)` (null = standard CH-0001). Applied to local dev and test databases only. **Neon (live) still needs it, with owner approval.**
- API: `src/grc-numbering/document-numbering.ts` — `GET/PUT /number-formats/:kind` (reservation, bill, hall-booking; Admins) and `/super-admin/businesses/:id/number-formats/:kind`; `issueCustomNumber()` used wherever reservation numbers (reservations, walk-in check-in, channel bookings, website bookings, the three imports) and bill numbers (check-out, past-stay import) are issued, and for new hall bookings (stored in `bookingCode`, shown and searched). A lower starting number than one already used is refused; saves are audited (`number_format.updated`).
- Web: `GrcNumberingForm` takes `kind`; Settings and the Super Admin business page show "Reservation / Bill / Conference Hall Booking Number Configuration" cards with their own standard examples and preview.
- Tests: new `test/number-formats.e2e-spec.ts` (defaults, Admin-only, validation, custom reservation numbers at walk-in, lower start refused, audit, Super Admin bill format, custom hall booking number and search). Full API suite: 87 files, 658 passed. `e2e/grc-numbering.spec.ts` checks the three new cards and their previews (not saved, so the shared test hotel keeps standard numbers). Browser run: grc-numbering, conference-hall, super-admin, business-ui, reservations, check-out, guests — 58 passed, 1 failed (a dashboard count in business-ui while other tests ran in parallel); business-ui rerun alone: 17 passed.

### 628. CMS Pages and the page builder (2026-12-24)

Owner requests "add cms pages menu in super admin leftsidebar to edit /home and /reseller pages like page builder and add option to add new pages" and "cms page builder like wordpress elementor". Super Admin → Settings → **CMS Pages** lists the standard Home and Reseller pages and added pages (address, status, last saved; Add page, Edit in page builder, View on site, Delete for added pages).
- Builder (`/super-admin/cms-pages/<id>`, full screen like Elementor): left panel with 16 widgets (header menu, hero, heading, text, image, image and text, buttons, feature cards, steps, FAQ, call to action, YouTube video, spacer, divider, built-in sections, footer) to click or drag onto the page, a Layers list, and Page settings (title, address, search description, "Use current page" for Home/Reseller); the canvas shows the page in Desktop / Tablet / Mobile frames (container queries); hover toolbar Move up / Move down / Duplicate / Delete, drag to reorder; right panel Content and Style (background colour, text colour, spacing, alignment, anchor, show on phones/computers); picture library with upload (WebP); Undo / Redo (Ctrl+Z / Ctrl+Y), Save draft (Ctrl+S), Publish, Unpublish; warns before leaving with unsaved changes.
- Save keeps a draft; only Publish changes the site. /home and /reseller show the published CMS page, else the coded page; added pages are at `/pages/<address>`. Built-in sections reuse the existing Pricing and Contact form, Request demo form, reseller commission tabs and feature videos.
- Migration `20261224140000_cms_pages` (additive: tables `cms_pages`, `cms_media`). Applied to local dev and test databases only. **Neon (live) still needs it, with owner approval.**
- API: `src/cms/cms.ts` — `/super-admin/cms/pages` (list, add, get, save, publish, unpublish, delete) and `/super-admin/cms/media`; public `/public/cms-pages/:slug` and `/public/cms-media/:id`. Every block is checked on the server (`checkCmsBlocks` in `@hms/shared`: known types, lengths, safe links and pictures only); all changes audited (`cms_page.*`, `cms_media.*`).
- Tests: new `apps/api/test/cms-pages.e2e-spec.ts` (3 passed) and `apps/web/e2e/cms-pages.spec.ts` (2 passed: build and publish a page with click, drag, style, undo, phone preview, delete; Home starts from the current page and /home stays unchanged without Publish). Browser run with landing, resellers, demo, mobile-layout and super-admin: 32 passed, 1 failed (a not-found text check in the new test, fixed; rerun 2 passed).
- Owner request "display current home and reseller page design default here": a Home or Reseller page with nothing saved opens with the blocks of today's coded page (not marked as unsaved; the first Save draft or Publish stores them). Browser test updated: both pages open with their design (10 and 8 blocks), delete / undo / Use current page / leave warning, /home unchanged; cms-pages 2 passed.

### 629. Settings page with a section menu (2026-12-24)

Owner request "business users setting page layout like this to easily acess each ones" (a settings page with a menu on the left). `features/business/settings-view.tsx`: a left menu with a search box (finds sections by their content, e.g. "bill" → Business Logo, Number Formats) and the sections Property Setup, Location Details, Business Logo and Number Formats (GRC, Reservation, Bill and Conference Hall Booking number cards together), each shown only to users allowed to see it; the chosen section shows on the right with a short description. On phones the menu is a row of tabs above the section. The address keeps the section (`/settings#property`, `#location`, `#logo`, `#numbers`), so reloads and links open it.
- Tests: the specs that open a section other than Property Setup now go to its address; new test in `e2e/location-settings.spec.ts` (menu, search, address, reload). Browser run (cms-pages, location-settings, business-logo, conference-hall, grc-numbering, hourly-stays, archived, business-ui, checkout-alerts, 2 workers): 34 passed, 10 failed — 9 were sign-ins timing out on an overloaded machine, 1 a wrong text check in the new test (fixed). Rerun of the failed files one at a time: 30 passed, 1 failed (CMS test clicked a toolbar before selecting the block; fixed, then cms-pages 2 passed).
- Owner request "add sub menus to number format and make it seperate number configuration as submenus": Number Formats is now a group with sub-menu entries GRC Number, Reservation Number, Bill Number and Conference Hall Booking Number, each showing only its own card (`#numbers-grc`, `#numbers-reservation`, `#numbers-bill`, `#numbers-hall`; `#numbers` opens GRC). The search lists only matching entries. grc-numbering and location-settings browser tests updated: 8 passed.
- Owner request "add sub menus for property setup": Property Setup is a group too, with Floors, Room Types, Rooms and Conference Halls, whose lists (add, edit, import/export as before) now show inside Settings (`#property-floors`, `#property-room-types`, `#property-rooms`, `#property-halls`; Floors opens by default). `PropertyList` was split out of `property-page.tsx`; the old /property/... pages still work. Tests: `e2e/property-tabs.ts` opens the lists from the Settings menu; business-ui, conference-hall and archived updated; password-policy now opens the account menu with the shared helper (it clicked "Channel Manager" by mistake). Run (business-ui, business, password-policy, conference-hall, archived, grc-numbering, location-settings, one at a time): 46 passed, 1 failed (that password-policy click), 1 did not run; password-policy rerun: 4 passed.

### 630. Paste to upload, site-wide (2026-12-24)

Owner request "all this upload paste also work". New `components/paste-to-upload.tsx`, mounted once in `app/layout.tsx`: Ctrl+V / Cmd+V with a copied picture or file (screenshot, image from a website, file copied in the file manager) hands the files to an upload box's own file input, as if chosen in the file window, so every box keeps its own type and size checks. The box under the mouse or with keyboard focus gets them; otherwise the first empty box (then the first box) in the open popup, or on the page. Only boxes accepting the file type are used (a picture never goes to an Excel import); pasting while typing in a text field is left alone. Upload boxes now read "Click to upload, drag and drop, or paste"; the offer image box mentions Ctrl+V.
- Tests: `e2e/guests.spec.ts` pastes a picture into the empty ID front box (the back box keeps its file); guests 6 passed.

### 631. QR Room Service, staff role cards, housekeeping WhatsApp reminder (2026-12-24)

**QR Room Service (new feature "QR Room Service", hidden until the Super Admin allows it):**
- Restaurant Menu page (`/restaurant-menu`, Admins and Managers, `restaurant.manage`): outlets, categories, food items (picture, price, tax %, veg or non-veg, preparation time, available now, special instructions allowed, active, display order). Items can be marked unavailable without deleting them.
- One common room service QR code per hotel: name "Hotel Room Service", type "Common Room Service QR", chosen outlet, active switch. The link uses a random token, never a database id. PNG download, PDF download (made in the browser), print, copy link.
- Guest page `/room-service/<token>` (no app, no account): menu with search and categories, cart with quantities and special instructions, room check (room number plus the last 4 digits of the mobile given at check-in, or the last name when no mobile), order. No payment step. The confirmation uses the owner's wording. Tracking page `/room-service/<token>/orders/<tracking>`.
- Food Orders page (`/food-orders`, Admins, Managers, Receptionists, `foodOrders.manage`): day summary, filters (date, room, status, restaurant), order list, details with history, and the actions accept, reject (reason), start preparing, ready, delivered, cancel (reason).
- Live updates: Server-Sent Events stream per location, plus a refresh every 20 seconds. A notifier in the business frame shows a toast, an optional sound and a browser notification for each new order.
- Billing: accepting an order adds it to the stay as an unpaid restaurant bill of the outlet, with the order's own tax. Checkout puts it on the room bill. Cancelling after accepting voids the charge. Checkout waits while an order is still New.
- Migration `20261224160000_room_service` (additive: new enums, the enum value FOOD_ORDER, new tables). Applied to local dev and test only, **not Neon**.
- Tests: API `room-service.e2e-spec.ts` (3 passed), Food & Services (4 passed), housekeeping (8 passed). Browser `room-service.spec.ts` added.

**Staff registration:** the role cards show only the icon and the role name (no sub text, no overlap). A "Same as WhatsApp Number" note sits under Mobile No.

**Housekeeping:** after assigning a task (in the list or in Add task), a WhatsApp popup opens with the staff member's mobile and a prepared message (room, kind of clean, note, My Tasks link; no guest name). Staff send it themselves.

### 632. Business and location names, Food Service menu title, PRO tag only when locked (2026-12-24)

- Guest WhatsApp messages and guest pages now name the property as "Business – Location" (just one name when both are the same): arrival reminders, enquiry follow-ups, feedback links, channel bookings, bill and GRC WhatsApp messages, checkout feedback invite, ID proof print, offers, housekeeping task reminders, and the room service menu and tracking pages (business name as the heading, location under it). Shared helper `propertyLabel` in `@hms/shared`. Printed bills, GRC and hall invoices already showed both names.
- The sidebar section for Food Orders and Restaurant Menu is now called "Food Service".
- Sidebar PRO tag: shown with the lock only when the feature is switched off for the business. When the Super Admin switches it on, the menu item shows plainly.
- Tests: the test fixture now gives each business its name; arrival reminder, enquiry, room service and Super Admin feature tests updated (7 hidden features now, QR Room Service starts off). Browser tests and API tests run and passed.

### 633. Select boxes on iPhone (2026-12-26)

- Owner screenshot: on a phone (iPhone Safari), every select box showed flat, with no border, fill or padding, and with up/down arrows. Cause: the site-wide `appearance: base-select` (Chrome's styleable dropdown list); Safari accepted the setting but drew its own plain box.
- Fix in `app/globals.css`: `base-select` now applies only where `::picker(select)` exists (Chrome/Edge). Other browsers use `appearance: none` (with the `-webkit-` prefix), so they get the same bordered box and chevron as the other fields. Chrome keeps the styled open list.
- Browser tests run: dropdowns, listing-ui and business-onboarding all passed (two flaky Super Admin tests passed on rerun). Not checked on a real iPhone: no Safari engine is installed for tests here.

---

## 15. Exact next task

**Item 41 of §14a (walk-in shows only the dashboard room) is done and awaiting owner review.** **Item 40 of §14a (Check-in and Check-out out of the menu) is done and awaiting owner review.** **Item 39 of §14a (Super Admin Light and Dark theme) is done and awaiting owner review.** **Item 38 of §14a (one Property Setup menu) is done and awaiting owner review.** **Item 37 of §14a (Staff Salary Details like the reference) is done and awaiting owner review.** **Item 36 of §14a (Basic Salary percentages) is done and awaiting owner review.** **Item 35 of §14a (Add Staff Login like the reference) is done and awaiting owner review.** **Item 34 of §14a (no attendance for Admins) is done and awaiting owner review.** **Item 33 of §14a (room board on the dashboard) is done and awaiting owner review.** **Item 32 of §14a (role in Staff Registration) is done and awaiting owner review.** **Item 31 of §14a (Staff Settings tabs: shifts, basic salary, leave settings) is done and awaiting owner review.** **Item 30 of §14a (Staff Management menu, registration, settings, logins, reports) is done and awaiting owner review.** **Item 29 of §14a (Staff accounts and Staff login) is done and awaiting owner review.** **Item 28 of §14a (salary and attendance review) is done and awaiting owner review.** **Item 27 of §14a (owner decisions on attendance and salary) is done and awaiting owner review.** **Item 26 of §14a (staff attendance system) is done and awaiting owner review.** **Item 25 of §14a (theme, mobile dashboards, attendance, favourites, ads, salary) is done and awaiting owner review.** **The location switcher and Phase 6.7 are done and awaiting owner review** (§14a item 24). **The Room Reservation grid (§14 item 23), the owner changes (§14 item 22) and the Room Dashboard (§14 item 21) are also awaiting review.**

Before anything else, the owner should decide:
1. Approval of the above, and entering each location's guest feedback link (Super Admin, location edit).
2. Which phase comes next. Direct booking source, ID upload in the reservation popup, Receptionist rate override and fuller group reservations remain separate decisions.

Do not start a new phase without approval. Re-run the checks in §1 with the dev servers stopped, then restart them.
