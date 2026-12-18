// Minimal Google Gemini client for the AI Assistant (owner request 2026-12-12: "use Google Gemini API instead of other
// api"): chat with function calling, speech to text, and text to speech, all through generateContent over plain fetch (no
// SDK dependency). The key and models come from AssistantSettingsService (saved by the Super Admin, else the server's
// GEMINI_* settings), read for every request; the key is never logged or returned; errors from Google are reported to the
// user in plain words without Google's details.
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { AssistantSettingsService, type EffectiveAssistantConfig } from './assistant-settings.service.js';

/** A part of a Gemini message. Model replies are sent back exactly as received (they carry thought signatures). */
export type GeminiPart = Record<string, unknown>;

/** A message of the conversation, in Gemini's format. */
export interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

/** A function the model may call (JSON schema parameters; cleaned to what Gemini accepts before sending). */
export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface FunctionCall {
  id: string | null;
  name: string;
  args: Record<string, unknown>;
}

export interface ChatReply {
  text: string | null;
  calls: FunctionCall[];
  /** The model's message as received, to add to the conversation before the function results. */
  content: GeminiContent;
}

// How the voice should speak, by the language chosen on the page (owner request 2026-12-12).
const SPEECH_STYLE = {
  auto: 'Say clearly and warmly, like a helpful hotel front-desk assistant (read Malayalam with natural Malayalam pronunciation)',
  ml: 'Say in Malayalam, clearly and warmly, like a helpful hotel front-desk assistant from Kerala, with natural Malayalam pronunciation',
  en: 'Say in English, clearly and warmly, like a helpful hotel front-desk assistant with a light Indian English accent',
} as const;

const QUOTA_ADMIN =
  'The key is valid, but its Gemini quota is used up or the rate limit was reached. Wait a minute and test again; if it keeps happening, turn on billing for the key\'s project in Google AI Studio.';
const QUOTA_USER = 'The AI Assistant has reached its usage limit for now. Please try again in a minute; if this keeps happening, ask your CloudMyHotel administrator.';

// The JSON schema keywords Gemini's function declarations accept; anything else (additionalProperties, format...) is left out.
const SCHEMA_KEYS = new Set(['type', 'description', 'properties', 'required', 'items', 'enum']);

/** A tool's JSON schema reduced to the subset Gemini documents for function declarations. */
export function geminiSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(geminiSchema);
  if (!schema || typeof schema !== 'object') return schema;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema as Record<string, unknown>)) {
    if (!SCHEMA_KEYS.has(key)) continue;
    if (key === 'properties' && value && typeof value === 'object') {
      out.properties = Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([name, prop]) => [name, geminiSchema(prop)]));
    } else if (key === 'items') {
      out.items = geminiSchema(value);
    } else {
      out[key] = value;
    }
  }
  return out;
}

/** A WAV file for raw 16-bit mono PCM (what Gemini's speech models may return as "audio/L16;rate=24000"). */
export function pcmToWav(pcm: Buffer, sampleRate: number): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

interface GoogleError {
  status: string | null;
  reason: string | null;
}

// Google's short error status ("RESOURCE_EXHAUSTED", "INVALID_ARGUMENT"...) and reason ("API_KEY_INVALID"), or nulls. Only
// these codes are read from the body; the message is ignored because it can echo the request.
async function googleError(response: Response): Promise<GoogleError> {
  const safe = (value: unknown) => (typeof value === 'string' && /^[A-Z0-9_.]{1,60}$/i.test(value) ? value : null);
  try {
    const body = (await response.json()) as { error?: { status?: unknown; details?: { reason?: unknown }[] } };
    const reason = Array.isArray(body.error?.details) ? (body.error.details.map((d) => safe(d?.reason)).find(Boolean) ?? null) : null;
    return { status: safe(body.error?.status), reason };
  } catch {
    return { status: null, reason: null };
  }
}

function describe(response: Response, error: GoogleError): string {
  return `HTTP ${response.status}${error.status ? `, ${error.status}` : ''}${error.reason ? `, ${error.reason}` : ''}`;
}

function badKey(response: Response, error: GoogleError): boolean {
  return response.status === 401 || error.reason === 'API_KEY_INVALID' || (response.status === 400 && /API_KEY/.test(error.reason ?? ''));
}

@Injectable()
export class GeminiClient {
  private readonly logger = new Logger(GeminiClient.name);

  constructor(private readonly settings: AssistantSettingsService) {}

  /** Whether a key is set, and whether voice input and spoken replies are on. */
  async availability(): Promise<{ configured: boolean; transcription: boolean; speech: boolean }> {
    const config = await this.settings.effective();
    const configured = config.apiKey !== null;
    return { configured, transcription: configured && config.transcribeModel !== null, speech: configured && config.ttsModel !== null };
  }

