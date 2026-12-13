// AI Assistant settings set by the Super Admin (owner request 2026-12-12: "add option to set apikey in super admin"): the
// Google Gemini API key (owner request 2026-12-12: "use Google Gemini API instead of other api"), the chat model, and whether voice input and spoken replies are on. Kept in platform_settings under
// "ai_assistant"; the key is encrypted (AES-256-GCM with a key derived from SESSION_SECRET, its own label) and is never
// returned or logged, only its first and last four characters. A key saved here is used instead of the server's
// GEMINI_API_KEY; a key saved before the switch to Gemini (an OpenAI key) is ignored, as are model and voice names Gemini
// does not have;
// without one, the server's environment settings apply. Changes apply within seconds, without a restart.
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ASSISTANT_CHAT_MODELS, ASSISTANT_TTS_VOICES, type AssistantKeyReveal, type AssistantSettingsView, type SaveAssistantSettingsInput } from '@hms/shared';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { verifyPassword } from '../auth/password/argon2id.js';
import type { Env } from '../config/env.validation.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SuperAdminActor } from '../super-admin/super-admin-audit.js';
import { decryptToken, encryptToken } from '../whatsapp/whatsapp-token-crypto.js';

export const ASSISTANT_SETTINGS_KEY = 'ai_assistant';
const KEY_INFO = 'cloudinn:gemini-api-key:v1';
const PROVIDER = 'gemini';
const CACHE_MS = 15_000;
const DEFAULT_TRANSCRIBE_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_TTS_MODEL = 'gemini-3.8-flash-lite-tts';

// What is stored (JSON); every field is optional so older or partial rows still read.
interface Stored {
  /** "gemini" for settings saved since the switch to Gemini; older rows held an OpenAI key and model. */
  provider?: string;
  apiKeyEncrypted?: string | null;
  keyHint?: string | null;
  model?: string;
  voiceInput?: boolean;
  spokenReplies?: boolean;
  voice?: string;
  updatedBy?: string | null;
}

/** The settings the Gemini client uses for a request. */
export interface EffectiveAssistantConfig {
  apiKey: string | null;
  keySource: 'console' | 'server' | 'none';
  baseUrl: string;
  model: string;
  /** Null when voice input is off. */
  transcribeModel: string | null;
  /** Null when spoken replies are off. */
  ttsModel: string | null;
  voice: string;
  timeoutMs: number;
}

/** "AIza…abcd" for a key. */
export function keyHint(key: string): string {
  return `${key.slice(0, 4)}…${key.slice(-4)}`;
}

// Only what was saved for Gemini: an OpenAI key, model or voice saved before the switch would only fail.
function forGemini(stored: Stored): Stored {
  const model = stored.model && (ASSISTANT_CHAT_MODELS as readonly string[]).includes(stored.model) ? stored.model : undefined;
  const voice = stored.voice && (ASSISTANT_TTS_VOICES as readonly string[]).includes(stored.voice) ? stored.voice : undefined;
  const ours = stored.provider === PROVIDER;
  return { ...stored, apiKeyEncrypted: ours ? stored.apiKeyEncrypted : null, keyHint: ours ? stored.keyHint : null, model, voice };
}

