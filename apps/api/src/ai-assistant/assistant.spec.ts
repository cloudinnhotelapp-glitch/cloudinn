// Unit tests for the AI Assistant's pure parts (owner request 2026-12-12): Malayalam detection, the system prompt rules,
// which tools each role is offered, error text for the model, the "not set up" answer when no key is configured, and the
// Super Admin key settings (saved key first, never shown, unreadable key falls back to the server key), and the Gemini
// request details (schema cleaning, WAV for raw speech audio, settings saved for OpenAI ignored).
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { AuditLogService } from '../audit-logs/audit-log.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { encryptToken } from '../whatsapp/whatsapp-token-crypto.js';
import { AssistantSettingsService, keyHint } from './assistant-settings.service.js';
import { rolePermissions } from '@hms/shared';
import type { Env } from '../config/env.validation.js';
import { AssistantToolsService, problemText, ToolProblem } from './assistant-tools.service.js';
import { isMalayalam, systemPrompt } from './assistant.service.js';
import { GeminiClient, geminiSchema, pcmToWav } from './gemini.client.js';

const SECRET = 'unit-test-session-secret-0123456789abcdef';
// Settings over a fake platform_settings row and fake server environment.
function settingsWith(env: Partial<Record<keyof Env, unknown>>, stored: object | null): AssistantSettingsService {
  const values: Record<string, unknown> = { SESSION_SECRET: SECRET, GEMINI_BASE_URL: 'https://generativelanguage.googleapis.com/v1beta', GEMINI_MODEL: 'gemini-3.5-flash-lite', GEMINI_TRANSCRIBE_MODEL: 'gemini-3.5-flash-lite', GEMINI_TTS_MODEL: 'gemini-3.8-flash-lite-tts', GEMINI_TTS_VOICE: 'Kore', GEMINI_TIMEOUT_SECONDS: 60, ...env };
  const config = { get: (key: string) => values[key] } as unknown as ConfigService<Env, true>;
  const prisma = { platformSetting: { findUnique: async () => (stored ? { key: 'ai_assistant', value: stored, updatedAt: new Date() } : null) } } as unknown as PrismaService;
  return new AssistantSettingsService(prisma, config, {} as AuditLogService);
}

const tools = new AssistantToolsService(...(Array.from({ length: 9 }, () => ({})) as ConstructorParameters<typeof AssistantToolsService>));
const names = (permissions: Parameters<AssistantToolsService['definitions']>[0]) => tools.definitions(permissions).map((t) => t.name);

