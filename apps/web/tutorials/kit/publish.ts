// Puts the produced tutorials into CloudMyHotel's Video Tutorials (owner request 2026-12-05: "Upload them… Add the tutorial
// records… Link English and Malayalam versions… thumbnails… categories… duration… Publish"). Uses the Super Admin API,
// exactly like the console, so every file goes through the same checks and the same storage. Re-running updates the
// tutorial with the same English title instead of adding a second one.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { APIRequestContext } from '@playwright/test';
import { CSRF_HEADER_NAME, SESSION_COOKIES, type VideoTutorialCategory, type VideoTutorialSummary } from '@hms/shared';
import { OUTPUT_DIR } from './paths';
import type { ManifestEntry } from './record';

// Signs the Super Admin in on the request context; returns the CSRF header for changes.
export async function superAdminSession(request: APIRequestContext, credentials: { email: string; password: string }): Promise<Record<string, string>> {
  const response = await request.post('/api/v1/super-admin/auth/login', { data: credentials });
  if (!response.ok()) throw new Error(`Super Admin sign-in failed (${response.status()}).`);
  const csrf = (await request.storageState()).cookies.find((cookie) => cookie.name === SESSION_COOKIES.superAdmin.csrf)?.value;
  if (!csrf) throw new Error('No CSRF cookie after the Super Admin sign-in.');
  return { [CSRF_HEADER_NAME]: csrf };
}

// Fails with the API's message when a call did not succeed.
async function ok<T>(response: Awaited<ReturnType<APIRequestContext['get']>>, what: string): Promise<T> {
  if (!response.ok()) throw new Error(`${what}: ${response.status()} ${await response.text()}`);
  return (response.status() === 204 ? undefined : await response.json()) as T;
}

// Creates or updates one tutorial with its thumbnail, language versions, and subtitles, then publishes it.
export async function publishTutorial(request: APIRequestContext, csrf: Record<string, string>, entry: ManifestEntry, categories: VideoTutorialCategory[]): Promise<VideoTutorialSummary> {
  const api = (suffix = '') => `/api/v1/super-admin/video-tutorials${suffix}`;
  const category = categories.find((item) => item.slug === entry.category);
  if (!category) throw new Error(`${entry.id}: unknown category ${entry.category}`);
  const details = { title: entry.title, titleMl: entry.titleMl ?? null, description: entry.description, descriptionMl: entry.descriptionMl ?? null, categoryId: category.id, displayOrder: entry.order };
  // A tutorial published before the product was renamed (CloudInn → CloudMyHotel, 2026-12-17) is updated, not duplicated.
  const find = async (title: string) =>
    (await ok<VideoTutorialSummary[]>(await request.get(api(), { params: { search: title } }), 'list')).find((item) => item.title === title);
  const oldTitle = entry.title.replaceAll('CloudMyHotel', 'CloudInn');
  const existing = (await find(entry.title)) ?? (oldTitle === entry.title ? undefined : await find(oldTitle));
  const tutorial = existing
    ? await ok<VideoTutorialSummary>(await request.patch(api(`/${existing.id}`), { headers: csrf, data: details }), `${entry.id}: update`)
    : await ok<VideoTutorialSummary>(await request.post(api(), { headers: csrf, data: details }), `${entry.id}: create`);
  if (entry.thumbnail) {
    await ok(await request.put(api(`/${tutorial.id}/thumbnail`), { headers: csrf, multipart: { file: { name: `${entry.id}.jpg`, mimeType: 'image/jpeg', buffer: readFileSync(path.join(OUTPUT_DIR, entry.thumbnail)) } } }), `${entry.id}: thumbnail`);
  }
  for (const [language, version] of Object.entries(entry.versions)) {
    await ok(
      await request.put(api(`/${tutorial.id}/languages/${language}`), {
        headers: csrf,
        multipart: { file: { name: path.basename(version.video), mimeType: version.video.toLowerCase().endsWith('.mp4') ? 'video/mp4' : 'video/webm', buffer: readFileSync(path.join(OUTPUT_DIR, version.video)) }, durationSeconds: String(version.seconds) },
        timeout: 10 * 60_000,
      }),
      `${entry.id}: ${language} video`,
    );
    await ok(
      await request.put(api(`/${tutorial.id}/languages/${language}/subtitles`), { headers: csrf, multipart: { file: { name: path.basename(version.subtitles), mimeType: 'text/vtt', buffer: readFileSync(path.join(OUTPUT_DIR, version.subtitles)) } } }),
      `${entry.id}: ${language} subtitles`,
    );
  }
  return ok<VideoTutorialSummary>(await request.patch(api(`/${tutorial.id}/publish`), { headers: csrf }), `${entry.id}: publish`);
}

// The tutorial categories.
export async function tutorialCategories(request: APIRequestContext): Promise<VideoTutorialCategory[]> {
  return ok<VideoTutorialCategory[]>(await request.get('/api/v1/super-admin/video-tutorials/categories'), 'categories');
}
