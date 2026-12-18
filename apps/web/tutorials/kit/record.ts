// Records one tutorial in one language (owner request 2026-12-05): makes a fresh demo hotel in the test database, signs
// in off camera (except in the sign-in tutorial), captures the real app at 1280×720 while the narration plays, then
// composes the finished video, subtitles, and thumbnail into output/<id>/, and updates output/manifest.json.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Browser } from '@playwright/test';
import { CATEGORY_NAMES } from '../catalog';
import { HEIGHT, WIDTH, composeVideo, subtitles, thumbnail, type RecordedFrame } from './compose';
import { Director, OVERLAY_SCRIPT } from './director';
import { speak } from './narration';
import { toMp4 } from './mp4';
import { OUTPUT_DIR } from './paths';
import type { DemoHotel, TutorialScript } from './types';

const BASE_URL = 'http://localhost:3000';
const LANGUAGE_LABELS = { en: 'English', ml: 'മലയാളം' } as const;

// One finished language version, as kept in the manifest.
export interface RecordedVersion {
  video: string;
  subtitles: string;
  seconds: number;
  recordedAt: string;
}

// The manifest: what has been produced, per tutorial.
export interface ManifestEntry {
  id: string;
  module: string;
  category: string;
  title: string;
  titleMl?: string;
  description: string;
  descriptionMl?: string;
  order: number;
  thumbnail?: string;
  versions: Partial<Record<'en' | 'ml', RecordedVersion>>;
}

// Makes a fresh demo hotel ("busy": in the middle of a working day) and returns its details (passwords stay in a temp file).
export function createDemoHotel(scene: 'empty' | 'busy' = 'empty'): DemoHotel {
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'cloudinn-tutorial-')), 'demo.json');
  execFileSync('pnpm', ['exec', 'tsx', 'test/support/tutorial-demo.ts', file, scene], {
    cwd: path.resolve(import.meta.dirname, '../../../api'),
    stdio: 'pipe',
    shell: process.platform === 'win32',
  });
  return JSON.parse(readFileSync(file, 'utf8')) as DemoHotel;
}

// Reads the manifest.
export function readManifest(): Record<string, ManifestEntry> {
  const file = path.join(OUTPUT_DIR, 'manifest.json');
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, ManifestEntry>) : {};
}

// Records, composes, and files one tutorial in one language.
export async function recordTutorial(browser: Browser, script: TutorialScript, language: 'en' | 'ml'): Promise<RecordedVersion> {
  const lines = script.steps.map((step) => (language === 'ml' ? step.ml : step.en));
  if (lines.some((line) => !line)) throw new Error(`${script.id}: some steps have no ${language} narration.`);
  const spoken = await speak(lines as string[], language);
  const demo = createDemoHotel(script.scene);
  const user = demo.users[script.role];
  const folder = path.join(OUTPUT_DIR, script.id);
  mkdirSync(folder, { recursive: true });

  // Signs in off camera and keeps the session for the recording.
  let storageState: Awaited<ReturnType<Awaited<ReturnType<Browser['newContext']>>['storageState']>> | undefined;
  const setup = await browser.newContext({ baseURL: BASE_URL, viewport: { width: WIDTH, height: HEIGHT } });
  const setupPage = await setup.newPage();
  if (script.signedIn !== false) {
    await setupPage.goto(`/login/${script.role.toLowerCase()}`);
    await setupPage.getByLabel('Email address').fill(user.email);
    await setupPage.getByLabel('Password', { exact: true }).fill(user.password);
    await setupPage.getByRole('button', { name: 'Sign in' }).click();
    await setupPage.waitForURL(/\/(select-location|dashboard)$/);
    if (setupPage.url().endsWith('/select-location')) await setupPage.getByRole('button', { name: demo.location.name }).click();
    await setupPage.waitForURL(/\/dashboard$/);
    if (script.prepare) await script.prepare(setup.request, demo, setupPage);
    storageState = await setup.storageState();
  }
  await setup.close();

  // The screen is captured as JPEG frames from the browser itself (DevTools screencast): a frame whenever the screen
  // changes, with its moment, so the composer can paint each one at the right time.
  const frameDir = mkdtempSync(path.join(tmpdir(), 'cloudinn-recording-'));
  const context = await browser.newContext({ baseURL: BASE_URL, viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1, storageState });
  await context.addInitScript(OVERLAY_SCRIPT);
  const page = await context.newPage();
  // The capture starts once the first page has loaded, so the video never opens on a half-drawn page.
  await page.goto(script.start);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(500);
  const frames: RecordedFrame[] = [];
  const startedAt = Date.now();
  const cdp = await context.newCDPSession(page);
  cdp.on('Page.screencastFrame', (frame) => {
    const file = path.join(frameDir, `${String(frames.length).padStart(6, '0')}.jpg`);
    writeFileSync(file, Buffer.from(frame.data, 'base64'));
    frames.push({ at: (frame.metadata.timestamp ?? Date.now() / 1000) - startedAt / 1000, file });
    void cdp.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => undefined);
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: WIDTH, maxHeight: HEIGHT, everyNthFrame: 1 });
  const director = new Director(page, startedAt);
  await director.wait(600);
  for (const [index, step] of script.steps.entries()) {
    await director.step(spoken[index]!, step.run ? (d) => step.run!(d, demo) : undefined);
  }
  if (!director.thumbnail) await director.keepThumbnail();
  await director.wait(1200);
  const recordingSeconds = (Date.now() - startedAt) / 1000;
  await cdp.send('Page.stopScreencast').catch(() => undefined);
  await context.close();

  const card = {
    title: language === 'ml' && script.titleMl ? script.titleMl : script.title,
    category: CATEGORY_NAMES[script.category]?.[language] ?? script.category,
    languageLabel: LANGUAGE_LABELS[language],
    closing: language === 'ml' ? 'പൂർത്തിയായി' : 'You have completed',
    brand: 'CloudMyHotel Tutorial',
  };
  const videoFile = path.join(folder, `${script.id}.${language}.webm`);
  const seconds = await composeVideo(browser, { frames, recordingSeconds, marks: director.marks, card, out: videoFile });
  const vttFile = path.join(folder, `${script.id}.${language}.vtt`);
  writeFileSync(vttFile, subtitles(director.marks), 'utf8');
  const thumbFile = path.join(folder, `${script.id}.jpg`);
  if (language === 'en' || !existsSync(thumbFile)) await thumbnail(browser, { still: director.thumbnail!, title: script.title, category: CATEGORY_NAMES[script.category]?.en ?? script.category, out: thumbFile });

  // The MP4 copy is what gets published (iPhones play WebM poorly; owner request 2026-12-08); the WebM stays as recorded.
  const mp4File = toMp4(videoFile);
  const version: RecordedVersion = { video: path.relative(OUTPUT_DIR, mp4File), subtitles: path.relative(OUTPUT_DIR, vttFile), seconds: Math.round(seconds), recordedAt: new Date().toISOString() };
  const manifest = readManifest();
  const entry: ManifestEntry = manifest[script.id] ?? { id: script.id, module: script.module, category: script.category, title: script.title, description: script.description, order: script.order, versions: {} };
  Object.assign(entry, { module: script.module, category: script.category, title: script.title, titleMl: script.titleMl, description: script.description, descriptionMl: script.descriptionMl, order: script.order, thumbnail: path.relative(OUTPUT_DIR, thumbFile) });
  entry.versions[language] = version;
  manifest[script.id] = entry;
  writeFileSync(path.join(OUTPUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return version;
}
