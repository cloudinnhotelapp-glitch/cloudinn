// Publishes the produced tutorials (owner request 2026-12-05) and proves they work for business users.
// - Default (the browser-test servers on the TEST database): publishes as a test Super Admin, then a Receptionist of the
//   demo hotel finds each one in Help Center → Tutorials, plays it, seeks, and turns subtitles on.
// - PUBLISH_TO=<CloudInn address> with PUBLISH_SA_EMAIL and PUBLISH_SA_PASSWORD (never stored): publishes to that
//   CloudInn instead, for example the local development servers. Only with the owner's approval.
import { expect, test } from '@playwright/test';
import { createDemoHotel, readManifest } from './kit/record';
import { publishTutorial, superAdminSession, tutorialCategories } from './kit/publish';

const manifest = Object.values(readManifest()).filter((entry) => Object.keys(entry.versions).length > 0);
const wanted = (process.env.TUTORIALS ?? '').split(',').map((value) => value.trim()).filter(Boolean);
const entries = manifest.filter((entry) => wanted.length === 0 || wanted.includes(entry.id) || wanted.includes(entry.module.slice(0, 1)));

test('publish the tutorials and play them as a business user', async ({ playwright, browser }) => {
  test.setTimeout(60 * 60_000);
  const target = process.env.PUBLISH_TO;
  const demo = target ? null : createDemoHotel();
  const credentials = target ? { email: process.env.PUBLISH_SA_EMAIL ?? '', password: process.env.PUBLISH_SA_PASSWORD ?? '' } : demo!.superAdmin;
  const request = await playwright.request.newContext({ baseURL: target ?? 'http://localhost:3000' });
  const csrf = await superAdminSession(request, credentials);
  const categories = await tutorialCategories(request);
  const published = [];
  for (const entry of entries) {
    const tutorial = await publishTutorial(request, csrf, entry, categories);
    expect(tutorial.isPublished).toBe(true);
    expect(tutorial.languages.map((version) => version.language).sort()).toEqual(Object.keys(entry.versions).sort());
    published.push({ entry, tutorial });
    console.log(`published ${entry.id} (${tutorial.languages.map((v) => v.language).join(', ')})`);
  }
  await request.dispose();
  if (!demo) return;

  // A Receptionist of the demo hotel watches each one in the Help Center.
  const context = await browser.newContext({ baseURL: 'http://localhost:3000', viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto('/login/receptionist');
  await page.getByLabel('Email address').fill(demo.users.RECEPTIONIST.email);
  await page.getByLabel('Password', { exact: true }).fill(demo.users.RECEPTIONIST.password);
  await page.getByRole('button', { name: 'Sign In' }).click();
  await page.waitForURL(/\/dashboard$/);
  for (const { entry, tutorial } of published) {
    await page.goto('/help-center/tutorials');
    await page.getByRole('radiogroup', { name: 'Help Center language' }).getByRole('radio', { name: 'English' }).click();
    await page.getByLabel('Search tutorials').fill(entry.title);
    const item = page.getByRole('list', { name: 'Tutorials' }).getByRole('listitem').filter({ hasText: entry.title });
    await expect(item.first()).toBeVisible();
    await expect(item.first().locator('img')).toHaveCount(1);
    await page.goto(`/help-center/tutorials/${tutorial.id}?lang=en`);
    const video = page.getByTestId('tutorial-video');
    await expect(page.getByRole('heading', { name: entry.title, level: 2 })).toBeVisible();
    await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.readyState), { timeout: 30_000 }).toBeGreaterThanOrEqual(1);
    expect(Math.abs((await video.evaluate((el: HTMLVideoElement) => el.duration)) - entry.versions.en!.seconds)).toBeLessThan(2);
    // Plays, and the ±10 s buttons jump within the video streamed with byte ranges.
    await video.evaluate((el: HTMLVideoElement) => {
      el.muted = true;
      return el.play();
    });
    await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.currentTime), { timeout: 20_000 }).toBeGreaterThan(1);
    await page.getByRole('button', { name: 'Forward 10 seconds' }).click();
    await page.getByRole('button', { name: 'Forward 10 seconds' }).click();
    await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.currentTime), { timeout: 20_000 }).toBeGreaterThan(20);
    await page.getByRole('button', { name: 'Subtitles (English)' }).click();
    await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.textTracks[0]?.mode)).toBe('showing');
    console.log(`played ${entry.id}`);
  }
  await context.close();
});
