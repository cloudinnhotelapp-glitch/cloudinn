# Google Business Profile integration

CloudMyHotel connects to each hotel's Google Business Profile through Google's official APIs only (no scraping, no unofficial
endpoints). Each business connects its own Google account with OAuth 2.0 (scope `https://www.googleapis.com/auth/business.manage`);
CloudMyHotel stores the refresh token encrypted and never sends tokens to the browser.

Until the four core settings below are set, the integration stays off: the pages say it is not set up, and nothing is sent to Google.

## What it does

| Page (business app, `/google-business/...`) | Google API used | Who |
|---|---|---|
| Overview | (CloudMyHotel data) | Admin, Manager |
| Business Profile: name, description, phone, website, address, opening date | Business Information v1 `locations.get` / `locations.patch` (`validateOnly` for "Check with Google") | view: Admin, Manager; edit: Admin |
| Google Maps: place, map link, embedded map | Business Information v1 (`metadata`, `latlng`); Maps Embed API | Admin, Manager |
| Reviews: list, filters, reply / update / delete, reply history | Business Profile v4 `reviews.list`, `reviews.updateReply`, `reviews.deleteReply` | view: Admin, Manager; reply: Admin |
| Photos & Videos: list, upload photos | v4 `media.list`, `media.startUpload`, upload endpoint, `media.create` | view: Admin, Manager; upload: Admin |
| Google Posts: What's New, Offer, Event | v4 `localPosts.list/create/patch/delete` | view: Admin, Manager; publish: Admin |
| Opening Hours: weekly periods, special days, temporary closure | Business Information v1 (`regularHours`, `specialHours`, `openInfo.status`) | view: Admin, Manager; edit: Admin |
| Hotel Information: check-in / check-out times; other lodging fields read-only | Lodging v1 `getLodging` / `updateLodging` | view: Admin, Manager; edit: Admin |
| Performance & Analytics | Business Profile Performance v1 `fetchMultiDailyMetricsTimeSeries` | Admin, Manager |
| Notifications | Notifications v1 `updateNotificationSetting` + Cloud Pub/Sub push | view: Admin, Manager; settings: Admin |
| Settings: connect, link locations, notifications, disconnect | Account Management v1 `accounts.list`; Business Information v1 `accounts.locations.list` | Admin |

The Super Admin console has **Google Business** (`/super-admin/google-business`): connection counts, synchronization results
of the last 24 hours, each business's status, and recent Google errors. It shows no tokens and no review content.

Behaviour worth knowing:

- Nothing is ever posted automatically. Replies, posts, and profile changes are sent only after an Admin confirms.
- A Google location can be linked to one CloudMyHotel business only. Before linking, CloudMyHotel reads the location with the business's own token, which proves that Google account manages it.
- Scheduled synchronization: every 5 minutes the API takes up to 5 linked locations that were last synchronized more than
  `GOOGLE_SYNC_INTERVAL_MINUTES` ago (default 6 hours). It refreshes profile, reviews, photos, posts, and 45 days of
  performance. A location is claimed atomically, so two API instances never synchronize it at once. Each step is logged
  (`google_business_sync_logs`). Google's 429/5xx answers are retried with backoff. "Sync now" is limited to once every two minutes per location.
- If Google refuses because API access is not approved (quota 0) or the API is disabled, users see a plain explanation (`GOOGLE_ACCESS_NOT_APPROVED`). Pages that have a saved copy show it, marked as stale.
- If Google revokes access, the connection becomes "Reconnect needed". Reconnecting keeps the location links.
- Disconnect revokes the token at Google, deletes it from CloudMyHotel, and keeps reply and post history.

## Settings (API server)

| Variable | Required | Notes |
|---|---|---|
| `GOOGLE_CLIENT_ID` | yes* | OAuth client ID (type *Web application*). |
| `GOOGLE_CLIENT_SECRET` | yes* | OAuth client secret. Secret: set it in the host's secret store, never in Git. |
| `GOOGLE_REDIRECT_URI` | yes* | `https://<web app>/api/v1/public/google-business/oauth/callback`. Must be listed **exactly** as an authorized redirect URI on the OAuth client. Use the **web app's** address (it proxies `/api/v1` to the API); see "Why the web address" below. |
| `GOOGLE_TOKEN_ENCRYPTION_KEY` | yes* | 32+ random characters (`openssl rand -base64 48`). Encrypts stored tokens (AES-256-GCM, HKDF-derived key). Changing it forces every business to reconnect. Secret. |
| `GOOGLE_PUBSUB_TOPIC` | no | `projects/<project>/topics/<topic>` for real-time notifications. Must be in the **same Cloud project as the OAuth client** (Google requires this from 2026-12-15). |
| `GOOGLE_PUBSUB_AUDIENCE` | with topic | The OIDC audience set on the push subscription (normally the push endpoint URL). |
| `GOOGLE_PUBSUB_SERVICE_ACCOUNT` | with topic | E-mail of the service account the push subscription signs with. |
| `GOOGLE_MAPS_API_KEY` | no | Maps Embed API key for the embedded map. Browsers receive it by design, so restrict it (see below). |
| `GOOGLE_SYNC_INTERVAL_MINUTES` | no | Default 360. `0` turns the schedule off. |
| `GOOGLE_API_BASE_URL`, `GOOGLE_OAUTH_*_URL` | no | Test-only overrides for the local stand-in. `GOOGLE_API_BASE_URL` is refused when `NODE_ENV=production`. Leave all of them unset in production. |

