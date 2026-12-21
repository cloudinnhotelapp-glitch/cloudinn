// k6 load test for the CloudInn API — simulates front-desk staff using the business app.
//
// NEVER run against production. The script refuses known production hosts. Use a staging API connected to a
// Neon branch of production (production-like data), see docs/performance/README.md §4.
//
// Install k6: https://grafana.com/docs/k6/latest/set-up/install-k6/  (winget install k6 --source winget)
//
// Run (PowerShell example — values are for STAGING test accounts, never real staff passwords):
//   $env:BASE_URL = "https://<staging-api-host>"
//   $env:USERS_FILE = "./users.staging.json"      # [{ "role": "RECEPTIONIST", "email": "...", "password": "..." }, ...]
//   k6 run -e SCENARIO=normal docs/performance/load-test/hotel-load.js
//   k6 run -e SCENARIO=peak   --out json=peak.json docs/performance/load-test/hotel-load.js
// Scenarios: normal | peak | stress | spike | soak     Tunables: -e VUS=50 -e SOAK_DURATION=4h -e THINK_MIN=2 -e THINK_MAX=8
//
// Login is rate-limited per IP, so each test account logs in ONCE in setup() (spaced by LOGIN_DELAY_MS) and the
// virtual users share those sessions round-robin. Use one test account per location you want to load.

import http from 'k6/http';
import { check, group, sleep, fail } from 'k6';
import { SharedArray } from 'k6/data';
import { Counter, Trend } from 'k6/metrics';

const BASE_URL = (__ENV.BASE_URL || '').replace(/\/$/, '');
const API = `${BASE_URL}/api/v1`;
const SCENARIO = __ENV.SCENARIO || 'normal';
const VUS = Number(__ENV.VUS || 50); // normal-load concurrent staff; peak = 3x, soak = 0.6x peak
const THINK_MIN = Number(__ENV.THINK_MIN || 2);
const THINK_MAX = Number(__ENV.THINK_MAX || 8);
const LOGIN_DELAY_MS = Number(__ENV.LOGIN_DELAY_MS || 2000);

// ── Safety: refuse production ───────────────────────────────────────────────────────────────────
const PROD_HOSTS = /cloudinn-production|cloudinn-frontend\.vercel\.app/i;
if (!BASE_URL) fail('Set BASE_URL to the STAGING API, e.g. -e BASE_URL=https://staging-api.example.com');
if (PROD_HOSTS.test(BASE_URL) || (__ENV.EXTRA_PROD_HOSTS && new RegExp(__ENV.EXTRA_PROD_HOSTS, 'i').test(BASE_URL))) {
  fail(`Refusing to load-test a production host (${BASE_URL}). Use staging.`);
}

const users = new SharedArray('users', () => JSON.parse(open(__ENV.USERS_FILE || './users.staging.json')));

// ── Scenarios ───────────────────────────────────────────────────────────────────────────────────
const scenarios = {
  // Normal day: ramp to typical concurrency, hold, ramp down.
  normal: { executor: 'ramping-vus', startVUs: 0, stages: [
    { duration: '5m', target: VUS }, { duration: '20m', target: VUS }, { duration: '2m', target: 0 } ] },
  // Peak hour (morning check-outs + noon check-ins): 3x normal.
  peak: { executor: 'ramping-vus', startVUs: 0, stages: [
    { duration: '5m', target: VUS * 3 }, { duration: '15m', target: VUS * 3 }, { duration: '3m', target: 0 } ] },
  // Stress: raise the request RATE step by step until it breaks. abortOnFail thresholds below stop the run at
  // the breaking point; the last healthy step is your capacity.
  stress: { executor: 'ramping-arrival-rate', startRate: 5, timeUnit: '1s', preAllocatedVUs: 200, maxVUs: 2000, stages: [
    { duration: '3m', target: 20 }, { duration: '3m', target: 50 }, { duration: '3m', target: 100 },
    { duration: '3m', target: 200 }, { duration: '3m', target: 400 }, { duration: '3m', target: 800 }, { duration: '2m', target: 0 } ] },
  // Spike: sudden jump (e.g. a chain's 40 hotels all open the app at 9:00), then recovery.
  spike: { executor: 'ramping-vus', startVUs: 0, stages: [
    { duration: '2m', target: VUS / 5 }, { duration: '30s', target: VUS * 6 }, { duration: '3m', target: VUS * 6 },
    { duration: '30s', target: VUS / 5 }, { duration: '5m', target: VUS / 5 }, { duration: '30s', target: 0 } ] },
  // Soak: steady 60% of peak for hours — finds memory leaks, connection leaks, table/index bloat, slow drift.
  soak: { executor: 'constant-vus', vus: Math.round(VUS * 3 * 0.6), duration: __ENV.SOAK_DURATION || '4h' },
};
if (!scenarios[SCENARIO]) fail(`Unknown SCENARIO "${SCENARIO}". Use: ${Object.keys(scenarios).join(', ')}`);

