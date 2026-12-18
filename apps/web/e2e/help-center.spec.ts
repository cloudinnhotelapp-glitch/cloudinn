// Browser tests for the Help Center (owner requests 2026-12-05: Video Tutorials, then a Help Center with Tutorials and
// a Knowledge Base), against the test database. Real, playable WebM clips are recorded in the browser (a coloured canvas
// with a tone: red with 440 Hz for English, blue with 660 Hz for Malayalam, so the two versions really are different
// videos). The Super Admin adds a tutorial in the console (Help Center → Video Tutorials), uploads both versions, English
// subtitles, and a thumbnail, and publishes it; a second tutorial has English only; then writes, previews, and publishes a
// help article (Help Center → Articles). The Admin, Manager, and Receptionist open the Help Center from the sidebar; the
// Admin searches and filters the "All Videos" list, plays English, turns subtitles on, changes speed, switches to
// Malayalam (the other file plays from about the same moment at the same speed), sees the English-only tutorial fall
// back with a note, reads the article in both languages, and the pages fit a phone screen.
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const VTT_EN = 'WEBVTT\n\n00:00:00.000 --> 00:00:30.000\nOpen Guests, then choose Add Guest.\n';

// Records a short WebM clip in the page: a coloured canvas with a running counter and a tone.
async function recordClip(page: Page, color: string, frequency: number): Promise<Buffer> {
  const base64 = await page.evaluate(
    async ({ color, frequency }) => {
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 180;
      const context = canvas.getContext('2d')!;
      const audio = new AudioContext();
      await audio.resume();
      const tone = audio.createOscillator();
      tone.frequency.value = frequency;
      const destination = audio.createMediaStreamDestination();
      tone.connect(destination);
      tone.start();
      const stream = new MediaStream([...canvas.captureStream(25).getVideoTracks(), ...destination.stream.getAudioTracks()]);
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8,opus' });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => chunks.push(event.data);
      let frame = 0;
      const draw = () => {
        context.fillStyle = color;
        context.fillRect(0, 0, 320, 180);
        context.fillStyle = '#ffffff';
        context.font = '48px sans-serif';
        context.fillText(String(frame++), 24, 110);
      };
      draw();
      const timer = window.setInterval(draw, 40);
      const stopped = new Promise((resolve) => (recorder.onstop = resolve));
      recorder.start(250);
      await new Promise((resolve) => window.setTimeout(resolve, 6000));
      recorder.stop();
      await stopped;
      window.clearInterval(timer);
      tone.stop();
      await audio.close();
      const bytes = new Uint8Array(await new Blob(chunks, { type: 'video/webm' }).arrayBuffer());
      let text = '';
      for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(text);
    },
    { color, frequency },
  );
  return Buffer.from(base64, 'base64');
}

// Signs the console Super Admin in.
async function consoleLogin(page: Page) {
  const { consoleAdmin } = fixture();
  await page.goto('/super-admin/login');
  await page.getByLabel('Email').fill(consoleAdmin.email);
  await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/super-admin$/);
}