\* All four or none: the API refuses to start with only some of them.

**Why the web address for the redirect URI.** CloudMyHotel's session cookies are `SameSite=Strict`. The callback therefore
answers with a small page that moves the browser on to Settings by itself, instead of a 302. When that page is served from
the web app's own address, the move counts as same-site and the Admin arrives still signed in. The connection is finished
by a second, signed-in request that must come from the same business and user who started it.

## Deployment checklist

### Google Cloud (CloudMyHotel's project, done once)

- [ ] Create or choose the Google Cloud project that will own the integration.
- [ ] Apply for **Business Profile API access** (Google's "GBP API contact form" / access request). Until Google approves it, every quota is 0 and users see "API access not approved". Google usually expects a verified Business Profile that is 60+ days old and has a website.
- [ ] Enable these APIs: My Business Account Management API, My Business Business Information API, Google My Business API (v4: reviews, media, posts), My Business Lodging API, Business Profile Performance API, My Business Notifications API, and (for the map) Maps Embed API.
- [ ] Configure the **OAuth consent screen**: app name CloudMyHotel, support e-mail, privacy policy and terms URLs, authorized domain(s), scope `.../auth/business.manage` (plus `openid`, `email`). Publish the app; `business.manage` is a sensitive scope, so complete Google's verification.
- [ ] Create an **OAuth client ID** (Web application). Authorized redirect URI: `https://<web app>/api/v1/public/google-business/oauth/callback` (add `http://localhost:3000/api/v1/public/google-business/oauth/callback` on a separate dev client if needed).
- [ ] (Map) Create an API key restricted to **Maps Embed API** and to the web app's HTTP referrers.
- [ ] (Notifications, optional) In the **same project**:
  - [ ] Create a Pub/Sub topic.
  - [ ] Grant `mybusiness-api-pubsub@system.gserviceaccount.com` the *Pub/Sub Publisher* role on it.
  - [ ] Create a **push** subscription to `https://<api>/api/v1/public/google-business/pubsub`, with authentication on (a service account and an audience).

### CloudMyHotel servers

- [ ] Set the variables above on the **API** host (secrets in the host's secret store).
- [ ] Apply the database migrations `20261211180000_google_business_profile` and `20261211181000_google_business_history_links`. They are additive (new tables only, nothing dropped). They need the owner's approval for Neon.
- [ ] Deploy API and web, then confirm that the Super Admin → Google Business page shows "configured".

### Smoke test (a real hotel with an approved project)

- [ ] As a business Admin: Google Business Profile → Settings → Connect Google Account. After Google's consent you return signed in and see the Google e-mail.
- [ ] Link the hotel's Google location to the CloudMyHotel location.
- [ ] Reviews → Refresh from Google shows the reviews. Reply to one and confirm. The reply appears on Google (Google may show it as pending first).
- [ ] Performance → Refresh from Google shows figures (Google's newest days lag by a few days).
- [ ] (Notifications) Settings → Turn on notifications. A new review creates a notification within minutes.
- [ ] Super Admin → Google Business shows the business as Connected with no recent errors.

## Data stored

The tables, all scoped by business:

| Table | Holds |
|---|---|
| `google_business_connections` | Encrypted tokens, status, and the Google e-mail |
| `google_oauth_states` | Hashed one-time values, 10-minute life; expired rows are wiped by the scheduler |
| `google_business_locations` | Location links and the profile snapshot |
| `google_business_reviews` | Copied reviews |
| `google_business_review_reply_history` | Reply history |
| `google_business_media` | Copied photo listings |
| `google_business_posts` | Posts |
| `google_business_performance` | Daily metrics |
| `google_business_sync_logs` | One row per synchronization step |
| `google_business_notifications` | Notifications, de-duplicated by Pub/Sub message id |

Permanently deleting a business (Super Admin archive) removes all of these rows. Changes made from CloudMyHotel are also
written to the audit log (`google_business.*`).

## Tests

- Unit (`apps/api/src/google-business/google-business.spec.ts`): token encryption, Google error mapping, conversions, photo header checks, Pub/Sub parsing and OIDC verification.
- API integration (`apps/api/test/google-business.e2e-spec.ts`): runs against the test database and the local stand-in `apps/api/test/support/fake-google-server.mjs`. Covers OAuth, isolation between businesses, reviews, photos, posts, performance, synchronization, token refresh and revocation, "not approved", Pub/Sub verification and de-duplication, monitoring, and disconnecting.
- Browser (`apps/web/e2e/google-business.spec.ts`): Playwright starts the stand-in on port 4798 and covers the full Admin workflow plus the Manager and Receptionist limits.

No test uses real Google credentials or reaches Google.

## Not verified against live Google

These need checking with an approved project:

- **The Pub/Sub message format.** Google's sample payload page was unavailable when this was built, so the parser accepts the common field spellings (`type`/`notificationType`, `location`/`locationName`, `review`). A message it cannot read is acknowledged and ignored; the schedule still picks the change up.
- **Lodging field coverage.** Only check-in and check-out times are editable from CloudMyHotel. Other lodging fields are shown as Google returns them.
