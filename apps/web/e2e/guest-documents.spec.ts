// Browser tests for private guest ID documents (Phase 6.2) against the test database: upload with progress from the guest
// page, browser and server file checks, image and PDF preview through the authorized API, download, delete (Admin and
// Manager only, with confirmation), ID files attached in the Add guest popup, and the panel on a phone screen.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

// Presses one of a document's action icons, shown in its row (owner request 2026-12-18 "display icon shows in line
// instead of dot click").
async function docAction(page: Page, fileName: string, action: string) {
  await page.getByRole('group', { name: `Actions for document ${fileName}`, exact: true }).getByRole('button', { name: action, exact: true }).click();
}

// A real 1x1 PNG and a small valid PDF.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 100]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
);

// Short unique text for records created in this run.
const runId = randomBytes(3).toString('hex').toUpperCase();

// Signs in through the user's role login page, choosing the first location when asked.
async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(select-location|dashboard)$/);
  if (page.url().endsWith('/select-location')) {
    await page.getByRole('button', { name: fixture().hotel.locations[0]!.name }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  }
}

test.describe.serial('Guest ID documents', () => {
  let page: Page;
  let guestUrl = '';
  const guestName = `Ravi Kumar ${runId}`;

  // Signs the Manager in and creates a guest (with a passport ID file attached in the Add guest popup).
  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(page, fixture().hotel.users.MANAGER);
  });

  // Closes the shared page.
  test.afterAll(async () => {
    await page.close();
  });

  // Proves ID files chosen in the Add guest popup (opened from walk-in check-in) are uploaded right after the guest is created.
  test('attaches an ID file while adding a guest', async () => {
    await page.goto('/check-in/walk-in');
    await page.getByRole('button', { name: 'New guest' }).click();
    const popup = page.getByRole('dialog', { name: 'Add guest' });
    await popup.getByLabel('Full name').fill(guestName);
    // The address is required (owner request 2026-12-22 "add address is mandatory").
    await popup.getByLabel(/^Address( \*)?$/).fill('12 MG Road, Kochi');
    await popup.getByLabel('Mobile number').fill('+91 98450 70005');
    await popup.getByLabel('ID type').selectOption('PASSPORT');
    // The ID number is required (owner request 2026-12-18 "make id number required").
    await popup.getByLabel(/^ID number/).fill(`PA${Date.now()}`);
    await popup.getByLabel('ID files').setInputFiles({ name: 'passport-front.png', mimeType: 'image/png', buffer: PNG });
    await popup.getByRole('button', { name: 'Add guest' }).click();
    await expect(popup).toBeHidden();
    await page.goto('/guests');
    await page.getByLabel('Search guests').fill(runId);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByRole('link', { name: guestName }).click();
    await expect(page).toHaveURL(/\/guests\/[0-9a-f-]{36}$/);
    guestUrl = new URL(page.url()).pathname;
    const panel = page.getByRole('region', { name: 'ID documents' });
    await expect(panel.getByRole('list', { name: 'Uploaded ID documents' }).getByRole('listitem')).toHaveCount(1);
    await expect(panel).toContainText('Passport · passport-front.webp');
    // The file chosen in the front box is labelled "Front" (owner request 2026-12-22).
    await expect(panel.getByRole('listitem').first()).toContainText('Front');
    await expect(page.getByRole('region', { name: 'Identification' })).toContainText('Uploaded ID files1');

    // The Edit guest popup shows the files already uploaded, with their side (owner request 2026-12-22).
    await page.getByRole('button', { name: 'Edit guest' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit guest' });
    const uploaded = edit.getByRole('region', { name: 'Uploaded ID files' });
    await expect(uploaded.getByRole('listitem')).toHaveCount(1);
    await expect(uploaded.getByRole('img', { name: 'Passport: passport-front.webp' })).toBeVisible();
    await expect(uploaded).toContainText('Front');
    await page.screenshot({ path: test.info().outputPath('edit-guest-uploaded-files.png') });
    await edit.getByRole('button', { name: 'Cancel' }).click();
    await expect(edit).toBeHidden();
  });

  // Proves the upload popup checks files in the browser, shows the server's content check, and uploads with progress.
  test('uploads a PDF with progress and refuses unsupported or disguised files', async ({}, testInfo) => {
    const panel = page.getByRole('region', { name: 'ID documents' });
    await panel.getByRole('button', { name: 'Upload ID document' }).click();
    const popup = page.getByRole('dialog', { name: 'Upload ID document' });
    await popup.getByLabel('Document type').selectOption('DRIVING_LICENSE');

    await popup.getByLabel('File').setInputFiles({ name: 'photo.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a...') });
    await popup.getByRole('button', { name: 'Upload', exact: true }).click();
    await expect(popup.getByText('Only JPG, PNG, and PDF files can be uploaded.')).toBeVisible();

    // Named like a PNG but actually a PDF: only the server can tell.
    await popup.getByLabel('File').setInputFiles({ name: 'licence.png', mimeType: 'image/png', buffer: PDF });
    await popup.getByRole('button', { name: 'Upload', exact: true }).click();
    await expect(popup.getByText('The file’s content does not match its file type. Upload the original JPG, PNG, or PDF file.')).toBeVisible();

    await popup.getByLabel('File').setInputFiles({ name: 'licence.pdf', mimeType: 'application/pdf', buffer: PDF });
    await expect(popup.getByTestId('document-box').first()).toContainText('licence.pdf');
    await page.screenshot({ path: testInfo.outputPath('document-upload-popup.png') });
    await popup.getByRole('button', { name: 'Upload', exact: true }).click();
    await expect(popup).toBeHidden();
    await expect(page.getByText('Driving licence uploaded.')).toBeVisible();
    await expect(panel.getByRole('listitem')).toHaveCount(2);
    await expect(panel.getByRole('listitem').first()).toContainText('Driving licence · licence.pdf');
    await page.screenshot({ path: testInfo.outputPath('documents-panel.png'), fullPage: true });
  });

  // Proves images and PDFs open in the preview popup through the API, and Download saves the original file name.
  test('previews and downloads documents', async ({}, testInfo) => {
    await docAction(page, 'passport-front.webp', 'Preview');
    const preview = page.getByRole('dialog', { name: 'Passport' });
    await expect(preview.getByRole('img', { name: 'Passport of the guest' })).toBeVisible();
    expect(await preview.getByRole('img').evaluate((img) => (img as HTMLImageElement).src.startsWith('blob:'))).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('document-preview-image.png') });
    const [download] = await Promise.all([page.waitForEvent('download'), preview.getByRole('button', { name: 'Download' }).click()]);
    expect(download.suggestedFilename()).toBe('passport-front.webp');
    await preview.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(preview).toBeHidden();

    await docAction(page, 'licence.pdf', 'Preview');
    const pdfPreview = page.getByRole('dialog', { name: 'Driving licence' });
    await expect(pdfPreview.locator('iframe[title="Preview of licence.pdf"]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(pdfPreview).toBeHidden();

    const [pdfDownload] = await Promise.all([page.waitForEvent('download'), docAction(page, 'licence.pdf', 'Download')]);
    expect(pdfDownload.suggestedFilename()).toBe('licence.pdf');
  });

  // Proves a Receptionist can upload and view but has no Delete action.
  test('lets a Receptionist upload and view but not delete', async ({ browser }) => {
    const receptionist = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    await signIn(receptionist, fixture().hotel.users.RECEPTIONIST);
    await receptionist.goto(guestUrl);
    const panel = receptionist.getByRole('region', { name: 'ID documents' });
    await expect(panel.getByRole('listitem')).toHaveCount(2);
    // The actions are icons in the row (owner request 2026-12-18); a Receptionist has no delete icon.
    const icons = receptionist.getByRole('group', { name: 'Actions for document licence.pdf', exact: true });
    await expect(icons.getByRole('button', { name: 'Preview', exact: true })).toBeVisible();
    await expect(icons.getByRole('button', { name: 'Delete document' })).toHaveCount(0);
    // Nor a × remove button on the files in the Edit guest popup (owner request 2026-12-22).
    await receptionist.getByRole('button', { name: 'Edit guest' }).click();
    const edit = receptionist.getByRole('dialog', { name: 'Edit guest' });
    await expect(edit.getByRole('region', { name: 'Uploaded ID files' }).getByRole('listitem')).toHaveCount(2);
    await expect(edit.getByRole('button', { name: /^Remove / })).toHaveCount(0);
    await edit.getByRole('button', { name: 'Cancel' }).click();
    await receptionist.keyboard.press('Escape');
    await receptionist.close();
  });

  // Proves a Manager deletes a document after confirming, and it disappears from the list and the count.
  test('deletes a document after confirmation', async () => {
    await docAction(page, 'licence.pdf', 'Delete document');
    const confirm = page.getByRole('dialog', { name: 'Delete this ID document?' });
    await expect(confirm).toContainText('Driving licence · licence.pdf');
    await confirm.getByRole('button', { name: 'Delete document' }).click();
    await expect(confirm).toBeHidden();
    await expect(page.getByText('ID document deleted.')).toBeVisible();
    const panel = page.getByRole('region', { name: 'ID documents' });
    await expect(panel.getByRole('listitem')).toHaveCount(1);
    await expect(page.getByRole('region', { name: 'Identification' })).toContainText('Uploaded ID files1');
  });

  // Proves the documents panel fits a phone screen without sideways page scrolling.
  test('fits phone screens', async ({ browser }, testInfo) => {
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await signIn(phone, fixture().hotel.users.ADMIN);
    await phone.goto(guestUrl);
    const panel = phone.getByRole('region', { name: 'ID documents' });
    await expect(panel.getByRole('listitem')).toHaveCount(1);
    await panel.scrollIntoViewIfNeeded();
    await phone.screenshot({ path: testInfo.outputPath('documents-mobile.png'), fullPage: true });
    expect(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await phone.close();
  });

  // Proves the ID can be photographed with the "Camera upload" switch (owner requests 2026-11-29 and 2026-12-21), front and
  // back, and that both are saved.
  test('scans an ID with a camera from the guest page', async () => {
    await page.goto(guestUrl);
    const panel = page.getByRole('region', { name: 'ID documents' });
    const upload = page.getByRole('dialog', { name: 'Upload ID document' });
    await panel.getByRole('button', { name: 'Upload ID document' }).click();
    await expect(upload.getByRole('group', { name: 'How to add the ID' }).getByRole('button')).toHaveText([/Upload from computer$/, /Scan using printer$/]);
    await upload.getByRole('button', { name: 'Cancel' }).click();
    // Scan the ID with a camera instead (owner request 2026-11-29): live view, capture, retake, capture again, upload;
    // the camera stops when the popup closes. Chrome's simulated test camera ends by itself after about 1.5 seconds and
    // cannot be opened again, so the page gets a stand-in camera (an animated canvas) that behaves like a real one.
    await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 800;
      const ctx = canvas.getContext('2d')!;
      let frame = 0;
      setInterval(() => {
        ctx.fillStyle = '#334155';
        ctx.fillRect(0, 0, 1280, 800);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(320, 200, 640, 400);
        ctx.fillStyle = '#0f172a';
        ctx.font = '48px sans-serif';
        ctx.fillText(`ID CARD ${frame++}`, 400, 420);
      }, 50);
      const live: MediaStreamTrack[] = [];
      navigator.mediaDevices.getUserMedia = async () => {
        const stream = canvas.captureStream(20);
        live.push(...stream.getTracks());
        return stream;
      };
      (window as unknown as { __liveTracks: () => number }).__liveTracks = () => live.filter((track) => track.readyState === 'live').length;
    });
    await panel.getByRole('button', { name: 'Upload ID document' }).click();
    await upload.getByRole('switch', { name: 'Camera upload' }).click();
    const camera = upload.getByLabel('Camera view');
    await expect.poll(() => camera.evaluate((el: HTMLVideoElement) => el.videoWidth)).toBeGreaterThan(0);
    await upload.getByRole('button', { name: 'Capture' }).click();
    // The picture fills the front box; choosing the box again takes a new one.
    const boxes = upload.getByTestId('document-box');
    await expect(boxes.first().getByRole('img', { name: /front: preview$/ })).toBeVisible();
    await expect(camera).toHaveCount(0);
    await boxes.first().getByRole('img').click();
    await expect.poll(() => upload.getByLabel('Camera view').evaluate((el: HTMLVideoElement) => el.videoWidth)).toBeGreaterThan(0);
    await upload.getByRole('button', { name: 'Capture' }).click();
    await expect(boxes.first()).toContainText(/id-scan-\d{14}\.jpg/);
    const before = await panel.getByRole('list', { name: 'Uploaded ID documents' }).getByRole('listitem').count();
    await boxes.nth(1).getByRole('button', { name: /back/ }).click();
    await expect.poll(() => upload.getByLabel('Camera view').evaluate((el: HTMLVideoElement) => el.videoWidth)).toBeGreaterThan(0);
    await upload.getByRole('button', { name: 'Capture' }).click();
    await expect(boxes.nth(1)).toContainText(/id-scan-\d{14}\.jpg/);
    await page.screenshot({ path: test.info().outputPath('camera-upload.png') });
    await upload.getByRole('button', { name: 'Upload', exact: true }).click();
    await expect(upload).toBeHidden();
    await expect(panel.getByRole('list', { name: 'Uploaded ID documents' })).toContainText(/id-scan-\d{14}\.webp/);
    await expect(panel.getByRole('list', { name: 'Uploaded ID documents' }).getByRole('listitem')).toHaveCount(before + 2);
    expect(await page.evaluate(() => document.querySelectorAll('video').length)).toBe(0);
    // The camera itself is turned off, not just hidden.
    expect(await page.evaluate(() => (window as unknown as { __liveTracks: () => number }).__liveTracks())).toBe(0);
  });

  // Proves the Edit guest popup shows the files with Front/Back labels, and a Manager removes one with its × button after
  // confirming (owner requests 2026-12-22 "front and back label", "edit form add close button to remove").
  test('removes an uploaded file from the Edit guest popup', async () => {
    await page.goto(guestUrl);
    const panel = page.getByRole('region', { name: 'ID documents' });
    const listed = panel.getByRole('list', { name: 'Uploaded ID documents' }).getByRole('listitem');
    await expect(listed.first()).toBeVisible();
    const before = await listed.count();
    await page.getByRole('button', { name: 'Edit guest' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit guest' });
    const tiles = edit.getByRole('region', { name: 'Uploaded ID files' }).getByRole('listitem');
    await expect(tiles).toHaveCount(before);
    const back = tiles.filter({ hasText: 'Back' });
    await expect(back).toHaveCount(1);
    await back.getByRole('button', { name: /^Remove / }).click();
    const confirm = page.getByRole('dialog', { name: 'Delete this ID document?' });
    await confirm.getByRole('button', { name: 'Delete document' }).click();
    await expect(confirm).toBeHidden();
    await expect(tiles).toHaveCount(before - 1);
    await expect(edit.getByRole('region', { name: 'Uploaded ID files' })).not.toContainText('Back');
    await edit.getByRole('button', { name: 'Cancel' }).click();
    await expect(listed).toHaveCount(before - 1);
  });

  // The same "Print with ID proofs" popup as on the registration card (owner request 2026-12-22): a guest details sheet
  // with only the filled fields, and the ID photos below it, printed from the popup.
  test('prints the guest details with ID proofs from the guest page', async ({}, testInfo) => {
    await page.goto(guestUrl);
    await page.evaluate(() => {
      (window as unknown as { printed: number }).printed = 0;
      window.print = () => void ((window as unknown as { printed: number }).printed += 1);
    });
    await page.getByRole('button', { name: 'Print with ID proofs' }).click();
    const adjust = page.getByRole('dialog', { name: 'Adjust ID proofs' });
    const preview = adjust.getByRole('article', { name: /^Print preview of / });
    await expect(preview.getByRole('heading', { name: 'GUEST DETAILS' })).toBeVisible();
    await expect(preview).toContainText('Name');
    // Blank fields are left out of the sheet.
    await expect(preview).not.toContainText('—');
    await expect(adjust.getByTestId('proof-tile').first()).toBeVisible();
    await expect(preview.getByTestId('proof-box').first()).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('guest-adjust-id-proofs.png') });
    await adjust.getByRole('button', { name: 'Print', exact: true }).click();
    await expect(adjust).toBeHidden();
    await expect.poll(() => page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);
    // On paper only the sheet prints, with the photos.
    await page.emulateMedia({ media: 'print' });
    const sheet = page.getByRole('article', { name: /^Guest details of / });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('img', { name: /of the guest$/ }).first()).toBeVisible();
    const pdf = await page.pdf({ format: 'A4', printBackground: true, path: testInfo.outputPath('guest-id-proofs.pdf') });
    expect(pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g)).toHaveLength(1);
    await page.emulateMedia({ media: 'screen' });
  });
});
