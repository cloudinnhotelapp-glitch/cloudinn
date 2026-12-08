// The NestJS API's address as seen from the web server (API_INTERNAL_URL), shared by the /api/v1 rewrite in next.config.ts
// and the server-side fetches. A bad value used to reach the rewrite as is: a host name without "https://" made the Vercel
// build fail with "Invalid rewrite found" (2026-12-08). The value is now tidied when the intent is clear (missing scheme,
// trailing slash, a trailing /api/v1 that the rewrite adds itself) and otherwise rejected with a message naming the
// setting. Deliberately free of Next.js imports: next.config.ts loads it before the app exists.

// Local development: the API started by `pnpm dev:api`.
const LOCAL_API_URL = 'http://localhost:4000';

// The API's routes all start with this; the rewrite and fetches add it, so the setting must not.
const API_PREFIX = '/api/v1';

/** Thrown for an unusable API_INTERNAL_URL; the message says what to set. */
export class ApiUrlConfigError extends Error {
  constructor(problem: string) {
    super(`API_INTERNAL_URL ${problem}. Set it to the API's base address without ${API_PREFIX}, for example https://your-api.up.railway.app (locally ${LOCAL_API_URL}).`);
    this.name = 'ApiUrlConfigError';
  }
}

/**
 * Returns the API base address (scheme + host [+ port] [+ path], no trailing slash, no /api/v1). Missing on a Vercel
 * deployment is an error, since falling back to localhost there would silently break every API call; elsewhere (local
 * development and the browser tests) it defaults to the local API.
 */
export function resolveApiInternalUrl(env: Record<string, string | undefined> = process.env): string {
  const raw = (env.API_INTERNAL_URL ?? '')
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2')
    .trim();
  if (!raw) {
    if (env.VERCEL) throw new ApiUrlConfigError('is not set for this Vercel deployment');
    return LOCAL_API_URL;
  }
  // A bare host name: https, except for this computer, where the API runs on plain http.
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `${/^(localhost|127\.0\.0\.1)(:|\/|$)/i.test(raw) ? 'http' : 'https'}://${raw}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new ApiUrlConfigError(`is not a valid address ("${raw}")`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new ApiUrlConfigError(`must start with http:// or https:// ("${raw}")`);
  if (url.search || url.hash || url.username || url.password) throw new ApiUrlConfigError(`must not contain a query, fragment, or credentials`);
  let path = url.pathname.replace(/\/+$/, '');
  if (path.toLowerCase().endsWith(API_PREFIX)) path = path.slice(0, -API_PREFIX.length).replace(/\/+$/, '');
  return `${url.origin}${path}`;
}