const stress = SCENARIO === 'stress';
export const options = {
  scenarios: { [SCENARIO]: scenarios[SCENARIO] },
  thresholds: {
    http_req_failed: [{ threshold: 'rate<0.01', abortOnFail: stress, delayAbortEval: '1m' }], // < 1% errors
    http_req_duration: [{ threshold: 'p(95)<800', abortOnFail: stress, delayAbortEval: '1m' }, 'p(99)<2000'],
    'http_req_duration{name:dashboard}': ['p(95)<500'],
    'http_req_duration{name:status_board}': ['p(95)<500'],
    'http_req_duration{name:reservations_list}': ['p(95)<600'],
    'http_req_duration{name:guest_search}': ['p(95)<600'],
    'http_req_duration{name:availability}': ['p(95)<700'],
    'http_req_duration{name:reports_summary}': ['p(95)<1500'],
    checks: ['rate>0.99'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
  discardResponseBodies: false,
};

const sessionErrors = new Counter('session_errors');
const pageLoad = new Trend('page_load_ms', true); // one "screen" = all API calls the page makes

// ── Setup: log each test account in once ────────────────────────────────────────────────────────
export function setup() {
  const sessions = [];
  for (const u of users) {
    const res = http.post(`${API}/auth/login`, JSON.stringify({ role: u.role, email: u.email, password: u.password }),
      { headers: { 'Content-Type': 'application/json' }, tags: { name: 'login' } });
    if (res.status !== 200 && res.status !== 201) { console.error(`login failed for ${u.email}: ${res.status}`); continue; }
    const jar = http.cookieJar();
    const cookies = {};
    for (const [name, values] of Object.entries(jar.cookiesForURL(BASE_URL))) cookies[name] = values[0];
    sessions.push(cookies);
    sleep(LOGIN_DELAY_MS / 1000);
  }
  if (!sessions.length) fail('No test account could log in.');
  return { sessions };
}

function useSession(data) {
  const cookies = data.sessions[(__VU - 1) % data.sessions.length];
  const jar = http.cookieJar();
  for (const [name, value] of Object.entries(cookies)) jar.set(BASE_URL, name, value);
}

const think = () => sleep(THINK_MIN + Math.random() * (THINK_MAX - THINK_MIN));
const ymd = (d) => d.toISOString().slice(0, 10);
const SEARCHES = ['kum', 'nair', 'raj', '987', 'pri', 'menon', 'jos', 'an'];

function get(path, name) {
  const res = http.get(`${API}${path}`, { tags: { name } });
  const ok = check(res, { [`${name} 200`]: (r) => r.status === 200 });
  if (res.status === 401 || res.status === 403) sessionErrors.add(1);
  return ok ? res : null;
}

// ── User journeys (weights add up to 100) ───────────────────────────────────────────────────────
const journeys = [
  [30, function dashboard() { const t = Date.now(); get('/dashboard', 'dashboard'); get('/auth/me', 'me'); pageLoad.add(Date.now() - t, { page: 'dashboard' }); }],
  [20, function statusBoard() { const t = Date.now(); get('/rooms/status-board', 'status_board'); pageLoad.add(Date.now() - t, { page: 'status_board' }); }],
  [15, function reservations() {
    const t = Date.now();
    const list = get('/reservations?page=1&pageSize=20', 'reservations_list');
    pageLoad.add(Date.now() - t, { page: 'reservations' });
    const items = list ? (list.json('items') || []) : [];
    if (items.length) { think(); get(`/reservations/${items[Math.floor(Math.random() * items.length)].id}`, 'reservation_detail'); }
  }],
  [10, function guestSearch() {
    const q = SEARCHES[Math.floor(Math.random() * SEARCHES.length)];
    const t = Date.now(); get(`/guests?page=1&pageSize=20&search=${encodeURIComponent(q)}`, 'guest_search'); pageLoad.add(Date.now() - t, { page: 'guests' });
  }],
  [10, function availability() {
    const inDays = Math.floor(Math.random() * 30); const nights = 1 + Math.floor(Math.random() * 3);
    const a = new Date(Date.now() + inDays * 864e5); const b = new Date(a.getTime() + nights * 864e5);
    get(`/availability/rooms?checkInDate=${ymd(a)}&checkOutDate=${ymd(b)}`, 'availability');
  }],
  [10, function arrivals() { get('/check-in/arrivals', 'arrivals'); }],
  [5, function reports() { get(`/reports/summary?month=${new Date().toISOString().slice(0, 7)}`, 'reports_summary'); }],
];
const totalWeight = journeys.reduce((s, [w]) => s + w, 0);

export default function (data) {
  if (__ITER === 0) useSession(data);
  let r = Math.random() * totalWeight;
  for (const [w, fn] of journeys) { if ((r -= w) < 0) { group(fn.name, fn); break; } }
  think();
}

// Read-only on purpose: writes (create reservation, check-in) change staging data and need a reset plan.
// Add a write journey only on a disposable Neon branch, and reset the branch after the run.
