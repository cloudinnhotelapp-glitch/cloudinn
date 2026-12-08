// Records the tutorial videos (owner request 2026-12-05). TUTORIALS picks module letters or tutorial ids (comma-separated;
// all scripted tutorials when empty); TUTORIAL_LANGUAGES picks the narration languages (default "en"). Each tutorial is
// one test, so one failing recording does not stop the rest; a failure means the script no longer matches the app.
import { test } from '@playwright/test';
import { SCRIPTS } from './catalog';
import { recordTutorial } from './kit/record';

const wanted = (process.env.TUTORIALS ?? '').split(',').map((value) => value.trim()).filter(Boolean);
const languages = (process.env.TUTORIAL_LANGUAGES ?? 'en').split(',').map((value) => value.trim()) as ('en' | 'ml')[];
const selected = SCRIPTS.filter((script) => wanted.length === 0 || wanted.includes(script.id) || wanted.includes(script.module.slice(0, 1)));

// Opens a few pages once before recording, so the first video of a run is not slowed by freshly started servers.
test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage({ baseURL: 'http://localhost:3000' });
  for (const address of ['/login', '/login/admin', '/dashboard', '/help-center/tutorials']) await page.goto(address).catch(() => undefined);
  await page.close();
});

for (const script of selected) {
  test(`${script.module} › ${script.title}`, async ({ browser }) => {
    for (const language of languages) {
      const version = await recordTutorial(browser, script, language);
      test.info().annotations.push({ type: language, description: `${version.video} (${version.seconds} s)` });
      console.log(`${script.id} [${language}] ${version.video} ${version.seconds}s`);
    }
  });
}
