// Client for Google's official Business Profile APIs and OAuth endpoints (owner request 2026-12-11). Only documented
// endpoints are called: Account Management v1, Business Information v1, Business Profile v4 (reviews, media, local posts),
// Lodging v1, Performance v1, and Notifications v1. No scraping, no unofficial endpoints. Access tokens only ever go in
// the Authorization header; they never appear in errors, logs, or responses. Requests that Google answers with 429 or
// 5xx are retried with exponential backoff (honouring Retry-After), up to three attempts.
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { GoogleErrorCode } from '@hms/shared';
import type { Env } from '../config/env.validation.js';

export const GOOGLE_SCOPE = 'https://www.googleapis.com/auth/business.manage';

/** Production hosts of each API; with GOOGLE_API_BASE_URL (tests) they become <base>/<service>. */
const HOSTS = {
  accountManagement: 'https://mybusinessaccountmanagement.googleapis.com',
  businessInformation: 'https://mybusinessbusinessinformation.googleapis.com',
  v4: 'https://mybusiness.googleapis.com',
  upload: 'https://mybusiness.googleapis.com/upload',
  lodging: 'https://mybusinesslodging.googleapis.com',
  performance: 'https://businessprofileperformance.googleapis.com',
  notifications: 'https://mybusinessnotifications.googleapis.com',
} as const;
type Service = keyof typeof HOSTS;

const REQUEST_TIMEOUT_MS = 20_000;
const MAX_ATTEMPTS = 3;

/** A request Google refused or that could not reach Google. `message` is safe to show (no tokens). */
export class GoogleApiError extends Error {
  constructor(
    readonly code: GoogleErrorCode,
    message: string,
    readonly httpStatus: number | null,
  ) {
    super(message);
  }
}

export interface GoogleTokenResponse {
  accessToken: string;
  refreshToken: string | null;
  expiresIn: number;
  scope: string;
  idToken: string | null;
}

interface GoogleErrorBody {
  error?: { code?: number; message?: string; status?: string; details?: { reason?: string; metadata?: Record<string, string>; fieldViolations?: { field?: string; description?: string }[] }[] } | string;
  error_description?: string;
}

