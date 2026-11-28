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

---

## 15. Exact next task

**Item 41 of §14a (walk-in shows only the dashboard room) is done and awaiting owner review.** **Item 40 of §14a (Check-in and Check-out out of the menu) is done and awaiting owner review.** **Item 39 of §14a (Super Admin Light and Dark theme) is done and awaiting owner review.** **Item 38 of §14a (one Property Setup menu) is done and awaiting owner review.** **Item 37 of §14a (Staff Salary Details like the reference) is done and awaiting owner review.** **Item 36 of §14a (Basic Salary percentages) is done and awaiting owner review.** **Item 35 of §14a (Add Staff Login like the reference) is done and awaiting owner review.** **Item 34 of §14a (no attendance for Admins) is done and awaiting owner review.** **Item 33 of §14a (room board on the dashboard) is done and awaiting owner review.** **Item 32 of §14a (role in Staff Registration) is done and awaiting owner review.** **Item 31 of §14a (Staff Settings tabs: shifts, basic salary, leave settings) is done and awaiting owner review.** **Item 30 of §14a (Staff Management menu, registration, settings, logins, reports) is done and awaiting owner review.** **Item 29 of §14a (Staff accounts and Staff login) is done and awaiting owner review.** **Item 28 of §14a (salary and attendance review) is done and awaiting owner review.** **Item 27 of §14a (owner decisions on attendance and salary) is done and awaiting owner review.** **Item 26 of §14a (staff attendance system) is done and awaiting owner review.** **Item 25 of §14a (theme, mobile dashboards, attendance, favourites, ads, salary) is done and awaiting owner review.** **The location switcher and Phase 6.7 are done and awaiting owner review** (§14a item 24). **The Room Reservation grid (§14 item 23), the owner changes (§14 item 22) and the Room Dashboard (§14 item 21) are also awaiting review.**

Before anything else, the owner should decide:
1. Approval of the above, and entering each location's guest feedback link (Super Admin, location edit).
2. Which phase comes next. Direct booking source, ID upload in the reservation popup, Receptionist rate override and fuller group reservations remain separate decisions.

Do not start a new phase without approval. Re-run the checks in §1 with the dev servers stopped, then restart them.
