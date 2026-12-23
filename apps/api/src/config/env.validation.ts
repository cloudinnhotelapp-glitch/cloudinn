// Validates environment variables at startup so the API refuses to run with missing or unsafe settings.
// Error messages name the faulty setting but never echo its value, so secrets are not printed.
import { z } from 'zod';

// Matches the placeholder text used in .env.example, so an unedited copy is rejected.
const PLACEHOLDER_PATTERN = /YOUR_|REPLACE_WITH/;

// Turns empty strings into "not set" so blank lines in .env behave like missing values.
function blankToUndefined(value: unknown): unknown {
  return typeof value === 'string' && value.trim() === '' ? undefined : value;
}

// A required PostgreSQL connection string that must not still be a placeholder.
const postgresUrl = z
  .string({ error: 'is required' })
  .regex(/^postgres(ql)?:\/\//, 'must start with postgresql://')
  .refine((value) => !PLACEHOLDER_PATTERN.test(value), 'still contains placeholder values');

// An optional text setting (blank counts as not set).
const optionalText = z.preprocess(blankToUndefined, z.string().optional());

// Rules for every environment variable the API reads.
export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    FRONTEND_ORIGIN: z.url().default('http://localhost:3000'),
    SWAGGER_ENABLED: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),

    // Database connection for the running app (required).
    DATABASE_URL: z.preprocess(blankToUndefined, postgresUrl),

    // Secret used to derive CSRF tokens; must be long and random (protects every state-changing request).
    SESSION_SECRET: z.preprocess(
      blankToUndefined,
      z
        .string({ error: 'is required' })
        .min(64, 'must be at least 64 characters')
        .refine((value) => !PLACEHOLDER_PATTERN.test(value), 'still contains placeholder values'),
    ),
    // Session lifetimes: idle timeout in minutes and absolute maximum in hours.
    SESSION_IDLE_TIMEOUT_MINUTES: z.coerce.number().int().min(5).max(1440).default(60),
    SESSION_ABSOLUTE_TIMEOUT_HOURS: z.coerce.number().int().min(1).max(72).default(12),
    // Login attempts allowed per IP address per minute on each login endpoint.
    LOGIN_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(10_000).default(10),
    // Logs every database query that takes at least this many milliseconds (query text and time only, never the values);
    // unset = off. For finding slow queries during load tests (2026-12-23).
    SLOW_QUERY_MS: z.preprocess(blankToUndefined, z.coerce.number().int().min(0).max(600_000).optional()),
    // Most database connections the API keeps open at once; unset = the driver's default (10). Raise it when many people
    // use the app at the same time and requests wait for a free connection (load test 2026-12-23).
    DATABASE_POOL_MAX: z.preprocess(blankToUndefined, z.coerce.number().int().min(1).max(200).optional()),

    // Guest-document storage: "local" for development; "s3" requires the S3 settings below.
    STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
    STORAGE_LOCAL_PATH: z.preprocess(blankToUndefined, z.string().default('./storage')),
    S3_ENDPOINT: optionalText,
    S3_REGION: optionalText,
    S3_BUCKET: optionalText,
    S3_ACCESS_KEY_ID: optionalText,
    S3_SECRET_ACCESS_KEY: optionalText,
    S3_PRESIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),

    // WhatsApp Business Platform (Meta Cloud API) address, with its version. Each business's own number, template, and
    // access token are entered by the Super Admin (stored encrypted), not here. Tests point this at a local stand-in.
    WHATSAPP_GRAPH_BASE_URL: z.preprocess(blankToUndefined, z.url().default('https://graph.facebook.com/v23.0')),

    // Address the public hotel websites are shown under (<address>/<website address>, owner request 2026-11-29); when not
    // set, the web app's own address (FRONTEND_ORIGIN) is used, for example https://cloudinn-frontend.vercel.app.
    WEBSITE_BASE_URL: z.preprocess(blankToUndefined, z.url().optional()),

    // AI Assistant for business users (owner requests 2026-12-09 and 2026-12-12): Google Gemini with function calling, for
    // chat, speech to text and spoken replies. Without a key the assistant is shown as not available. The models can be
    // changed without a code change; tests point the address at a local stand-in.
    GEMINI_API_KEY: optionalText,
    GEMINI_BASE_URL: z.preprocess(blankToUndefined, z.url().default('https://generativelanguage.googleapis.com/v1beta')),
    GEMINI_MODEL: z.preprocess(blankToUndefined, z.string().default('gemini-3.5-flash-lite')),
    // Speech to text (Malayalam and English); "off" leaves it to the browser's own recognition.
    GEMINI_TRANSCRIBE_MODEL: z.preprocess(blankToUndefined, z.string().default('gemini-3.5-flash-lite')),
    // Reads answers aloud; "off" leaves it to the browser's own voice.
    GEMINI_TTS_MODEL: z.preprocess(blankToUndefined, z.string().default('gemini-3.8-flash-lite-tts')),
    GEMINI_TTS_VOICE: z.preprocess(blankToUndefined, z.string().default('Kore')),
    // Seconds to wait for Gemini before giving up on one request.
    GEMINI_TIMEOUT_SECONDS: z.coerce.number().int().min(5).max(300).default(60),

    // Google Business Profile integration (owner request 2026-12-11). Without the OAuth client the pages say the
    // integration is not set up. GOOGLE_REDIRECT_URI is the web address of /api/v1/public/google-business/oauth/callback and must be
    // listed on the OAuth client. Tokens are encrypted with a key derived from GOOGLE_TOKEN_ENCRYPTION_KEY (at least 32
    // random characters; changing it means every business must reconnect).
    GOOGLE_CLIENT_ID: optionalText,
    GOOGLE_CLIENT_SECRET: optionalText,
    GOOGLE_REDIRECT_URI: z.preprocess(blankToUndefined, z.url().optional()),
    GOOGLE_TOKEN_ENCRYPTION_KEY: z.preprocess(blankToUndefined, z.string().min(32, 'must be at least 32 characters').optional()),
    // Real-time notifications: the Pub/Sub topic (projects/{project}/topics/{topic}) registered on each Google account,
    // and the push subscription's OIDC audience and service account e-mail, which every push request is checked against.
    GOOGLE_PUBSUB_TOPIC: z.preprocess(blankToUndefined, z.string().regex(/^projects\/[^/]+\/topics\/[^/]+$/, 'must look like projects/{project}/topics/{topic}').optional()),
    GOOGLE_PUBSUB_AUDIENCE: optionalText,
    GOOGLE_PUBSUB_SERVICE_ACCOUNT: z.preprocess(blankToUndefined, z.email().optional()),
    // Browser key for the Maps Embed API (restrict it to the web app's domain and to the Maps Embed API in Google Cloud).
    GOOGLE_MAPS_API_KEY: optionalText,
    // Minutes between scheduled synchronizations of every mapped location (0 turns the schedule off).
    GOOGLE_SYNC_INTERVAL_MINUTES: z.preprocess(blankToUndefined, z.coerce.number().int().min(0).max(10_080).default(360)),
    // Google's addresses. Tests point them at a local stand-in; leave them unset in production.
    GOOGLE_OAUTH_AUTH_URL: z.preprocess(blankToUndefined, z.url().default('https://accounts.google.com/o/oauth2/v2/auth')),
    GOOGLE_OAUTH_TOKEN_URL: z.preprocess(blankToUndefined, z.url().default('https://oauth2.googleapis.com/token')),
    GOOGLE_OAUTH_REVOKE_URL: z.preprocess(blankToUndefined, z.url().default('https://oauth2.googleapis.com/revoke')),
    GOOGLE_OAUTH_CERTS_URL: z.preprocess(blankToUndefined, z.url().default('https://www.googleapis.com/oauth2/v3/certs')),
    /** When set, every Business Profile API host is replaced by <this>/<service> (tests only). */
    GOOGLE_API_BASE_URL: z.preprocess(blankToUndefined, z.url().optional()),
  })
  // S3 credentials are only required (and must be real) when the S3 driver is selected.
  .superRefine((env, ctx) => {
    // The Google OAuth client is all or nothing, and its tokens need the encryption key.
    const google = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI', 'GOOGLE_TOKEN_ENCRYPTION_KEY'] as const;
    if (google.some((key) => env[key])) {
      for (const key of google) {
        const value = env[key];
        if (!value || PLACEHOLDER_PATTERN.test(value)) ctx.addIssue({ code: 'custom', path: [key], message: 'is required when the Google Business Profile integration is configured' });
      }
    }
    if (env.GOOGLE_API_BASE_URL && env.NODE_ENV === 'production') ctx.addIssue({ code: 'custom', path: ['GOOGLE_API_BASE_URL'], message: 'is for tests only and must not be set in production' });
    if (env.STORAGE_DRIVER !== 's3') return;
    for (const key of ['S3_REGION', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] as const) {
      const value = env[key];
      if (!value || PLACEHOLDER_PATTERN.test(value)) {
        ctx.addIssue({ code: 'custom', path: [key], message: 'is required when STORAGE_DRIVER=s3' });
      }
    }
  });

// Fully validated environment settings available to the rest of the API.
export type Env = z.infer<typeof envSchema>;

// Parses raw environment variables and throws an error listing each invalid setting by name only.
export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`);
    throw new Error(`Invalid environment configuration:\n${problems.join('\n')}`);
  }
  return result.data;
}