/** Maps Google's error answer to a CloudMyHotel error code and a readable message. */
export function googleError(status: number, body: GoogleErrorBody | null): GoogleApiError {
  const err = body && typeof body.error === 'object' ? body.error : null;
  const googleMessage = (err?.message ?? (typeof body?.error === 'string' ? body.error_description ?? body.error : '') ?? '').slice(0, 300);
  const reasons = (err?.details ?? []).map((d) => d.reason ?? '').join(' ');
  const violations = (err?.details ?? []).flatMap((d) => d.fieldViolations ?? []).map((v) => [v.field, v.description].filter(Boolean).join(': '));
  const text = `${googleMessage} ${reasons}`;
  if (status === 401) return new GoogleApiError('GOOGLE_RECONNECT_REQUIRED', 'Google no longer accepts CloudMyHotel’s access. Reconnect the Google account.', status);
  if (status === 403 && /SERVICE_DISABLED|accessNotConfigured|has not been used in project|is disabled|API_KEY_SERVICE_BLOCKED/i.test(text)) {
    return new GoogleApiError('GOOGLE_ACCESS_NOT_APPROVED', 'This Google Business Profile API is not enabled or not yet approved for CloudMyHotel’s Google Cloud project.', status);
  }
  if (status === 403) return new GoogleApiError('GOOGLE_PERMISSION_DENIED', `Google refused: ${googleMessage || 'the connected Google account may not manage this location.'}`, status);
  if (status === 404) return new GoogleApiError('GOOGLE_NOT_FOUND', googleMessage || 'Google could not find it.', status);
  if (status === 429) {
    // Before Google approves Business Profile API access every quota is 0. Google says so in the ErrorInfo detail
    // (metadata.quota_limit_value "0"), not in the message, which reads like an ordinary per-minute limit.
    const quotaZero = (err?.details ?? []).some((d) => d.metadata?.quota_limit_value === '0');
    return quotaZero || (/quota/i.test(text) && /limit:? '?0'?(\D|$)/i.test(text))
      ? new GoogleApiError('GOOGLE_ACCESS_NOT_APPROVED', 'Google allows no requests for CloudMyHotel’s Cloud project yet (quota 0): Business Profile API access must be approved by Google.', status)
      : new GoogleApiError('GOOGLE_RATE_LIMITED', 'Google is limiting requests right now. Try again in a few minutes.', status);
  }
  if (status === 400) return new GoogleApiError('GOOGLE_INVALID_ARGUMENT', [googleMessage || 'Google refused the values.', ...violations].join(' ').slice(0, 500), status);
  return new GoogleApiError('GOOGLE_UNAVAILABLE', `Google could not complete the request (${status}). Try again later.`, status);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export type Query = Record<string, string | number | boolean | readonly string[] | undefined>;

function queryString(query: Query | undefined): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) for (const item of value) params.append(key, String(item));
    else params.append(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

@Injectable()
export class GoogleApiClient {
  private readonly logger = new Logger(GoogleApiClient.name);
  private readonly apiBase: string | undefined;

  constructor(private readonly config: ConfigService<Env, true>) {
    this.apiBase = config.get('GOOGLE_API_BASE_URL', { infer: true })?.replace(/\/+$/, '');
  }

  /** Full address of an API path. */
  url(service: Service, path: string, query?: Query): string {
    const base = this.apiBase ? `${this.apiBase}/${service}` : HOSTS[service];
    return `${base}${path}${queryString(query)}`;
  }

  // ───────────── OAuth ─────────────

  authorizationUrl(state: string): string {
    const params = new URLSearchParams({
      client_id: this.config.get('GOOGLE_CLIENT_ID', { infer: true }) ?? '',
      redirect_uri: this.config.get('GOOGLE_REDIRECT_URI', { infer: true }) ?? '',
      response_type: 'code',
      scope: `${GOOGLE_SCOPE} openid email`,
      access_type: 'offline',
      // Always ask, so Google returns a refresh token on every connection.
      prompt: 'consent',
      include_granted_scopes: 'true',
      state,
    });
    return `${this.config.get('GOOGLE_OAUTH_AUTH_URL', { infer: true })}?${params.toString()}`;
  }

  exchangeCode(code: string): Promise<GoogleTokenResponse> {
    return this.tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: this.config.get('GOOGLE_REDIRECT_URI', { infer: true }) ?? '' });
  }

  refresh(refreshToken: string): Promise<GoogleTokenResponse> {
    return this.tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken });
  }

  /** Revokes a token at Google (best effort; a token Google already dropped counts as revoked). */
  async revoke(token: string): Promise<void> {
    try {
      await fetch(this.config.get('GOOGLE_OAUTH_REVOKE_URL', { infer: true }), {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token }).toString(),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      this.logger.warn('Google token revocation could not be reached; the token was deleted from CloudMyHotel anyway.');
    }
  }

  private async tokenRequest(fields: Record<string, string>): Promise<GoogleTokenResponse> {
    let response: Response;
    try {
      response = await fetch(this.config.get('GOOGLE_OAUTH_TOKEN_URL', { infer: true }), {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: this.config.get('GOOGLE_CLIENT_ID', { infer: true }) ?? '',
          client_secret: this.config.get('GOOGLE_CLIENT_SECRET', { infer: true }) ?? '',
          ...fields,
        }).toString(),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new GoogleApiError('GOOGLE_UNAVAILABLE', 'Google’s sign-in service could not be reached. Try again later.', null);
    }
    const body = (await response.json().catch(() => null)) as (GoogleErrorBody & { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; id_token?: string }) | null;
    if (!response.ok || !body?.access_token) {
      // invalid_grant: the refresh token was revoked, expired, or the code was already used.
      if (body?.error === 'invalid_grant') throw new GoogleApiError('GOOGLE_RECONNECT_REQUIRED', 'Google no longer accepts CloudMyHotel’s access (it was revoked or expired). Reconnect the Google account.', response.status);
      throw new GoogleApiError('GOOGLE_UNAVAILABLE', 'Google did not return access for the account. Try connecting again.', response.status);
    }
    return { accessToken: body.access_token, refreshToken: body.refresh_token ?? null, expiresIn: body.expires_in ?? 3600, scope: body.scope ?? '', idToken: body.id_token ?? null };
  }

  // ───────────── API calls ─────────────

  /** One JSON request with retries for 429 and 5xx. */
  async call<T>(token: string, method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', service: Service, path: string, options: { query?: Query; body?: unknown } = {}): Promise<T> {
    const url = this.url(service, path, options.query);
    for (let attempt = 1; ; attempt += 1) {
      let response: Response;
      try {
        response = await fetch(url, {
          method,
          headers: { Authorization: `Bearer ${token}`, ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }) },
          ...(options.body === undefined || method === 'GET' ? {} : { body: JSON.stringify(options.body) }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      } catch {
        if (attempt < MAX_ATTEMPTS) {
          await sleep(500 * 2 ** (attempt - 1));
          continue;
        }
        throw new GoogleApiError('GOOGLE_UNAVAILABLE', 'Google could not be reached. Try again later.', null);
      }
      const text = await response.text();
      let parsed: unknown = {};
      try {
        parsed = text ? (JSON.parse(text) as unknown) : {};
      } catch {
        parsed = null;
      }
      const retryable = response.status === 429 || response.status >= 500;
      // A quota of 0 (API access not approved) never clears by retrying.
      if (retryable && attempt < MAX_ATTEMPTS && googleError(response.status, parsed as GoogleErrorBody).code !== 'GOOGLE_ACCESS_NOT_APPROVED') {
        const retryAfter = Number(response.headers.get('retry-after'));
        await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 10) * 1000 : 500 * 2 ** (attempt - 1) + Math.floor(Math.random() * 200));
        continue;
      }
      if (!response.ok) throw googleError(response.status, parsed as GoogleErrorBody);
      return parsed as T;
    }
  }

  /** Uploads photo bytes to a media upload reference (media:startUpload). */
  async uploadBytes(token: string, resourceName: string, content: Buffer, contentType: string): Promise<void> {
    let response: Response;
    try {
      response = await fetch(this.url('upload', `/v1/media/${resourceName}`, { uploadType: 'media' }), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': contentType },
        body: new Uint8Array(content),
        signal: AbortSignal.timeout(60_000),
      });
    } catch {
      throw new GoogleApiError('GOOGLE_UNAVAILABLE', 'The photo could not be sent to Google. Try again later.', null);
    }
    if (!response.ok) throw googleError(response.status, (await response.json().catch(() => null)) as GoogleErrorBody | null);
  }
}