@Injectable()
export class AssistantSettingsService {
  private cache: { at: number; row: { value: Stored; updatedAt: Date } | null } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    private readonly audit: AuditLogService,
  ) {}

  private get secret(): string {
    return this.config.get('SESSION_SECRET', { infer: true });
  }

  private async stored(): Promise<{ value: Stored; updatedAt: Date } | null> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return this.cache.row;
    const row = await this.prisma.platformSetting.findUnique({ where: { key: ASSISTANT_SETTINGS_KEY } });
    const value = row && row.value && typeof row.value === 'object' && !Array.isArray(row.value) ? (row.value as Stored) : null;
    const result = row && value ? { value, updatedAt: row.updatedAt } : null;
    this.cache = { at: Date.now(), row: result };
    return result;
  }

  async effective(): Promise<EffectiveAssistantConfig> {
    const stored = forGemini((await this.stored())?.value ?? {});
    const consoleKey = stored.apiKeyEncrypted ? decryptToken(this.secret, stored.apiKeyEncrypted, KEY_INFO) : null;
    const serverKey = this.config.get('GEMINI_API_KEY', { infer: true }) ?? null;
    const apiKey = consoleKey ?? serverKey;
    const envTranscribe = this.config.get('GEMINI_TRANSCRIBE_MODEL', { infer: true });
    const envTts = this.config.get('GEMINI_TTS_MODEL', { infer: true });
    const voiceInput = stored.voiceInput ?? envTranscribe !== 'off';
    const spokenReplies = stored.spokenReplies ?? envTts !== 'off';
    return {
      apiKey,
      keySource: consoleKey ? 'console' : serverKey ? 'server' : 'none',
      baseUrl: this.config.get('GEMINI_BASE_URL', { infer: true }).replace(/\/+$/, ''),
      model: stored.model || this.config.get('GEMINI_MODEL', { infer: true }),
      transcribeModel: voiceInput ? (envTranscribe === 'off' ? DEFAULT_TRANSCRIBE_MODEL : envTranscribe) : null,
      ttsModel: spokenReplies ? (envTts === 'off' ? DEFAULT_TTS_MODEL : envTts) : null,
      voice: stored.voice || this.config.get('GEMINI_TTS_VOICE', { infer: true }),
      timeoutMs: this.config.get('GEMINI_TIMEOUT_SECONDS', { infer: true }) * 1000,
    };
  }

  async view(): Promise<AssistantSettingsView> {
    const row = await this.stored();
    const stored = forGemini(row?.value ?? {});
    const effective = await this.effective();
    const serverKey = this.config.get('GEMINI_API_KEY', { infer: true });
    return {
      configured: effective.apiKey !== null,
      keySource: effective.keySource,
      keyHint: effective.keySource === 'console' ? (stored.keyHint ?? null) : effective.keySource === 'server' && serverKey ? keyHint(serverKey) : null,
      keyUnreadable: Boolean(stored.apiKeyEncrypted) && effective.keySource !== 'console',
      model: effective.model,
      voiceInput: effective.transcribeModel !== null,
      spokenReplies: effective.ttsModel !== null,
      voice: effective.voice,
      updatedAt: row?.updatedAt.toISOString() ?? null,
      updatedBy: stored.updatedBy ?? null,
    };
  }

  // The full key saved in the console, for the Super Admin to see (owner request 2026-12-13 "view full key display here").
  // Only after they re-enter their own password; every showing and every wrong password is audited, never with the key.
  // A key from the server's environment (GEMINI_API_KEY) is not shown: it stays with whoever runs the server.
  async revealKey(password: string, actor: SuperAdminActor): Promise<AssistantKeyReveal> {
    const admin = await this.prisma.superAdmin.findUniqueOrThrow({ where: { id: actor.superAdminId ?? '' } });
    if (!(await verifyPassword(admin.passwordHash, password))) {
      await this.audit.recordSafely({ ...actor, action: 'ai_assistant.key_reveal_refused', entityType: 'AssistantSettings', entityId: null, metadata: { reason: 'wrong_password' } });
      throw new BadRequestException('Password is incorrect.');
    }
    const stored = forGemini((await this.stored())?.value ?? {});
    const apiKey = stored.apiKeyEncrypted ? decryptToken(this.secret, stored.apiKeyEncrypted, KEY_INFO) : null;
    if (!apiKey) throw new NotFoundException('No key is saved here to show.');
    await this.audit.record({ ...actor, action: 'ai_assistant.key_revealed', entityType: 'AssistantSettings', entityId: null, metadata: { keyHint: stored.keyHint ?? null } });
    return { apiKey };
  }

  async save(input: SaveAssistantSettingsInput, actor: SuperAdminActor & { name: string }): Promise<AssistantSettingsView> {
    const { name, ...auditActor } = actor;
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.platformSetting.findUnique({ where: { key: ASSISTANT_SETTINGS_KEY } });
      const saved = (row?.value ?? {}) as Stored;
      const before = forGemini(saved);
      const newKey = input.apiKey?.trim() || null;
      const value: Stored = {
        provider: PROVIDER,
        apiKeyEncrypted: newKey ? encryptToken(this.secret, newKey, KEY_INFO) : input.removeKey ? null : (before.apiKeyEncrypted ?? null),
        keyHint: newKey ? keyHint(newKey) : input.removeKey ? null : (before.keyHint ?? null),
        model: input.model,
        voiceInput: input.voiceInput,
        spokenReplies: input.spokenReplies,
        voice: input.voice,
        updatedBy: name,
      };
      await tx.platformSetting.upsert({ where: { key: ASSISTANT_SETTINGS_KEY }, create: { key: ASSISTANT_SETTINGS_KEY, value: value as Prisma.InputJsonValue }, update: { value: value as Prisma.InputJsonValue } });
      // The key is never written to the audit log: only whether it changed and its first and last four characters.
      await this.audit.record(
        {
          ...auditActor,
          action: 'ai_assistant.settings_updated',
          entityType: 'AssistantSettings',
          entityId: null,
          metadata: {
            key: newKey ? 'replaced' : input.removeKey && before.apiKeyEncrypted ? 'removed' : 'unchanged',
            keyHint: value.keyHint ?? null,
            before: { model: saved.model ?? null, voiceInput: before.voiceInput ?? null, spokenReplies: before.spokenReplies ?? null, voice: saved.voice ?? null },
            after: { model: value.model, voiceInput: value.voiceInput, spokenReplies: value.spokenReplies, voice: value.voice },
          },
        },
        tx,
      );
    });
    this.cache = null;
    return this.view();
  }
}