  /** Checks a key with a tiny request to the chosen chat model (proves the key can answer, not only that it exists). */
  async testKey(key: string | null): Promise<{ ok: boolean; message: string }> {
    const config = await this.settings.effective();
    const apiKey = key ?? config.apiKey;
    if (!apiKey) return { ok: false, message: 'No API key is set.' };
    let response: Response;
    try {
      response = await fetch(`${config.baseUrl}/models/${encodeURIComponent(config.model)}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': apiKey, 'content-type': 'application/json' },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'ping' }] }], generationConfig: { maxOutputTokens: 16 } }),
        signal: AbortSignal.timeout(Math.min(config.timeoutMs, 20_000)),
      });
    } catch {
      return { ok: false, message: 'Could not reach Google Gemini from the server. Check the internet connection and try again.' };
    }
    if (response.ok) return { ok: true, message: `Google Gemini accepted the key and ${config.model} answered.` };
    const error = await googleError(response);
    this.logger.warn(`Gemini key test failed (${describe(response, error)}).`);
    if (badKey(response, error)) return { ok: false, message: 'Google did not accept this key. Copy it again from aistudio.google.com/apikey.' };
    if (response.status === 429) return { ok: false, message: QUOTA_ADMIN };
    if (response.status === 404) return { ok: false, message: `This key cannot use the model ${config.model}. Choose another chat model and save.` };
    if (response.status === 403) return { ok: false, message: 'Google refused this key (its project has no access to the Gemini API). Check the key at aistudio.google.com/apikey.' };
    if (error.status === 'FAILED_PRECONDITION') return { ok: false, message: 'Gemini\'s free tier is not available for this key\'s project or region. Turn on billing for the project in Google AI Studio, then test again.' };
    return { ok: false, message: `Google Gemini answered with an error (HTTP ${response.status}). Try again in a moment.` };
  }

  /**
   * One model turn; the reply is text, function calls, or both. With allowTools false the tools stay declared (earlier
   * turns may have used them) but the model must answer in text.
   */
  async chat(system: string, contents: GeminiContent[], tools: ToolDefinition[], allowTools = true): Promise<ChatReply> {
    const config = await this.settings.effective();
    const body: Record<string, unknown> = {
      systemInstruction: { parts: [{ text: system }] },
      contents,
      generationConfig: { maxOutputTokens: 2048 },
    };
    if (tools.length > 0) {
      body.tools = [{ functionDeclarations: tools.map((tool) => ({ name: tool.name, description: tool.description, parameters: geminiSchema(tool.parameters) })) }];
      body.toolConfig = { functionCallingConfig: { mode: allowTools ? 'AUTO' : 'NONE' } };
    }
    const data = await this.generate(config, config.model, body, 'chat', 'LOW');
    const content = data.candidates?.[0]?.content;
    if (!content || !Array.isArray(content.parts)) throw this.unavailable('no content in the reply');
    const parts = content.parts as GeminiPart[];
    const text = parts
      .filter((part) => typeof part.text === 'string' && part.thought !== true)
      .map((part) => part.text as string)
      .join('')
      .trim();
    const calls: FunctionCall[] = [];
    for (const part of parts) {
      const call = part.functionCall as { id?: unknown; name?: unknown; args?: unknown } | undefined;
      if (!call || typeof call.name !== 'string') continue;
      const args = call.args && typeof call.args === 'object' && !Array.isArray(call.args) ? (call.args as Record<string, unknown>) : {};
      calls.push({ id: typeof call.id === 'string' ? call.id : null, name: call.name, args });
    }
    return { text: text || null, calls, content: { role: 'model', parts } };
  }

  /** Speech to text; the language hint is optional (Malayalam "ml" or English "en"). */
  async transcribe(audio: Buffer, mimeType: string, language: 'ml' | 'en' | null): Promise<string> {
    const config = await this.settings.effective();
    if (!config.transcribeModel) throw new ServiceUnavailableException('Voice input is switched off.');
    const hint = language === 'ml' ? ' The speaker chose Malayalam: write Malayalam words in Malayalam script (English words such as room or check-in may stay in English).' : language === 'en' ? ' The speaker chose English: write in English letters.' : '';
    const prompt = `Generate a transcript of the speech. It is a hotel front-desk user speaking Malayalam, English, or Malayalam mixed with English (Manglish) about rooms, guests, bookings, check-in and checkout.${hint} Reply with only the words spoken, nothing else. If there is no clear speech addressed to the assistant (silence, background noise, music, a television, or people talking far away), reply with exactly NO_SPEECH.`;
    const data = await this.generate(config, config.transcribeModel, {
      contents: [{ role: 'user', parts: [{ text: prompt }, { inlineData: { mimeType: mimeType.split(';')[0]!.trim(), data: audio.toString('base64') } }] }],
      generationConfig: { maxOutputTokens: 1024 },
    }, 'transcription', 'MINIMAL');
    const parts = (data.candidates?.[0]?.content?.parts ?? []) as GeminiPart[];
    const text = parts
      .filter((part) => typeof part.text === 'string' && part.thought !== true)
      .map((part) => part.text as string)
      .join('')
      .trim();
    // Noise or silence gives no text, so nothing is sent (owner report 2026-12-12: messages were sent without asking).
    return /^\W*NO[_ ]SPEECH\W*$/i.test(text) || !/[\p{L}\p{N}]/u.test(text) ? '' : text;
  }

  /** Text to speech (WAV), in the language chosen on the page when given (Malayalam or English). */
  async speech(text: string, language: 'ml' | 'en' | null = null): Promise<Buffer> {
    const config = await this.settings.effective();
    if (!config.ttsModel) throw new ServiceUnavailableException('Spoken replies are switched off.');
    const data = await this.generate(config, config.ttsModel, {
      contents: [{ role: 'user', parts: [{ text: `${SPEECH_STYLE[language ?? 'auto']}: ${text}` }] }],
      generationConfig: { responseModalities: ['AUDIO'], speechConfig: { ...(language ? { languageCode: language === 'ml' ? 'ml-IN' : 'en-IN' } : {}), voiceConfig: { prebuiltVoiceConfig: { voiceName: config.voice } } } },
    }, 'speech');
    const inline = ((data.candidates?.[0]?.content?.parts ?? []) as GeminiPart[]).map((part) => part.inlineData as { mimeType?: unknown; data?: unknown } | undefined).find((part) => typeof part?.data === 'string');
    if (!inline) throw this.unavailable('no audio in the reply');
    const audio = Buffer.from(inline.data as string, 'base64');
    if (audio.subarray(0, 4).toString('ascii') === 'RIFF') return audio;
    // Raw PCM ("audio/L16;codec=pcm;rate=24000"): add a WAV header so the browser can play it.
    const rate = /rate=(\d+)/.exec(typeof inline.mimeType === 'string' ? inline.mimeType : '')?.[1];
    return pcmToWav(audio, rate ? Number(rate) : 24_000);
  }

  // One generateContent call. Gemini 3 and newer models think before answering, which made answers slow (owner report
  // 2026-12-12: no response, the request was cut off after 30 seconds); a low thinking level keeps them quick. A model that
  // refuses the thinking setting is asked again without it. Each call's time and result are logged (never its content).
  private async generate(config: EffectiveAssistantConfig, model: string, body: Record<string, unknown>, purpose: string, thinking: 'MINIMAL' | 'LOW' | null = null): Promise<{ candidates?: { content?: { role?: string; parts?: unknown[] } }[] }> {
    const key = config.apiKey;
    if (!key) throw new ServiceUnavailableException('The AI Assistant is not set up yet (no Gemini API key).');
    const withThinking = thinking !== null && /^gemini-([3-9]|\d{2,})/.test(model);
    const send = async (payload: Record<string, unknown>) => {
      const started = Date.now();
      try {
        const answer = await fetch(`${config.baseUrl}/models/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST',
          headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(config.timeoutMs),
        });
        this.logger.log(`Gemini ${purpose} (${model}): HTTP ${answer.status} in ${Date.now() - started} ms.`);
        return answer;
      } catch (error) {
        throw this.unavailable(`${purpose}, ${error instanceof Error ? error.name : 'network error'} after ${Date.now() - started} ms`);
      }
    };
    const generationConfig = (body.generationConfig ?? {}) as Record<string, unknown>;
    let response = await send(withThinking ? { ...body, generationConfig: { ...generationConfig, thinkingConfig: { thinkingLevel: thinking } } } : body);
    if (withThinking && response.status === 400) {
      const error = await googleError(response.clone());
      if (!badKey(response, error)) {
        this.logger.warn(`Gemini ${purpose} refused the thinking setting (${describe(response, error)}); asking again without it.`);
        response = await send(body);
      }
    }
    if (!response.ok) {
      // Only the status and Google's short error codes are logged: the rest of the body can echo the request.
      const error = await googleError(response);
      if (response.status === 429) {
        this.logger.warn(`Gemini request failed (${describe(response, error)}): quota or rate limit reached.`);
        throw new ServiceUnavailableException(QUOTA_USER);
      }
      if (badKey(response, error)) {
        this.logger.warn(`Gemini request failed (${describe(response, error)}): the key was not accepted.`);
        throw new ServiceUnavailableException('The AI Assistant cannot answer right now: its Gemini API key was not accepted. Ask your CloudMyHotel administrator.');
      }
      throw this.unavailable(describe(response, error));
    }
    return (await response.json()) as { candidates?: { content?: { role?: string; parts?: unknown[] } }[] };
  }

  private unavailable(reason: string): ServiceUnavailableException {
    this.logger.warn(`Gemini request failed (${reason}).`);
    return new ServiceUnavailableException('The AI service is not available right now. Please try again in a moment.');
  }
}
