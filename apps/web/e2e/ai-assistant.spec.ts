// Browser test of the AI Assistant (owner request 2026-12-12), against the "assistant" fixture business and the local
// fake Google Gemini server (e2e/fake-gemini-server.mjs), which plays the model's part from a script:
// 1. The Receptionist opens AI Assistant from the floating button (bottom right) and sees the suggestions.
// 2. They ask in Malayalam to book room 101 for Tini; the assistant checks real availability and shows a card. Nothing
//    is booked until they press Confirm; then the card shows the real reservation number, which opens the reservation.
// 3. The conversation is in History and opens again with the result.
// 4. Voice mode: the (simulated) microphone records, the speech is turned into Malayalam text, sent at once, and the
//    reply is read aloud through the server's voice.
import { expect, test, type Page } from '@playwright/test';
import { fixture } from './fixture';

const FAKE = 'http://127.0.0.1:4797';
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const day = (offset: number) => {
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};

async function queue(...replies: object[]) {
  await fetch(`${FAKE}/control/queue`, { method: 'POST', body: JSON.stringify({ replies }) });
}

async function receptionistLogin(page: Page) {
  const { assistant } = fixture();
  await page.goto('/login/receptionist');
  await page.getByLabel('Email address').fill(assistant.users.RECEPTIONIST.email);
  await page.getByLabel('Password', { exact: true }).fill(assistant.users.RECEPTIONIST.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(select-location|dashboard)$/);
  if (page.url().endsWith('/select-location')) {
    await page.getByRole('button', { name: assistant.locations[0]!.name }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  }
}

test('books a room by chat after confirmation, and answers by voice', async ({ page }) => {
  await fetch(`${FAKE}/control/reset`, { method: 'POST' });
  await receptionistLogin(page);

  // Not in the menu: the floating button at the bottom right opens it (owner request 2026-12-12).
  await expect(page.getByRole('navigation').getByRole('link', { name: 'AI Assistant' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Open AI Assistant' }).click();
  await expect(page).toHaveURL(/\/ai-assistant$/);
  await expect(page.getByRole('link', { name: 'Open AI Assistant' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'നമസ്കാരം! How can I help?' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Suggested questions' }).getByRole('button')).not.toHaveCount(0);

  // Ask in Malayalam: the model checks availability, then prepares the booking.
  await queue(
    { tool: 'check_availability', args: { check_in_date: day(1), check_out_date: day(2), room_number: '101' } },
    { tool: 'prepare_create_reservation', args: { guest_name: 'Tini', guest_phone: '9847012345', room_numbers: ['101'], check_in_date: day(1), check_out_date: day(2) } },
    { text: 'Room 101 ഒഴിവുണ്ട്. താഴെയുള്ള വിവരങ്ങൾ നോക്കി Confirm അമർത്തുക.' },
  );
  await page.getByLabel('Message').fill('Tini എന്ന guest ന് Room Number 101 നാളെ book ചെയ്യണം, phone 9847012345');
  await page.getByLabel('Message').press('Enter');
  await expect(page.getByText('Room 101 ഒഴിവുണ്ട്. താഴെയുള്ള വിവരങ്ങൾ നോക്കി Confirm അമർത്തുക.')).toBeVisible();
  const card = page.getByRole('region', { name: 'Create reservation' });
  await expect(card.getByText('Waiting for your confirmation')).toBeVisible();
  await expect(card.getByText('Tini · 9847012345 (new guest)')).toBeVisible();
  await expect(card.getByText(day(1))).toBeVisible();

  await card.getByRole('button', { name: 'Confirm' }).click();
  await expect(card.getByText('Done', { exact: true })).toBeVisible();
  const open = card.getByRole('link', { name: /^Open / });
  await expect(open).toBeVisible();
  const reference = (await open.textContent())!.replace('Open', '').trim();
  expect(reference).not.toBe('');
  await expect(page.getByText(new RegExp(`പൂർത്തിയായി. Reservation ${reference} created`))).toBeVisible();
  await expect(card.getByRole('button', { name: 'Confirm' })).toHaveCount(0);

  // The link opens the real reservation.
  await open.click();
  await expect(page).toHaveURL(/\/reservations\/[0-9a-f-]+$/);
  await expect(page.getByText(reference).first()).toBeVisible();
  await expect(page.getByText('Tini').first()).toBeVisible();

  // History keeps the conversation with its result.
  await page.goto('/ai-assistant');
  const history = page.getByRole('complementary', { name: 'Conversations' });
  await history.getByRole('button', { name: /^Tini എന്ന guest/ }).click();
  await expect(page.getByRole('region', { name: 'Create reservation' }).getByText('Done', { exact: true })).toBeVisible();

  // Voice mode: speak, the server writes it down, it is sent, and the reply is spoken.
  await page.getByRole('button', { name: 'New chat' }).click();
  await page.getByRole('radio', { name: 'Voice' }).click();
  await queue({ text: 'അതെ, room 102 നാളെ ഒഴിവുണ്ട്.' });
  await page.getByRole('button', { name: 'Speak' }).click();
  await expect(page.getByRole('button', { name: 'Stop recording' })).toBeVisible();
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: 'Stop recording' }).click();
  await expect(page.getByTestId('assistant-message-user').getByText('നാളെ room 102 free ആണോ?')).toBeVisible();
  await expect(page.getByText('അതെ, room 102 നാളെ ഒഴിവുണ്ട്.')).toBeVisible();
  await expect.poll(async () => ((await (await fetch(`${FAKE}/control/requests`)).json()) as { kind: string }[]).map((r) => r.kind)).toEqual(expect.arrayContaining(['transcribe', 'speech']));
});

// Voice call (owner request 2026-12-12, "chatbot and speaking like this"): a hands-free call screen. The user speaks (the
// fake microphone), the end of speech is found by the pause after it or by tapping the circle, the server writes it down,
// the answer appears as a bubble and is read aloud, and it listens again; Mute and End work.
test('talks hands-free in a voice call', async ({ page }, testInfo) => {
  await fetch(`${FAKE}/control/reset`, { method: 'POST' });
  await receptionistLogin(page);
  await page.goto('/ai-assistant');
  await queue({ text: 'അതെ, room 102 നാളെ ഒഴിവുണ്ട്.' });
  await page.getByRole('button', { name: 'Voice call' }).click();
  const call = page.getByRole('dialog', { name: 'Voice conversation' });
  await expect(call.getByRole('status')).toHaveText(/Listening/);
  await expect(call.getByRole('button', { name: 'Mute' })).toBeFocused();
  // The call covers the whole screen in black again (owner request 2026-12-13 "like previous one black screen full"), with
  // its own top bar holding the language for replies and voice, since the chat header is covered.
  const viewport = page.viewportSize()!;
  const box = (await call.boundingBox())!;
  expect(box).toMatchObject({ x: 0, y: 0, width: viewport.width, height: viewport.height });
  // A dark gradient that ends in pure black.
  expect(await call.evaluate((el) => getComputedStyle(el).backgroundImage)).toMatch(/^linear-gradient\(.*rgb\(0, 0, 0\) 100%\)$/);
  const callLanguage = call.getByLabel('Language for replies and voice');
  await expect(callLanguage).toHaveValue('auto');
  await callLanguage.selectOption('ml');
  await expect(page.locator('#assistant-language')).toHaveValue('ml');
  await callLanguage.selectOption('auto');
  await page.screenshot({ path: testInfo.outputPath('voice-call.png') });
  await page.waitForTimeout(800);
  // The pause may already have ended the sentence; otherwise tapping the circle sends it.
  await call.getByRole('button', { name: 'Done speaking' }).click({ timeout: 2000 }).catch(() => undefined);
  await expect(call.getByTestId('voice-call-user').first()).toHaveText('നാളെ room 102 free ആണോ?');
  await expect(call.getByTestId('voice-call-assistant').first()).toHaveText('അതെ, room 102 നാളെ ഒഴിവുണ്ട്.');
  await expect.poll(async () => ((await (await fetch(`${FAKE}/control/requests`)).json()) as { kind: string }[]).map((r) => r.kind)).toEqual(expect.arrayContaining(['transcribe', 'chat', 'speech']));

  await call.getByRole('button', { name: 'Mute' }).click();
  await expect(call.getByRole('button', { name: 'Unmute' })).toHaveAttribute('aria-pressed', 'true');
  await expect(call.getByRole('status')).toHaveText('Muted', { timeout: 20_000 });
  await call.getByRole('button', { name: 'End' }).click();
  await expect(call).toHaveCount(0);
  // The call's messages stay in the normal chat.
  await expect(page.getByText('അതെ, room 102 നാളെ ഒഴിവുണ്ട്.').first()).toBeVisible();
});

// The Super Admin sets the Gemini key in the console (owner request 2026-12-12): a key Google refuses is reported, a good
// key passes the test and is saved (shown only as AIza…WXYZ), the hotel's assistant then uses it, and removing it goes back
// to the server key.
test('the Super Admin sets, tests and removes the Gemini key', async ({ page, browser }) => {
  const { consoleAdmin } = fixture();
  const goodKey = 'AIzaE2eConsoleKey0123456789abcdefWXYZ';
  await page.goto('/super-admin/login');
  await page.getByLabel('Email').fill(consoleAdmin.email);
  await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/super-admin$/);

  await page.getByRole('navigation', { name: 'Console' }).getByRole('link', { name: 'AI Assistant' }).click();
  await expect(page).toHaveURL(/\/super-admin\/ai-assistant$/);
  await expect(page.getByRole('heading', { name: 'AI Assistant', level: 1 })).toBeVisible();
  await expect(page.getByTestId('assistant-key-status')).toContainText('Key from the server settings (GEMINI_API_KEY)');

  const keyBox = page.getByLabel('API key', { exact: true });
  await keyBox.fill('AIzaWrongKey0123456789abcdefghijklmnop');
  await page.getByRole('button', { name: 'Test this key' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Google did not accept this key.' })).toBeVisible();
  await keyBox.fill(goodKey);
  await page.getByRole('button', { name: 'Test this key' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Google Gemini accepted the key and gemini-3.5-flash-lite answered.' })).toBeVisible();
  await page.getByLabel('Chat model').selectOption('gemini-3.8-flash');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByTestId('assistant-key-status')).toContainText('AIza…WXYZ');
  await expect(page.getByTestId('assistant-key-status')).toContainText('Key saved here');
  await expect(page.getByLabel('New API key (leave empty to keep the saved key)')).toHaveValue('');
  await expect(page.getByText(goodKey)).toHaveCount(0);

  // Show full key (owner request 2026-12-13): only after the Super Admin's password; Hide puts the short form back.
  await page.getByRole('button', { name: 'Show full key' }).click();
  const ask = page.getByRole('dialog', { name: 'Show the full API key?' });
  await expect(ask.getByRole('button', { name: 'Show key' })).toBeDisabled();
  await ask.getByLabel('Your password').fill('not-my-password');
  await ask.getByRole('button', { name: 'Show key' }).click();
  await expect(ask).toContainText('Password is incorrect.');
  await expect(page.getByTestId('assistant-full-key')).toHaveCount(0);
  await ask.getByLabel('Your password').fill(consoleAdmin.password);
  await ask.getByLabel('Your password').press('Enter');
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Show key' }).click();
  await expect(ask).toBeHidden();
  await expect(page.getByTestId('assistant-full-key')).toHaveText(goodKey);
  await page.getByRole('button', { name: 'Hide key' }).click();
  await expect(page.getByTestId('assistant-full-key')).toHaveCount(0);
  await expect(page.getByTestId('assistant-key-status')).toContainText('AIza…WXYZ');

  // The hotel's assistant now uses the saved key and model.
  await fetch(`${FAKE}/control/reset`, { method: 'POST' });
  const hotel = await browser.newPage();
  await receptionistLogin(hotel);
  await hotel.goto('/ai-assistant');
  await queue({ text: 'Hello from the console key.' });
  await hotel.getByLabel('Message').fill('hello');
  await hotel.getByLabel('Message').press('Enter');
  await expect(hotel.getByText('Hello from the console key.')).toBeVisible();
  const requests = (await (await fetch(`${FAKE}/control/requests`)).json()) as { kind: string; key: string; model: string }[];
  const lastChat = requests.filter((r) => r.kind === 'chat').at(-1)!;
  expect(lastChat.key).toBe(goodKey);
  expect(lastChat.model).toBe('gemini-3.8-flash');
  await hotel.close();

  // Removing the saved key goes back to the server key.
  await page.getByRole('button', { name: 'Remove saved key' }).click();
  await expect(page.getByTestId('assistant-key-status')).toContainText('Key from the server settings (GEMINI_API_KEY)');
  await page.getByLabel('Chat model').selectOption('gemini-3.5-flash-lite');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByLabel('Chat model')).toHaveValue('gemini-3.5-flash-lite');
});