// Signs a user of the fixture business in.
async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(select-location|dashboard)$/);
  if (page.url().endsWith('/select-location')) await page.getByRole('button', { name: fixture().videoTutorials.locations[0]!.name }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

// Adds a tutorial in the console and returns its id (the editor page opens).
async function addTutorial(sa: Page, title: string, titleMl: string) {
  await sa.goto('/super-admin/video-tutorials');
  await sa.getByRole('link', { name: 'Add tutorial' }).click();
  await expect(sa).toHaveURL(/\/super-admin\/video-tutorials\/new$/);
  await expect(sa.getByRole('heading', { name: 'Add Tutorial', level: 1 })).toBeVisible();
  await sa.getByLabel('Tutorial title (English)').fill(title);
  await sa.getByLabel('Tutorial title (Malayalam)').fill(titleMl);
  await sa.getByLabel('Description (English)').fill('Add a guest with their phone number and ID, step by step.');
  await sa.locator('#tutorial-category').selectOption({ label: 'Guest Management' });
  await sa.getByRole('button', { name: 'Add tutorial' }).click();
  await expect(sa).toHaveURL(/\/super-admin\/video-tutorials\/[0-9a-f-]{36}$/);
  await expect(sa.getByRole('heading', { name: 'Edit Tutorial', level: 1 })).toBeVisible();
}

// Uploads one language version through the editor.
async function uploadVersion(sa: Page, language: 'English' | 'Malayalam', clip: Buffer, name: string) {
  const section = sa.getByRole('region', { name: new RegExp(`^${language} video`) });
  await section.locator('input[type=file][accept^="video"]').setInputFiles({ name, mimeType: 'video/webm', buffer: clip });
  await section.getByLabel('Duration (seconds)').fill('6');
  await section.getByRole('button', { name: /^Save .* video$/ }).click();
  await expect(sa.getByText(`${language} video saved.`)).toBeVisible();
  await expect(section.getByText('Added', { exact: true })).toBeVisible();
}

test.describe.configure({ mode: 'serial' });

test.describe('Help Center', () => {
  const suffix = Date.now().toString(36);
  const title = `How to Add a New Guest ${suffix}`;
  const englishOnly = `Split a Bill ${suffix}`;
  const articleTitle = `Adding a guest step by step ${suffix}`;

  test('the Super Admin builds the library in the console', async ({ browser }, testInfo) => {
    test.setTimeout(120_000);
    const sa = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await consoleLogin(sa);
    const english = await recordClip(sa, '#c0392b', 440);
    const malayalam = await recordClip(sa, '#1f5fbf', 660);
    expect(english.subarray(0, 4).toString('hex')).toBe('1a45dfa3');
    expect(Buffer.compare(english, malayalam)).not.toBe(0);

    await sa.getByRole('navigation', { name: 'Console' }).getByRole('link', { name: 'Help Center' }).click();
    await expect(sa).toHaveURL(/\/super-admin\/video-tutorials$/);
    await expect(sa.getByRole('navigation', { name: 'Help Center content' }).getByRole('link', { name: 'Video Tutorials' })).toHaveAttribute('aria-current', 'page');
    await addTutorial(sa, title, 'പുതിയ അതിഥിയെ ചേർക്കുന്ന വിധം');
    // Publishing waits for a video.
    await expect(sa.getByRole('button', { name: 'Publish' })).toBeDisabled();
    await uploadVersion(sa, 'English', english, 'add-guest-en.webm');
    await uploadVersion(sa, 'Malayalam', malayalam, 'add-guest-ml.webm');
    const englishSection = sa.getByRole('region', { name: /^English video/ });
    await englishSection.getByLabel(/English subtitles/).setInputFiles({ name: 'add-guest-en.vtt', mimeType: 'text/vtt', buffer: Buffer.from(VTT_EN) });
    await englishSection.getByRole('button', { name: 'Upload English subtitles' }).click();
    await expect(sa.getByText('English subtitles saved.')).toBeVisible();
    await sa.getByLabel('Thumbnail image (JPG or PNG, up to 2 MB)').setInputFiles({ name: 'thumb.png', mimeType: 'image/png', buffer: PNG });
    await sa.getByRole('button', { name: 'Upload thumbnail' }).click();
    await expect(sa.getByText('Thumbnail saved.')).toBeVisible();
    // A wrong file is refused with a clear message.
    await sa.getByRole('region', { name: /^Malayalam video/ }).locator('input[type=file][accept^="video"]').setInputFiles({ name: 'not-a-video.mp4', mimeType: 'video/mp4', buffer: Buffer.from('plain text, not a video') });
    await sa.getByRole('region', { name: /^Malayalam video/ }).getByRole('button', { name: /^Save .* video$/ }).click();
    await expect(sa.getByText('Only MP4 and WebM video files can be uploaded.')).toBeVisible();
    await sa.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(sa.getByText('Tutorial published. Business users can watch it now.')).toBeVisible();
    await sa.screenshot({ path: testInfo.outputPath('console-tutorial-editor.png'), fullPage: true });

    // A second tutorial with English only.
    await addTutorial(sa, englishOnly, '');
    await uploadVersion(sa, 'English', english, 'split-bill.webm');
    await sa.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(sa.getByText('Tutorial published. Business users can watch it now.')).toBeVisible();

    await sa.goto('/super-admin/video-tutorials');
    await sa.getByLabel('Search tutorials').fill(suffix);
    const table = sa.getByRole('table', { name: 'Video tutorials' });
    await expect(table.getByRole('row')).toHaveCount(3);
    await expect(table.getByRole('row', { name: new RegExp(title) })).toContainText('Published');
    await sa.close();
  });

  test('the Super Admin writes and publishes a help article', async ({ browser }) => {
    const sa = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await consoleLogin(sa);
    await sa.goto('/super-admin/video-tutorials');
    await sa.getByRole('navigation', { name: 'Help Center content' }).getByRole('link', { name: 'Articles' }).click();
    await expect(sa).toHaveURL(/\/super-admin\/help-articles$/);
    await expect(sa.getByRole('heading', { name: 'Help Articles', level: 1 })).toBeVisible();
    await expect(sa.getByRole('navigation', { name: 'Console' }).getByRole('link', { name: 'Help Center' })).toHaveAttribute('aria-current', 'page');
    await sa.getByRole('link', { name: 'Add article' }).click();
    await expect(sa.getByRole('heading', { name: 'Add Article', level: 1 })).toBeVisible();
    await sa.getByLabel('Title (English)').fill(articleTitle);
    await sa.getByLabel('Title (Malayalam)').fill('അതിഥിയെ ചേർക്കൽ');
    await sa.getByLabel('Summary (English)').fill('Everything you need to add a guest.');
    await sa.getByLabel('Text (English)').fill('## Before you start\nKeep the guest’s ID ready.\n\n- Open Guests\n- Choose Add Guest');
    await sa.getByLabel('Text (Malayalam)').fill('## തുടങ്ങുന്നതിനു മുമ്പ്\nഅതിഥികൾ തുറക്കുക.');
    await sa.locator('#article-category').selectOption({ label: 'Guest Management' });
    // The preview shows headings and bullets the way business users see them.
    await sa.getByRole('button', { name: 'Preview English' }).click();
    const preview = sa.getByRole('region', { name: 'Preview' });
    await expect(preview.getByRole('heading', { name: 'Before you start' })).toBeVisible();
    await expect(preview.getByRole('listitem')).toHaveText(['Open Guests', 'Choose Add Guest']);
    await sa.getByRole('button', { name: 'Add article' }).click();
    await expect(sa).toHaveURL(/\/super-admin\/help-articles\/[0-9a-f-]{36}$/);
    await expect(sa.getByRole('heading', { name: 'Edit Article', level: 1 })).toBeVisible();
    await sa.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(sa.getByText('Article published. Business users can read it now.')).toBeVisible();
    await sa.goto('/super-admin/help-articles');
    await sa.getByLabel('Search articles').fill(suffix);
    const table = sa.getByRole('table', { name: 'Help articles' });
    await expect(table.getByRole('row')).toHaveCount(2);
    await expect(table.getByRole('row', { name: new RegExp(articleTitle) })).toContainText('Published');
    await sa.close();
  });

  test('every business role finds the Help Center in the sidebar', async ({ browser }) => {
    const { videoTutorials } = fixture();
    for (const role of ['ADMIN', 'MANAGER', 'RECEPTIONIST'] as const) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
      await signIn(page, videoTutorials.users[role]);
      const help = page.getByRole('navigation', { name: 'Main' }).getByRole('group', { name: 'Help' });
      await expect(help.getByRole('link', { name: /Video Tutorials$/ })).toHaveCount(0);
      // Pinned to the bottom of the sidebar, outside the scrolling list (owner request 2026-12-12).
      await expect(page.getByTestId('sidebar-pinned').getByRole('link', { name: /Help Center$/ })).toBeVisible();
      const pinned = await page.getByTestId('sidebar-pinned').boundingBox();
      expect(pinned && pinned.y + pinned.height).toBeGreaterThan(1000 - 80);
      expect(await page.locator('#business-sidebar .sidebar-scroll').getByRole('link', { name: /Help Center$/ }).count()).toBe(0);
      await help.getByRole('link', { name: /Help Center$/ }).click();
      await expect(page).toHaveURL(/\/help-center\/tutorials$/);
      await expect(page.getByRole('heading', { name: 'Help Center', level: 1 })).toBeAttached();
      // No banner (owner request 2026-12-12): the tab's title is a hidden heading, and the language switch is on the tabs' row,
      // at its right end.
      await expect(page.getByRole('heading', { name: 'Tutorials', level: 2 })).toBeAttached();
      await expect(page.getByText('Learn how to use CloudMyHotel with easy step-by-step video guides.')).toHaveCount(0);
      const tabBox = (await page.getByRole('navigation', { name: 'Help Center' }).boundingBox())!;
      const switchBox = (await page.getByRole('radiogroup', { name: 'Help Center language' }).boundingBox())!;
      expect(Math.abs(switchBox.y + switchBox.height / 2 - (tabBox.y + tabBox.height / 2))).toBeLessThan(8);
      expect(switchBox.x - (tabBox.x + tabBox.width)).toBeGreaterThan(300);
      await expect(help.getByRole('link', { name: /Help Center$/ })).toHaveAttribute('aria-current', 'page');
      const tabs = page.getByRole('navigation', { name: 'Help Center' });
      await expect(tabs.getByRole('link', { name: /Tutorials$/ })).toHaveAttribute('aria-current', 'page');
      await tabs.getByRole('link', { name: /Knowledge Base$/ }).click();
      await expect(page).toHaveURL(/\/help-center\/knowledge-base$/);
      await expect(page.getByRole('heading', { name: 'Knowledge Base', level: 2 })).toBeAttached();
      await expect(page.getByLabel('Search help articles')).toBeVisible();
      // Read-only: no management controls.
      await expect(page.getByRole('button', { name: /Add tutorial|Add article|Publish|Delete/ })).toHaveCount(0);
      await page.close();
    }
  });

  test('the old Video Tutorials address opens the Help Center', async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await signIn(page, fixture().videoTutorials.users.MANAGER);
    await page.goto('/video-tutorials');
    await expect(page).toHaveURL(/\/help-center\/tutorials$/);
    await page.goto('/help-center');
    await expect(page).toHaveURL(/\/help-center\/tutorials$/);
    await page.close();
  });

  test('the Admin searches, plays, switches language, and uses subtitles and speed', async ({ browser }, testInfo) => {
    test.setTimeout(120_000);
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await signIn(page, fixture().videoTutorials.users.ADMIN);
    await page.goto('/help-center/tutorials');
    const bannerLanguage = page.getByRole('radiogroup', { name: 'Help Center language' });
    await bannerLanguage.getByRole('radio', { name: 'English' }).click();
    // The search is in the left box with the filters, not in the banner (owner request 2026-12-12).
    await expect(page.getByRole('group', { name: 'Filter tutorials' }).getByLabel('Search tutorials')).toBeVisible();
    await expect(page.getByRole('searchbox')).toHaveCount(1);
    await page.screenshot({ path: 'C:/Users/tinip/AppData/Local/Temp/claude/270be7ceb582cc9c/30a33bf9-c4b8-42c5-a213-349e558d7534/scratchpad/tutorial-search.png' });
    await page.getByLabel('Search tutorials').fill(suffix);
    const items = page.getByRole('list', { name: 'Tutorials' }).getByRole('listitem');
    await expect(items).toHaveCount(2);
    await page.getByLabel('Category').selectOption({ label: 'Guest Management (' + (await categoryCount(page, 'Guest Management')) + ')' });
    await expect(items).toHaveCount(2);
    await page.getByLabel('Available in').selectOption('ml');
    await expect(items).toHaveCount(1);
    await expect(items.first()).toContainText(title);
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await page.getByLabel('Search tutorials').fill('no tutorial is called this');
    await expect(page.getByText('No tutorials match your search.')).toBeVisible();
    await page.getByLabel('Search tutorials').fill(suffix);
    await expect(items).toHaveCount(2);

    // List rows: thumbnail, title, category, duration. Malayalam titles when Malayalam is chosen.
    const item = items.filter({ hasText: title });
    await expect(item).toContainText('Guest Management');
    await expect(item).toContainText('0:06');
    await expect(item.locator('img')).toHaveCount(1);
    await bannerLanguage.getByRole('radio', { name: 'മലയാളം' }).click();
    await expect(items.filter({ hasText: 'പുതിയ അതിഥിയെ ചേർക്കുന്ന വിധം' })).toHaveCount(1);
    await bannerLanguage.getByRole('radio', { name: 'English' }).click();

    // Play English: the right side shows the category, title, description, and the player.
    await item.getByRole('link').click();
    await expect(page).toHaveURL(/\/help-center\/tutorials\/[0-9a-f-]{36}\?lang=en$/);
    await expect(item.getByRole('link')).toHaveAttribute('aria-current', 'page');
    const details = page.getByRole('article');
    await expect(details.getByRole('heading', { name: title, level: 2 })).toBeVisible();
    await expect(details).toContainText('Add a guest with their phone number and ID, step by step.');
    const video = page.getByTestId('tutorial-video');
    await expect(video).toHaveAttribute('data-language', 'en');
    await expect(page.getByTestId('playing-language')).toHaveText('English');
    await page.getByLabel('Playback speed').selectOption('1.5');
    await video.evaluate((el: HTMLVideoElement) => {
      el.muted = true;
      return el.play();
    });
    await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.currentTime), { timeout: 15_000 }).toBeGreaterThan(1.5);
    expect(await video.evaluate((el: HTMLVideoElement) => ({ src: el.currentSrc.includes('/languages/en/video'), rate: el.playbackRate }))).toEqual({ src: true, rate: 1.5 });
    // Seek buttons move the position.
    const before = await video.evaluate((el: HTMLVideoElement) => el.currentTime);
    await page.getByRole('button', { name: 'Back 10 seconds' }).click();
    expect(await video.evaluate((el: HTMLVideoElement) => el.currentTime)).toBeLessThan(before);
    await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.currentTime), { timeout: 15_000 }).toBeGreaterThan(1.5);

    // English subtitles turn on and off.
    const subtitles = page.getByRole('button', { name: 'Subtitles (English)' });
    await subtitles.click();
    await expect(subtitles).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.textTracks[0]?.mode)).toBe('showing');
    await subtitles.click();
    await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.textTracks[0]?.mode)).toBe('hidden');
    await page.screenshot({ path: testInfo.outputPath('help-center-tutorials.png'), fullPage: true });

    // Switch to Malayalam with the banner's switch while playing: the Malayalam file plays from about the same moment, at the same speed.
    const at = await video.evaluate((el: HTMLVideoElement) => el.currentTime);
    await bannerLanguage.getByRole('radio', { name: 'മലയാളം' }).click();
    await expect(page).toHaveURL(/\?lang=ml$/);
    await expect(page.getByTestId('tutorial-video')).toHaveAttribute('data-language', 'ml');
    await expect(page.getByTestId('playing-language')).toHaveText('മലയാളം');
    await expect(page.getByRole('radiogroup', { name: 'Audio language' }).getByRole('radio', { name: 'മലയാളം' })).toHaveAttribute('aria-checked', 'true');
    const ml = page.getByTestId('tutorial-video');
    await ml.evaluate((el: HTMLVideoElement) => {
      el.muted = true;
    });
    await expect.poll(() => ml.evaluate((el: HTMLVideoElement) => el.currentSrc.includes('/languages/ml/video'))).toBe(true);
    await expect.poll(() => ml.evaluate((el: HTMLVideoElement) => el.currentTime), { timeout: 15_000 }).toBeGreaterThanOrEqual(Math.max(0, at - 0.5));
    expect(await ml.evaluate((el: HTMLVideoElement) => el.playbackRate)).toBe(1.5);
    // Malayalam has no subtitles, so the button is hidden.
    await expect(page.getByRole('button', { name: /^Subtitles/ })).toHaveCount(0);
    // And back to English with the player's own switch; the banner follows.
    await page.getByRole('radiogroup', { name: 'Audio language' }).getByRole('radio', { name: 'English' }).click();
    await expect(page.getByTestId('tutorial-video')).toHaveAttribute('data-language', 'en');
    await expect(bannerLanguage.getByRole('radio', { name: 'English' })).toHaveAttribute('aria-checked', 'true');

    // The English-only tutorial asked for in Malayalam plays English with a note, and Malayalam cannot be chosen.
    const href = await items.filter({ hasText: englishOnly }).getByRole('link').getAttribute('href');
    await page.goto(href!.replace(/\?lang=\w+$/, '?lang=ml'));
    await expect(page.getByText('This tutorial is not available in മലയാളം yet, so it plays in English.')).toBeVisible();
    await expect(page.getByTestId('tutorial-video')).toHaveAttribute('data-language', 'en');
    await expect(page.getByRole('radiogroup', { name: 'Audio language' }).getByRole('radio', { name: /മലയാളം/ })).toBeDisabled();
    await page.close();
  });

  test('the Admin reads the help article in English and Malayalam', async ({ browser }, testInfo) => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await signIn(page, fixture().videoTutorials.users.ADMIN);
    await page.goto('/help-center/knowledge-base');
    const bannerLanguage = page.getByRole('radiogroup', { name: 'Help Center language' });
    await bannerLanguage.getByRole('radio', { name: 'English' }).click();
    // A topic shows its articles.
    await page.getByRole('list', { name: 'Topics' }).getByRole('button', { name: /^Guest Management/ }).click();
    await expect(page).toHaveURL(/\/help-center\/knowledge-base\?category=[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { name: 'Guest Management', level: 2 })).toBeVisible();
    await page.getByLabel('Search help articles').fill(suffix);
    const cards = page.getByRole('list', { name: 'Articles' }).getByRole('listitem');
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('Everything you need to add a guest.');
    await page.getByLabel('Search help articles').fill('no article is called this');
    await expect(page.getByText('No articles match your search.')).toBeVisible();
    await page.getByLabel('Search help articles').fill(suffix);
    await cards.first().getByRole('link', { name: articleTitle }).click();
    await expect(page).toHaveURL(/\/help-center\/knowledge-base\/[0-9a-f-]{36}$/);
    const article = page.getByRole('article');
    await expect(article.getByRole('heading', { name: articleTitle, level: 2 })).toBeVisible();
    await expect(article.getByRole('heading', { name: 'Before you start', level: 3 })).toBeVisible();
    await expect(article.getByRole('listitem')).toHaveText(['Open Guests', 'Choose Add Guest']);
    await page.screenshot({ path: testInfo.outputPath('help-center-article.png'), fullPage: true });
    // Malayalam.
    await bannerLanguage.getByRole('radio', { name: 'മലയാളം' }).click();
    await expect(article.getByRole('heading', { name: 'അതിഥിയെ ചേർക്കൽ', level: 2 })).toBeVisible();
    await expect(article.getByRole('heading', { name: 'തുടങ്ങുന്നതിനു മുമ്പ്', level: 3 })).toBeVisible();
    await bannerLanguage.getByRole('radio', { name: 'English' }).click();
    // From the article to the topic's tutorials.
    await article.getByRole('link', { name: 'Watch Guest Management tutorials' }).click();
    await expect(page).toHaveURL(/\/help-center\/tutorials\?category=[0-9a-f-]{36}$/);
    await expect(page.locator('#tutorial-category option:checked')).toContainText('Guest Management');
    await page.close();
  });

  test('the Help Center fits a phone screen', async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await signIn(page, fixture().videoTutorials.users.RECEPTIONIST);
    await page.goto('/help-center/tutorials');
    await page.getByLabel('Search tutorials').fill(suffix);
    const items = page.getByRole('list', { name: 'Tutorials' }).getByRole('listitem');
    await expect(items).toHaveCount(2);
    await items.filter({ hasText: title }).getByRole('link').click();
    await expect(page.getByTestId('tutorial-video')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    const box = (await page.getByTestId('tutorial-video').boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(390);
    await page.goto('/help-center/knowledge-base');
    await expect(page.getByRole('heading', { name: 'Knowledge Base', level: 2 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await page.close();
  });
});

// The number shown after a category name in the category filter.
async function categoryCount(page: Page, name: string): Promise<string> {
  const label = await page.getByLabel('Category').locator('option', { hasText: name }).first().textContent();
  return /\((\d+)\)/.exec(label ?? '')?.[1] ?? '0';
}
