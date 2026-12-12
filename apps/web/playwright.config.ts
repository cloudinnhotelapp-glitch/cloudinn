// Playwright configuration for browser tests of the Super Admin console.
// Starts the built API against the TEST database and the built web app, then drives the installed Microsoft Edge.
import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { defineConfig } from '@playwright/test';

// Reads TEST_DATABASE_URL from the root .env and refuses anything that is not a "_test" database (protects dev data).
function testDatabaseUrl(): string {
  const envFile = path.resolve(import.meta.dirname, '../../.env');
  const env = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {};
  const url = process.env.TEST_DATABASE_URL ?? env.TEST_DATABASE_URL ?? '';
  let name = '';
  try {
    name = decodeURIComponent(new URL(url).pathname.slice(1));
  } catch {
    // Handled below.
  }
  if (!name.endsWith('_test')) throw new Error('Browser tests need TEST_DATABASE_URL pointing to a database whose name ends in "_test".');
  return url;
}

// Browser tests run one at a time against the real servers on the standard local ports (which must be free).
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: [['list']],
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
  use: {
    baseURL: 'http://localhost:3000',
    channel: 'msedge',
    headless: true,
    trace: 'off',
    // A simulated camera, so the attendance photo flow runs without a real device.
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
  },
  webServer: [
    {
      // Built NestJS API pointed at the test database (run "pnpm build" first).
      command: 'node dist/main.js',
      cwd: '../api',
      url: 'http://localhost:4000/api/v1/health',
      reuseExistingServer: false,
      timeout: 60_000,
      // Uploaded test files go to a throwaway folder in the system temp directory, never the development storage.
      env: {
        DATABASE_URL: testDatabaseUrl(),
        NODE_ENV: 'test',
        LOGIN_RATE_LIMIT_PER_MINUTE: '1000',
        API_PORT: '4000',
        STORAGE_DRIVER: 'local',
        STORAGE_LOCAL_PATH: path.join(os.tmpdir(), 'cloudinn-e2e-storage'),
        // WhatsApp advertisements go to the local stand-in below, never to Meta.
        WHATSAPP_GRAPH_BASE_URL: 'http://127.0.0.1:4799/v23.0',
        // Google Business Profile goes to the local stand-in for Google below, never to Google (test-only values, no real
        // credentials). The redirect address is on the web app, as in production, so the session cookie returns with it.
        GOOGLE_CLIENT_ID: 'e2e-client.apps.googleusercontent.com',
        GOOGLE_CLIENT_SECRET: 'e2e-client-secret',
        GOOGLE_REDIRECT_URI: 'http://localhost:3000/api/v1/public/google-business/oauth/callback',
        GOOGLE_TOKEN_ENCRYPTION_KEY: 'e2e-only-google-token-key-0123456789abcdef',
        GOOGLE_API_BASE_URL: 'http://127.0.0.1:4798',
        GOOGLE_OAUTH_AUTH_URL: 'http://127.0.0.1:4798/oauth/auth',
        GOOGLE_OAUTH_TOKEN_URL: 'http://127.0.0.1:4798/oauth/token',
        GOOGLE_OAUTH_REVOKE_URL: 'http://127.0.0.1:4798/oauth/revoke',
        GOOGLE_OAUTH_CERTS_URL: 'http://127.0.0.1:4798/oauth/certs',
        // The AI Assistant talks to the local stand-in for Google Gemini below (test-only key), never to Google.
        GEMINI_API_KEY: 'e2e-gemini-key',
        GEMINI_BASE_URL: 'http://127.0.0.1:4797/v1beta',
      },
    },
    {
      // Local stand-in for Meta's WhatsApp Cloud API (e2e/fake-whatsapp-server.mjs).
      command: 'node e2e/fake-whatsapp-server.mjs',
      url: 'http://127.0.0.1:4799/health',
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      // Local stand-in for Google's OAuth and Business Profile APIs (apps/api/test/support/fake-google-server.mjs).
      command: 'node ../api/test/support/fake-google-server.mjs 4798',
      url: 'http://127.0.0.1:4798/oauth/certs',
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      // Local stand-in for the Google Gemini API (e2e/fake-gemini-server.mjs).
      command: 'node e2e/fake-gemini-server.mjs 4797',
      url: 'http://127.0.0.1:4797/health',
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      // Built Next.js app; it proxies /api/v1 to the API above.
      command: 'pnpm exec next start --port 3000',
      url: 'http://localhost:3000',
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
