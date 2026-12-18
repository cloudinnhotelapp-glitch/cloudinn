// Playwright configuration for recording the tutorial videos (owner request 2026-12-05). Uses the same servers as the
// browser tests (the built API on the TEST database, the built web app, the local WhatsApp stand-in), so recordings only
// ever show fictional demo data. Run from apps/web after "pnpm build" at the root, with ports 3000/4000/4799 free:
//   pnpm exec playwright test -c tutorials/playwright.config.ts                 (every scripted tutorial, English)
//   TUTORIALS=A pnpm exec playwright test -c tutorials/playwright.config.ts     (module A only; or tutorial ids, comma-separated)
//   TUTORIAL_LANGUAGES=en,ml …                                                   (Malayalam needs a Malayalam voice)
import path from 'node:path';
import { defineConfig } from '@playwright/test';
import base from '../playwright.config';

export default defineConfig({
  ...base,
  testDir: '.',
  testMatch: /(record|explore|publish)\.spec\.ts$/,
  // The browser-test servers, with their folders resolved from apps/web (this file is one folder deeper).
  // Not started when publishing to another CloudMyHotel (PUBLISH_TO, e.g. the running local development servers).
  webServer: process.env.PUBLISH_TO
    ? undefined
    : (Array.isArray(base.webServer) ? base.webServer : [base.webServer!]).map((server) => ({ ...server, cwd: path.resolve(import.meta.dirname, '..', server.cwd ?? '.') })),
  globalSetup: undefined,
  globalTeardown: undefined,
  // A recording runs as long as its narration, then about as long again to compose.
  timeout: 30 * 60_000,
  // A control that cannot be found within 20 seconds fails the recording (the script no longer matches the app).
  use: { ...base.use, actionTimeout: 20_000, navigationTimeout: 30_000, launchOptions: { args: [...(base.use?.launchOptions?.args ?? []), '--autoplay-policy=no-user-gesture-required'] } },
});
