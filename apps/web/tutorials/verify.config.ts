// Playwright configuration for checking the produced tutorial videos (tutorials/verify.spec.ts). No servers needed.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: /verify\.spec\.ts$/,
  workers: 1,
  timeout: 5 * 60_000,
  reporter: [['list']],
  use: { channel: 'msedge', headless: true, viewport: { width: 1280, height: 720 } },
});
