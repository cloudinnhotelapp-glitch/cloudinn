// Integration tests for the AI Assistant (owner request 2026-12-12) against the test database, with a local fake Google
// Gemini server scripting the model's replies: the Malayalam booking flow (look up, prepare, confirm → a real reservation
// number from the normal reservation service), nothing is changed before confirmation, a change is done once only,
// cancel and expiry, a change that became impossible fails cleanly, tools offered follow the user's permissions (and a
// tool the user may not use is refused even if the model asks for it), conversations and actions are private to the user,
// business and location, audit entries, voice endpoints, a clean 503 when the AI service fails, and the Super Admin's
// Gemini key settings (saved encrypted, used instead of the server key, never shown or audited, removable).
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type AssistantActionResponse, type AssistantChatResponse, type AssistantConversationDetail, type AssistantKeyTestResult, type AssistantSettingsView, type AssistantStatus, type BusinessRole } from '@hms/shared';
import { todayInTimeZone } from '../src/common/time/location-date.js';
import { addDays } from '../src/reservations/reservation-rules.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { conversationText, functionResults, startFakeGemini, toolNames, type FakeGemini } from './support/fake-gemini.js';
import { createSuperAdmin, createTenant, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const today = todayInTimeZone('Asia/Kolkata');
const d = (offset: number) => addDays(today, offset);

describe('AI Assistant (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let fake: FakeGemini;
  let tenant: TestTenant;
  let other: TestTenant;
  const sessions = {} as Record<BusinessRole, SessionCookies>;
  let otherAdmin: SessionCookies;
  let superAdmin: SessionCookies;
  let superAdminPassword: string;
  // Back to "use the server settings" (the test database is shared with the browser tests).
  const resetSettings = () => prisma.platformSetting.upsert({ where: { key: 'ai_assistant' }, create: { key: 'ai_assistant', value: {} }, update: { value: {} } });

  async function login(t: TestTenant, role: BusinessRole): Promise<SessionCookies> {
    const user = t.users[role];
    const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ role, email: user.email, password: user.password }).expect(200);
    return captureSession(response, SESSION_COOKIES.businessUser);
  }

  function as(who: BusinessRole | SessionCookies) {
    const session = typeof who === 'string' ? sessions[who] : who;
    const server = request(app.getHttpServer());
    return {
      get: (url: string) => server.get(`/api/v1${url}`).set(sessionHeaders(session)),
      post: (url: string, body: object = {}) => server.post(`/api/v1${url}`).set(sessionHeaders(session, true)).send(body),
      put: (url: string, body: object) => server.put(`/api/v1${url}`).set(sessionHeaders(session, true)).send(body),
      delete: (url: string) => server.delete(`/api/v1${url}`).set(sessionHeaders(session, true)),
      upload: (url: string) => server.post(`/api/v1${url}`).set(sessionHeaders(session, true)),
    };
  }

  const chat = async (who: BusinessRole | SessionCookies, message: string, conversationId: string | null = null) => {
    const response = await as(who).post('/assistant/chat', { conversationId, message }).expect(200);
    return response.body as AssistantChatResponse;
  };

  const lastToolOutput = () => functionResults(fake.chats.at(-1)!).at(-1)!.response.result as Record<string, unknown>;

  beforeAll(async () => {
    fake = await startFakeGemini();
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    process.env.GEMINI_BASE_URL = fake.url;
    ({ app, prisma } = await createTestApp());
    tenant = await createTenant(prisma, { roomsPerLocation: 3 });
    other = await createTenant(prisma);
    // The AI Assistant is hidden until the Super Admin allows it for a business (owner decision 2026-12-12).
    await prisma.business.updateMany({ where: { id: { in: [tenant.businessId, other.businessId] } }, data: { enabledFeatures: ['aiAssistant'] } });
    for (const role of ['ADMIN', 'MANAGER', 'RECEPTIONIST'] as const) sessions[role] = await login(tenant, role);
    otherAdmin = await login(other, 'ADMIN');
    const sa = await createSuperAdmin(prisma, false);
    superAdminPassword = sa.password;
    superAdmin = captureSession(await request(app.getHttpServer()).post('/api/v1/super-admin/auth/login').send({ email: sa.email, password: sa.password }).expect(200), SESSION_COOKIES.superAdmin);
    await resetSettings();
  });

  afterAll(async () => {
    await resetSettings();
    await app.close();
    await fake.close();
  });

  it('reports the status and what each role may ask', async () => {
    const admin = (await as('ADMIN').get('/assistant/status').expect(200)).body as AssistantStatus;
    expect(admin).toMatchObject({ available: true, reason: null, transcription: true, speech: true });
    expect(admin.capabilities).toEqual(expect.arrayContaining(['availability', 'reservationChanges', 'cancel', 'checkInOut', 'bills', 'summary']));
    const receptionist = (await as('RECEPTIONIST').get('/assistant/status').expect(200)).body as AssistantStatus;
    expect(receptionist.capabilities).toContain('reservationChanges');
    expect(receptionist.capabilities).not.toContain('cancel');
  });

  it('books a room from a Malayalam request only after confirmation, once, with the real reservation number', async () => {
    const phone = `98470${Math.floor(10000 + Math.random() * 89999)}`;
    const message = `Tini എന്ന guest ന് Room Number 101 book ചെയ്യണം, ${d(1)} മുതൽ ${d(3)} വരെ, phone ${phone}`;
    fake.queue(
      { tool: 'check_availability', args: { check_in_date: d(1), check_out_date: d(3), room_number: '101' } },
      { tool: 'prepare_create_reservation', args: { guest_name: 'Tini', guest_phone: phone, room_numbers: ['101'], check_in_date: d(1), check_out_date: d(3), adults: 1 } },
      { text: 'Room 101 ഒഴിവുണ്ട്. വിവരങ്ങൾ പരിശോധിച്ച് Confirm അമർത്തുക.' },
    );
    const reply = await chat('RECEPTIONIST', message);
    const [userMessage, answer] = reply.messages;
    expect(userMessage).toMatchObject({ role: 'user', text: message });
    expect(answer).toMatchObject({ role: 'assistant', text: 'Room 101 ഒഴിവുണ്ട്. വിവരങ്ങൾ പരിശോധിച്ച് Confirm അമർത്തുക.' });
    expect(answer!.sources).toEqual(expect.arrayContaining(['availability', 'reservationChanges']));
    const action = answer!.action!;
    expect(action).toMatchObject({ kind: 'CREATE_RESERVATION', status: 'PENDING', result: null });
    expect(action.details.map((detail) => detail.value).join(' ')).toContain('Tini');

    // The model saw real availability (from the reservation service) and the system prompt with today's date.
    const firstCall = fake.chats.at(-3)!;
    expect(firstCall.systemInstruction!.parts[0]!.text).toContain(`Today at the hotel is ${today}`);
    expect(toolNames(firstCall)).toContain('prepare_create_reservation');
    expect(toolNames(firstCall)).not.toContain('prepare_cancel_reservation');
    expect(firstCall.toolConfig).toEqual({ functionCallingConfig: { mode: 'AUTO' } });
    // Only the schema keywords Gemini accepts are sent.
    expect(JSON.stringify(firstCall.tools)).not.toContain('additionalProperties');
    // The function result answers the call by its id; the model's call went back with its thought signature (the fake
    // refuses it otherwise, as Gemini does).
    const availability = functionResults(fake.chats.at(-2)!).at(-1)!;
    expect(availability).toMatchObject({ id: expect.stringMatching(/^call_\d+$/), name: 'check_availability' });
    expect(fake.chats.at(-2)!.contents.find((c) => c.role === 'model')!.parts[0]).toMatchObject({ functionCall: { name: 'check_availability', id: availability.id }, thoughtSignature: expect.stringMatching(/^sig-/) });
    const availabilityOutput = availability.response.result as { requestedRoom: { roomNumber: string; available: boolean } };
    expect(availabilityOutput.requestedRoom).toMatchObject({ roomNumber: '101', available: true });

    // Nothing is booked before confirmation.
    const roomId = tenant.locations[0]!.roomIds[0]!;
    expect(await prisma.reservationRoom.count({ where: { roomId, reservation: { businessId: tenant.businessId } } })).toBe(0);
    // Another user of the same business cannot confirm it.
    await as('MANAGER').post(`/assistant/actions/${action.id}/confirm`).expect(404);

    const confirmed = (await as('RECEPTIONIST').post(`/assistant/actions/${action.id}/confirm`).expect(200)).body as AssistantActionResponse;
    expect(confirmed.action.status).toBe('CONFIRMED');
    const reservation = await prisma.reservation.findFirstOrThrow({ where: { businessId: tenant.businessId, rooms: { some: { roomId } } }, include: { guest: true } });
    expect(confirmed.action.result).toEqual({ text: `Reservation ${reservation.reservationNumber} created (CONFIRMED).`, reference: reservation.reservationNumber, link: `/reservations/${reservation.id}` });
    expect(confirmed.message.text).toContain('പൂർത്തിയായി');
    expect(confirmed.message.text).toContain(reservation.reservationNumber);
    expect(reservation.guest.fullName).toBe('Tini');
    expect(reservation.createdByUserId).toBe(tenant.users.RECEPTIONIST.id);

    // Once only.
    const again = await as('RECEPTIONIST').post(`/assistant/actions/${action.id}/confirm`).expect(409);
    expect(again.body.message).toBe('This change is already done.');
    expect(await prisma.reservation.count({ where: { businessId: tenant.businessId, rooms: { some: { roomId } } } })).toBe(1);

    // The conversation keeps the history, with the action's result.
    const detail = (await as('RECEPTIONIST').get(`/assistant/conversations/${reply.conversation.id}`).expect(200)).body as AssistantConversationDetail;
    expect(detail.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'assistant']);
    expect(detail.messages[1]!.action).toMatchObject({ status: 'CONFIRMED', result: { reference: reservation.reservationNumber } });
    const list = (await as('RECEPTIONIST').get('/assistant/conversations').expect(200)).body as { id: string }[];
    expect(list.map((c) => c.id)).toContain(reply.conversation.id);

    // The next turn tells the model what happened (so it never claims something that did not happen).
    fake.queue({ text: 'ok' });
    await chat('RECEPTIONIST', 'thanks', reply.conversation.id);
    const next = fake.chats.at(-1)!;
    expect(conversationText(next)).toContain(`status CONFIRMED; result: Reservation ${reservation.reservationNumber} created`);
    // Turns alternate (the answer and the confirmation result are one model turn), starting with the user.
    expect(next.contents.map((c) => c.role)).toEqual(['user', 'model', 'user']);

    // Audit: the proposal, the confirmation, and the reservation itself by the same user.
    const audit = await prisma.auditLog.findMany({ where: { businessId: tenant.businessId, OR: [{ entityId: action.id }, { entityId: reservation.id }] }, orderBy: { createdAt: 'asc' } });
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(['ai_assistant.action_prepared', 'ai_assistant.action_confirmed', 'reservation.created']));
    expect(audit.every((a) => a.businessUserId === tenant.users.RECEPTIONIST.id)).toBe(true);
  });

  it('cancels a prepared change without doing it, and refuses an expired one', async () => {
    fake.queue({ tool: 'prepare_create_reservation', args: { guest_id: tenant.guestId, room_numbers: ['102'], check_in_date: d(5), check_out_date: d(6) } }, { text: 'Please confirm.' });
    const first = (await chat('ADMIN', 'Book room 102 for the guest')).messages[1]!.action!;
    const cancelled = (await as('ADMIN').post(`/assistant/actions/${first.id}/cancel`).expect(200)).body as AssistantActionResponse;
    expect(cancelled.action.status).toBe('CANCELLED');
    expect(cancelled.message.text).toBe('Okay, cancelled. Nothing was changed.');
    await as('ADMIN').post(`/assistant/actions/${first.id}/confirm`).expect(409);

    fake.queue({ tool: 'prepare_create_reservation', args: { guest_id: tenant.guestId, room_numbers: ['102'], check_in_date: d(5), check_out_date: d(6) } }, { text: 'Please confirm.' });
    const second = (await chat('ADMIN', 'Book room 102 again')).messages[1]!.action!;
    await prisma.assistantAction.update({ where: { id: second.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const expired = await as('ADMIN').post(`/assistant/actions/${second.id}/confirm`).expect(409);
    expect(expired.body.message).toBe('This change has expired. Ask the assistant again.');
    expect((await prisma.assistantAction.findUniqueOrThrow({ where: { id: second.id } })).status).toBe('EXPIRED');
    expect(await prisma.reservation.count({ where: { businessId: tenant.businessId, rooms: { some: { roomId: tenant.locations[0]!.roomIds[1]! } } } })).toBe(0);
    const audit = await prisma.auditLog.findFirst({ where: { entityId: first.id, action: 'ai_assistant.action_cancelled' } });
    expect(audit).not.toBeNull();
  });

  it('a newer proposal replaces the older one, and a change that became impossible fails cleanly', async () => {
    fake.queue({ tool: 'prepare_create_reservation', args: { guest_id: tenant.guestId, room_numbers: ['103'], check_in_date: d(8), check_out_date: d(9) } }, { text: 'Confirm?' });
    const reply = await chat('MANAGER', 'Book 103');
    const older = reply.messages[1]!.action!;
    fake.queue({ tool: 'prepare_create_reservation', args: { guest_id: tenant.guestId, room_numbers: ['103'], check_in_date: d(8), check_out_date: d(10) } }, { text: 'Confirm?' });
    const newer = (await chat('MANAGER', 'make it two nights', reply.conversation.id)).messages[1]!.action!;
    expect((await prisma.assistantAction.findUniqueOrThrow({ where: { id: older.id } })).status).toBe('EXPIRED');
    await as('MANAGER').post(`/assistant/actions/${older.id}/confirm`).expect(409);

    // Someone books room 103 at the desk in the meantime: confirming fails with the reservation service's reason.
    await as('ADMIN').post('/reservations', { guestId: tenant.guestId, checkInDate: d(8), checkOutDate: d(9), adults: 1, rooms: [{ roomId: tenant.locations[0]!.roomIds[2]! }] }).expect(201);
    const failed = (await as('MANAGER').post(`/assistant/actions/${newer.id}/confirm`).expect(200)).body as AssistantActionResponse;
    expect(failed.action.status).toBe('FAILED');
    expect(failed.action.error).toBeTruthy();
    expect(failed.message.text).toContain('Could not complete');
    expect(await prisma.reservation.count({ where: { businessId: tenant.businessId, rooms: { some: { roomId: tenant.locations[0]!.roomIds[2]! } } } })).toBe(1);
    expect(await prisma.auditLog.findFirst({ where: { entityId: newer.id, action: 'ai_assistant.action_failed' } })).not.toBeNull();
  });

  it('never invents: an unavailable room is reported, and a tool the user may not use is refused', async () => {
    fake.queue({ tool: 'prepare_create_reservation', args: { guest_id: tenant.guestId, room_numbers: ['101'], check_in_date: d(1), check_out_date: d(2) } }, { text: 'Room 101 is taken.' });
    const taken = await chat('ADMIN', 'Book 101 tomorrow');
    expect(taken.messages[1]!.action).toBeNull();
    expect(String(lastToolOutput().error)).toContain('Room 101 is not available');

    fake.queue({ tool: 'prepare_cancel_reservation', args: { reservation_number: 'X', reason: 'test' } }, { text: 'You cannot cancel.' });
    const refused = await chat('RECEPTIONIST', 'cancel a booking');
    expect(refused.messages[1]!.action).toBeNull();
    expect(lastToolOutput()).toEqual({ error: 'You do not have permission for this. Ask your Admin.' });
  });

  it('asks Gemini to think little (quick answers), and asks again without it if the model refuses', async () => {
    fake.queue({ text: 'quick' });
    await chat('ADMIN', 'hello');
    expect(fake.chats.at(-1)!.generationConfig).toMatchObject({ thinkingConfig: { thinkingLevel: 'LOW' } });
    await as('RECEPTIONIST').upload('/assistant/transcribe').attach('audio', Buffer.from('fake-webm-audio'), { filename: 'speech.webm', contentType: 'audio/webm' }).expect(200);
    expect(fake.requests.at(-1)!.generationConfig).toMatchObject({ thinkingConfig: { thinkingLevel: 'MINIMAL' } });
    fake.refuseThinking = true;
    try {
      fake.queue({ text: 'still answers' });
      expect((await chat('ADMIN', 'hello again')).messages[1]!.text).toBe('still answers');
      expect(fake.requests.at(-2)!.generationConfig).toHaveProperty('thinkingConfig');
      expect(fake.requests.at(-1)!.generationConfig).not.toHaveProperty('thinkingConfig');
    } finally {
      fake.refuseThinking = false;
    }
  });

  it('makes the model answer in words after five rounds of tool calls', async () => {
    const lookup = { tool: 'room_status', args: {} };
    fake.queue(lookup, lookup, lookup, lookup, lookup, lookup);
    const reply = await chat('ADMIN', 'room status please');
    const rounds = fake.chats.slice(-6);
    expect(rounds.map((r) => r.toolConfig?.functionCallingConfig?.mode)).toEqual(['AUTO', 'AUTO', 'AUTO', 'AUTO', 'AUTO', 'NONE']);
    expect(functionResults(rounds.at(-1)!)).toHaveLength(5);
    expect(reply.messages[1]!.text).toBe('Done.');
  });

  it('offers only the tools the user has permissions for, and needs assistant.use', async () => {
    const user = tenant.users.RECEPTIONIST;
    await prisma.businessUser.update({ where: { id: user.id }, data: { removedPermissions: ['reservations.manage', 'billing.manage'] } });
    fake.queue({ text: 'hello' });
    await chat('RECEPTIONIST', 'hi');
    const names = toolNames(fake.chats.at(-1)!);
    expect(names).not.toContain('check_availability');
    expect(names).not.toContain('prepare_create_reservation');
    expect(names).not.toContain('bills_and_pending_payments');
    expect(names).toContain('room_status');

    await prisma.businessUser.update({ where: { id: user.id }, data: { removedPermissions: ['assistant.use'] } });
    await as('RECEPTIONIST').get('/assistant/status').expect(403);
    await as('RECEPTIONIST').post('/assistant/chat', { message: 'hi' }).expect(403);
    await prisma.businessUser.update({ where: { id: user.id }, data: { removedPermissions: [] } });
  });

  it('is hidden from a business until the Super Admin allows it', async () => {
    const hidden = await createTenant(prisma);
    const admin = await login(hidden, 'ADMIN');
    const me = (await request(app.getHttpServer()).get('/api/v1/auth/me').set(sessionHeaders(admin)).expect(200)).body as { user: { permissions: string[] } };
    expect(me.user.permissions).toContain('reports.view');
    expect(me.user.permissions).not.toContain('assistant.use');
    await request(app.getHttpServer()).get('/api/v1/assistant/status').set(sessionHeaders(admin)).expect(403);
    await prisma.business.update({ where: { id: hidden.businessId }, data: { enabledFeatures: ['aiAssistant'] } });
    await request(app.getHttpServer()).get('/api/v1/assistant/status').set(sessionHeaders(admin)).expect(200);
  });

  it('keeps conversations and actions private to the user and business', async () => {
    fake.queue({ tool: 'prepare_create_reservation', args: { guest_id: tenant.guestId, room_numbers: ['102'], check_in_date: d(12), check_out_date: d(13) } }, { text: 'Confirm?' });
    const reply = await chat('ADMIN', 'Book 102');
    const action = reply.messages[1]!.action!;
    await as(otherAdmin).get(`/assistant/conversations/${reply.conversation.id}`).expect(404);
    await as(otherAdmin).post(`/assistant/actions/${action.id}/confirm`).expect(404);
    await as(otherAdmin).post(`/assistant/actions/${action.id}/cancel`).expect(404);
    await as(otherAdmin).post('/assistant/chat', { conversationId: reply.conversation.id, message: 'hi' }).expect(404);
    await as('MANAGER').get(`/assistant/conversations/${reply.conversation.id}`).expect(404);
    expect(((await as(otherAdmin).get('/assistant/conversations').expect(200)).body as { id: string }[]).map((c) => c.id)).not.toContain(reply.conversation.id);

    // Removing the conversation cancels its pending change.
    await as('ADMIN').delete(`/assistant/conversations/${reply.conversation.id}`).expect(204);
    await as('ADMIN').get(`/assistant/conversations/${reply.conversation.id}`).expect(404);
    expect((await prisma.assistantAction.findUniqueOrThrow({ where: { id: action.id } })).status).toBe('CANCELLED');
    await as('ADMIN').post(`/assistant/actions/${action.id}/confirm`).expect(404);
  });

  it('validates messages and returns a clean 503 when the AI service fails', async () => {
    await as('ADMIN').post('/assistant/chat', { message: '   ' }).expect(400);
    await as('ADMIN').post('/assistant/chat', { message: 'x'.repeat(1001) }).expect(400);
    await as('ADMIN').post('/assistant/chat', { message: 'hi', conversationId: 'not-a-uuid' }).expect(400);
    fake.failNext(500);
    const failed = await as('ADMIN').post('/assistant/chat', { message: 'hi' }).expect(503);
    expect(failed.body.message).toBe('The AI service is not available right now. Please try again in a moment.');
    // Gemini's quota or rate limit gets its own message.
    fake.failNext(429, 'RESOURCE_EXHAUSTED');
    expect((await as('ADMIN').post('/assistant/chat', { message: 'hi' }).expect(503)).body.message).toBe('The AI Assistant has reached its usage limit for now. Please try again in a minute; if this keeps happening, ask your CloudMyHotel administrator.');
  });

  it('replies and speaks in the language chosen on the page', async () => {
    fake.queue({ text: 'Room 101 is free.' });
    await as('ADMIN').post('/assistant/chat', { message: 'നാളെ room ഉണ്ടോ', language: 'en' }).expect(200);
    expect(fake.chats.at(-1)!.systemInstruction!.parts[0]!.text).toContain('The user chose English. Always reply in simple English');
    fake.queue({ text: 'ശരി' });
    await as('ADMIN').post('/assistant/chat', { message: 'is room free', language: 'ml' }).expect(200);
    expect(fake.chats.at(-1)!.systemInstruction!.parts[0]!.text).toContain('Always reply in Malayalam script');
    await as('ADMIN').post('/assistant/chat', { message: 'hi', language: 'fr' }).expect(400);
    await as('ADMIN').post('/assistant/speech', { text: 'Room 101 ഒഴിവുണ്ട്', language: 'ml' }).expect(200);
    expect(fake.requests.at(-1)!.generationConfig).toMatchObject({ speechConfig: { languageCode: 'ml-IN' } });
    expect(String(fake.requests.at(-1)!.contents[0]!.parts[0]!.text)).toMatch(/^Say in Malayalam/);
    await as('ADMIN').post('/assistant/speech', { text: 'Room 101 is free', language: 'en' }).expect(200);
    expect(fake.requests.at(-1)!.generationConfig).toMatchObject({ speechConfig: { languageCode: 'en-IN' } });
  });

  it('turns speech into text and replies into audio', async () => {
    const heard = await as('RECEPTIONIST').upload('/assistant/transcribe').field('language', 'ml').attach('audio', Buffer.from('fake-webm-audio'), { filename: 'speech.webm', contentType: 'audio/webm' }).expect(200);
    expect(heard.body).toEqual({ text: 'നാളെ ഫ്രീ റൂം ഉണ്ടോ' });
    // The audio goes to Gemini inline, with its type and the Malayalam hint.
    const sent = fake.requests.at(-1)!.contents[0]!.parts;
    expect(sent[1]).toEqual({ inlineData: { mimeType: 'audio/webm', data: Buffer.from('fake-webm-audio').toString('base64') } });
    expect(String(sent[0]!.text)).toContain('Malayalam script');
    expect(String(sent[0]!.text)).toContain('reply with exactly NO_SPEECH');
    // Background noise gives no text, so nothing is sent.
    const noise = await as('RECEPTIONIST').upload('/assistant/transcribe').attach('audio', Buffer.from('fake-noise-audio'), { filename: 'speech.webm', contentType: 'audio/webm' }).expect(200);
    expect(noise.body).toEqual({ text: '' });
    await as('RECEPTIONIST').upload('/assistant/transcribe').attach('audio', Buffer.from('%PDF-1.4'), { filename: 'x.pdf', contentType: 'application/pdf' }).expect(400);
    const spoken = await as('RECEPTIONIST').post('/assistant/speech', { text: 'Room 101 ഒഴിവുണ്ട്' }).buffer(true).parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    }).expect(200);
    // Gemini's raw speech audio is returned as a WAV file the browser can play.
    expect(spoken.headers['content-type']).toBe('audio/wav');
    const wav = spoken.body as Buffer;
    expect(wav.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(wav.length).toBe(44 + 480);
    expect(fake.requests.at(-1)).toMatchObject({ model: 'gemini-3.8-flash-lite-tts', generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } } } });
  });

  it('lets the Super Admin set the Gemini key, used instead of the server key and never shown', async () => {
    const consoleKey = 'AIzaTestConsoleKey0123456789abcdefWXYZ';
    const settingsUrl = '/super-admin/ai-assistant/settings';
    const before = (await as(superAdmin).get(settingsUrl).expect(200)).body as AssistantSettingsView;
    expect(before).toMatchObject({ configured: true, keySource: 'server', keyHint: 'test…-key', keyUnreadable: false, model: 'gemini-3.5-flash-lite', voiceInput: true, spokenReplies: true, voice: 'Kore' });
    await as('ADMIN').get(settingsUrl).expect(401);
    // The full key is shown only for a key saved here, after the Super Admin's password (owner request 2026-12-13): the
    // server's own key is never shown, and a business user cannot ask.
    expect((await as(superAdmin).post(`${settingsUrl}/reveal-key`, { password: superAdminPassword }).expect(404)).body.message).toBe('No key is saved here to show.');
    await as('ADMIN').post(`${settingsUrl}/reveal-key`, { password: superAdminPassword }).expect(401);

    // Checks: a malformed key, a key Google refuses, and a good one.
    const malformed = await as(superAdmin).put(settingsUrl, { apiKey: 'abc', model: 'gemini-3.8-flash', voiceInput: true, spokenReplies: true, voice: 'Kore' }).expect(400);
    expect(malformed.body.message).toEqual(['This does not look like a Gemini API key. Copy it from aistudio.google.com/apikey.']);
    await as(superAdmin).put(settingsUrl, { model: 'gpt-4o', voiceInput: true, spokenReplies: true, voice: 'Kore' }).expect(400);
    await as(superAdmin).put(settingsUrl, { model: 'gemini-3.8-flash', voiceInput: true, spokenReplies: true, voice: 'nova' }).expect(400);
    const refused = (await as(superAdmin).post(`${settingsUrl}/test`, { apiKey: 'AIzaWrongKey0123456789abcdefghijklmnop' }).expect(200)).body as AssistantKeyTestResult;
    expect(refused).toEqual({ ok: false, message: 'Google did not accept this key. Copy it again from aistudio.google.com/apikey.' });
    // The newer AI Studio key form ("AQ." with dots) passes the format check, and a line break copied with it is removed.
    const newForm = 'AQ.Ab8RN6Ltest-new-form_key.0123456789abcdefghijklmnopqrstu';
    fake.validKeys.add(newForm);
    expect((await as(superAdmin).post(`${settingsUrl}/test`, { apiKey: ` ${newForm}\n` }).expect(200)).body).toMatchObject({ ok: true });
    expect(fake.keys.at(-1)).toBe(newForm);
    fake.validKeys.add(consoleKey);
    expect((await as(superAdmin).post(`${settingsUrl}/test`, { apiKey: consoleKey }).expect(200)).body).toEqual({ ok: true, message: 'Google Gemini accepted the key and gemini-3.5-flash-lite answered.' });
    // The test asks the chosen model for a tiny answer, so a key that cannot answer is caught.
    expect(fake.requests.at(-1)).toMatchObject({ model: 'gemini-3.5-flash-lite', generationConfig: { maxOutputTokens: 16 } });
    expect(fake.keys.at(-1)).toBe(consoleKey);
    fake.failNext(429, 'RESOURCE_EXHAUSTED');
    const noQuota = (await as(superAdmin).post(`${settingsUrl}/test`, { apiKey: consoleKey }).expect(200)).body as AssistantKeyTestResult;
    expect(noQuota).toEqual({ ok: false, message: 'The key is valid, but its Gemini quota is used up or the rate limit was reached. Wait a minute and test again; if it keeps happening, turn on billing for the key\'s project in Google AI Studio.' });

    const saved = (await as(superAdmin).put(settingsUrl, { apiKey: consoleKey, model: 'gemini-3.8-flash', voiceInput: false, spokenReplies: true, voice: 'Puck' }).expect(200)).body as AssistantSettingsView;
    expect(saved).toMatchObject({ configured: true, keySource: 'console', keyHint: 'AIza…WXYZ', model: 'gemini-3.8-flash', voiceInput: false, spokenReplies: true, voice: 'Puck', updatedBy: 'Test Super Admin' });
    expect(JSON.stringify(saved)).not.toContain(consoleKey);
    const row = await prisma.platformSetting.findUniqueOrThrow({ where: { key: 'ai_assistant' } });
    expect(JSON.stringify(row.value)).not.toContain(consoleKey);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'ai_assistant.settings_updated' }, orderBy: { createdAt: 'desc' } });
    expect(audit.metadata).toMatchObject({ key: 'replaced', keyHint: 'AIza…WXYZ', after: { model: 'gemini-3.8-flash', voiceInput: false } });
    expect(JSON.stringify(audit.metadata)).not.toContain(consoleKey);

    // Showing the full key: refused without the right password (audited), then shown and audited without the key itself.
    await as(superAdmin).post(`${settingsUrl}/reveal-key`, {}).expect(400);
    expect((await as(superAdmin).post(`${settingsUrl}/reveal-key`, { password: 'wrong-password' }).expect(400)).body.message).toBe('Password is incorrect.');
    expect(await prisma.auditLog.findFirst({ where: { action: 'ai_assistant.key_reveal_refused' }, orderBy: { createdAt: 'desc' } })).toMatchObject({ metadata: { reason: 'wrong_password' } });
    expect((await as(superAdmin).post(`${settingsUrl}/reveal-key`, { password: superAdminPassword }).expect(200)).body).toEqual({ apiKey: consoleKey });
    const shown = await prisma.auditLog.findFirstOrThrow({ where: { action: 'ai_assistant.key_revealed' }, orderBy: { createdAt: 'desc' } });
    expect(shown.metadata).toEqual({ keyHint: 'AIza…WXYZ' });
    expect(JSON.stringify(shown)).not.toContain(consoleKey);

    // The hotel's assistant now uses the saved key and model, with voice input off.
    fake.queue({ text: 'hello' });
    await chat('ADMIN', 'hi');
    expect(fake.keys.at(-1)).toBe(consoleKey);
    expect(fake.chats.at(-1)!.model).toBe('gemini-3.8-flash');
    expect(((await as('ADMIN').get('/assistant/status').expect(200)).body as AssistantStatus).transcription).toBe(false);
    await as('ADMIN').upload('/assistant/transcribe').attach('audio', Buffer.from('x'), { filename: 's.webm', contentType: 'audio/webm' }).expect(503);
    // Testing without a key checks the key in use.
    expect((await as(superAdmin).post(`${settingsUrl}/test`, {}).expect(200)).body).toMatchObject({ ok: true });

    // Saving without a key keeps it; removing it goes back to the server key.
    const kept = (await as(superAdmin).put(settingsUrl, { apiKey: '', model: 'gemini-3.5-flash-lite', voiceInput: true, spokenReplies: true, voice: 'Kore' }).expect(200)).body as AssistantSettingsView;
    expect(kept).toMatchObject({ keySource: 'console', keyHint: 'AIza…WXYZ', model: 'gemini-3.5-flash-lite' });
    const removed = (await as(superAdmin).put(settingsUrl, { removeKey: true, model: 'gemini-3.5-flash-lite', voiceInput: true, spokenReplies: true, voice: 'Kore' }).expect(200)).body as AssistantSettingsView;
    expect(removed).toMatchObject({ keySource: 'server', keyHint: 'test…-key' });
    await as(superAdmin).post(`${settingsUrl}/reveal-key`, { password: superAdminPassword }).expect(404);
    fake.queue({ text: 'hello again' });
    await chat('ADMIN', 'hi again');
    expect(fake.keys.at(-1)).toBe('test-gemini-key');
  });
});