describe('AI Assistant', () => {
  it('detects Malayalam script (Manglish is not Malayalam script)', () => {
    expect(isMalayalam('Room 105 book ചെയ്യണം')).toBe(true);
    expect(isMalayalam('naale room free undo')).toBe(false);
  });

  it('builds a prompt with the date, language rule, no-invention rule and confirmation rule', () => {
    const prompt = systemPrompt({ businessName: 'Sea View', locationName: 'Kochi', today: '2026-12-12', tomorrow: '2026-12-13', timezone: 'Asia/Kolkata', currency: 'INR', userName: 'Anu', role: 'RECEPTIONIST', capabilities: ['availability'] });
    expect(prompt).toContain('Today at the hotel is 2026-12-12 (tomorrow 2026-12-13)');
    expect(prompt).toContain('Reply in the language and script');
    expect(prompt).toContain('Never invent or guess room availability, booking numbers');
    expect(prompt).toContain('press Confirm');
    expect(prompt).toContain('What this user may use: availability.');
    // The language chosen on the page decides the reply language.
    expect(systemPrompt({ businessName: 'S', locationName: 'K', today: '2026-12-12', tomorrow: '2026-12-13', timezone: 'Asia/Kolkata', currency: 'INR', userName: 'A', role: 'ADMIN', capabilities: [], language: 'ml' })).toContain('Always reply in Malayalam script');
    expect(systemPrompt({ businessName: 'S', locationName: 'K', today: '2026-12-12', tomorrow: '2026-12-13', timezone: 'Asia/Kolkata', currency: 'INR', userName: 'A', role: 'ADMIN', capabilities: [], language: 'en' })).toContain('Always reply in simple English');
  });

  it('offers each role only the tools its permissions allow', () => {
    const admin = names(rolePermissions('ADMIN'));
    const receptionist = names(rolePermissions('RECEPTIONIST'));
    expect(admin).toEqual(expect.arrayContaining(['check_availability', 'prepare_create_reservation', 'prepare_cancel_reservation', 'prepare_check_out', 'occupancy_revenue_summary']));
    expect(receptionist).toContain('prepare_create_reservation');
    expect(receptionist).not.toContain('prepare_cancel_reservation');
    expect(names(['assistant.use'])).toEqual([]);
    expect(tools.capabilities(['assistant.use', 'roomStatus.view'])).toEqual(['roomStatus']);
  });

  it('explains problems in words the model can pass on, without internal details', () => {
    expect(problemText(new ToolProblem('Ask for the dates.'))).toBe('Ask for the dates.');
    expect(problemText(new BadRequestException(['checkInDate must be a date', 'adults must be at least 1']))).toBe('checkInDate must be a date adults must be at least 1');
    expect(problemText(new Error('connection string leaked'))).toBe('Something went wrong.');
  });

  it('says the assistant is not set up when no key is configured', async () => {
    const client = new GeminiClient(settingsWith({ GEMINI_API_KEY: undefined }, null));
    expect(await client.availability()).toEqual({ configured: false, transcription: false, speech: false });
    await expect(client.chat('system', [{ role: 'user', parts: [{ text: 'hi' }] }], [])).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('uses the key saved by the Super Admin before the server key, and never shows it', async () => {
    const consoleKey = 'AIzaConsole0123456789abcdefghijklmnWXYZ';
    const settings = settingsWith({ GEMINI_API_KEY: 'AIzaServer00000000000000000000000000AAAA' }, { provider: 'gemini', apiKeyEncrypted: encryptToken(SECRET, consoleKey, 'cloudinn:gemini-api-key:v1'), keyHint: keyHint(consoleKey), model: 'gemini-3.8-flash', voiceInput: false, spokenReplies: true, voice: 'Puck' });
    const effective = await settings.effective();
    expect(effective).toMatchObject({ apiKey: consoleKey, keySource: 'console', model: 'gemini-3.8-flash', transcribeModel: null, ttsModel: 'gemini-3.8-flash-lite-tts', voice: 'Puck' });
    const view = await settings.view();
    expect(view).toMatchObject({ configured: true, keySource: 'console', keyHint: 'AIza…WXYZ', keyUnreadable: false, voiceInput: false, spokenReplies: true });
    expect(JSON.stringify(view)).not.toContain(consoleKey);
  });

  it('falls back to the server key when the saved key cannot be read (SESSION_SECRET changed)', async () => {
    const stored = { provider: 'gemini', apiKeyEncrypted: encryptToken('another-secret-'.repeat(4), 'AIzaOld0123456789abcdefghijklmnopqrijkl', 'cloudinn:gemini-api-key:v1'), keyHint: 'AIza…ijkl' };
    const view = await settingsWith({ GEMINI_API_KEY: 'AIzaServer00000000000000000000000000AAAA' }, stored).view();
    expect(view).toMatchObject({ configured: true, keySource: 'server', keyHint: 'AIza…AAAA', keyUnreadable: true });
    expect(await settingsWith({ GEMINI_API_KEY: undefined }, stored).view()).toMatchObject({ configured: false, keySource: 'none', keyUnreadable: true });
  });

  it('ignores an OpenAI key, model and voice saved before the switch to Gemini', async () => {
    const stored = { apiKeyEncrypted: encryptToken(SECRET, 'sk-openai-0123456789abcdefghij-WXYZ', 'cloudinn:openai-api-key:v1'), keyHint: 'sk-…WXYZ', model: 'gpt-4o', voiceInput: true, spokenReplies: true, voice: 'coral' };
    const settings = settingsWith({ GEMINI_API_KEY: undefined }, stored);
    expect(await settings.effective()).toMatchObject({ apiKey: null, keySource: 'none', model: 'gemini-3.5-flash-lite', voice: 'Kore' });
    expect(await settings.view()).toMatchObject({ configured: false, keySource: 'none', keyHint: null, keyUnreadable: false });
  });

  it('sends Gemini only the schema keywords it accepts, and plays raw speech audio as WAV', () => {
    const schema = { type: 'object', additionalProperties: false, properties: { date: { type: 'string', format: 'date', description: 'Day' }, rooms: { type: 'array', minItems: 1, items: { type: 'string', enum: ['A', 'B'] } } }, required: ['date'] };
    expect(geminiSchema(schema)).toEqual({ type: 'object', properties: { date: { type: 'string', description: 'Day' }, rooms: { type: 'array', items: { type: 'string', enum: ['A', 'B'] } } }, required: ['date'] });
    const wav = pcmToWav(Buffer.alloc(480), 24_000);
    expect(wav.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(wav.subarray(8, 12).toString('ascii')).toBe('WAVE');
    expect(wav.readUInt32LE(24)).toBe(24_000);
    expect(wav.readUInt32LE(40)).toBe(480);
    expect(wav.length).toBe(524);
  });
});
