// A local stand-in for the Google Gemini API (generateContent) used by the AI Assistant tests: chat replies come from a
// script the test queues (text or function calls), every request is recorded (to check which tools were offered and what
// the tools answered), and transcription and speech return fixed results. Like the real API, it refuses a function-call
// turn sent back without its thought signature, and a bad key. Nothing leaves the machine.
import { createServer, type IncomingMessage } from 'node:http';

export type FakePart = Record<string, unknown>;
export interface FakeContent {
  role?: string;
  parts: FakePart[];
}

/** One generateContent request, as received. */
export interface FakeRequest {
  model: string;
  systemInstruction?: { parts: { text: string }[] };
  contents: FakeContent[];
  tools?: { functionDeclarations: { name: string; parameters?: Record<string, unknown> }[] }[];
  toolConfig?: { functionCallingConfig?: { mode?: string } };
  generationConfig?: Record<string, unknown>;
}

export type FakeReply = { text: string } | { tool: string; args: Record<string, unknown> };

export interface FakeGemini {
  url: string;
  /** Every generateContent request, in order. */
  requests: FakeRequest[];
  /** The chat requests only (those with the assistant's instructions). */
  chats: FakeRequest[];
  /** The key (x-goog-api-key) of each request, in order. */
  keys: string[];
  /** Keys the fake accepts (test-gemini-key at the start). */
  validKeys: Set<string>;
  /** Queues the next chat replies, in order. */
  queue(...replies: FakeReply[]): void;
  /** When true, a request with a thinking level is refused (like a model without thinking). */
  refuseThinking: boolean;
  /** Makes the next request fail with this HTTP status (and Google error status, such as RESOURCE_EXHAUSTED). */
  failNext(status: number, googleStatus?: string): void;
  close(): Promise<void>;
}

/** The names of the functions a request offered. */
export const toolNames = (request: FakeRequest) => (request.tools ?? []).flatMap((tool) => tool.functionDeclarations.map((f) => f.name));
/** The function results the request sent back (latest last). */
export const functionResults = (request: FakeRequest) =>
  request.contents.flatMap((content) => content.parts.map((part) => part.functionResponse as { id?: string; name: string; response: { result: unknown } } | undefined).filter((part) => part !== undefined));
/** All the text of the request's conversation. */
export const conversationText = (request: FakeRequest) =>
  request.contents
    .flatMap((content) => content.parts.map((part) => (typeof part.text === 'string' ? part.text : '')))
    .join('\n');

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

export async function startFakeGemini(): Promise<FakeGemini> {
  const requests: FakeRequest[] = [];
  const chats: FakeRequest[] = [];
  const keys: string[] = [];
  const validKeys = new Set(['test-gemini-key']);
  const replies: FakeReply[] = [];
  let fail: { status: number; googleStatus: string | null } | null = null;
  let counter = 0;
  const fake = { refuseThinking: false } as FakeGemini;
  const server = createServer(async (req, res) => {
    const raw = await readBody(req);
    const json = (status: number, payload: object) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(payload));
    };
    const error = (status: number, googleStatus: string, reason?: string) => json(status, { error: { code: status, message: 'failure on purpose', status: googleStatus, details: reason ? [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason }] : [] } });
    const key = String(req.headers['x-goog-api-key'] ?? '');
    keys.push(key);
    const match = /\/v1beta\/models\/([^/:]+):generateContent$/.exec(req.url ?? '');
    if (req.method !== 'POST' || !match) return error(404, 'NOT_FOUND');
    if (!validKeys.has(key)) return error(400, 'INVALID_ARGUMENT', 'API_KEY_INVALID');
    if (fail) {
      const { status, googleStatus } = fail;
      fail = null;
      return error(status, googleStatus ?? 'INTERNAL');
    }
    const body = { ...(JSON.parse(raw.toString('utf8')) as Omit<FakeRequest, 'model'>), model: decodeURIComponent(match[1]!) };
    requests.push(body);
    if (fake.refuseThinking && body.generationConfig?.thinkingConfig) return error(400, 'INVALID_ARGUMENT');
    const parts = body.contents.flatMap((content) => content.parts);

    // Speech: raw 16-bit PCM, as Gemini's speech models return it.
    if ((body.generationConfig?.responseModalities as string[] | undefined)?.includes('AUDIO')) {
      return json(200, { candidates: [{ content: { role: 'model', parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: Buffer.alloc(480, 1).toString('base64') } }] } }] });
    }
    // Speech to text.
    // Background noise (a recording containing "noise") gets Gemini's "no speech" answer.
    const audio = parts.map((part) => part.inlineData as { data?: string } | undefined).find((part) => part?.data);
    if (audio && Buffer.from(audio.data!, 'base64').toString('utf8').includes('noise')) return json(200, { candidates: [{ content: { role: 'model', parts: [{ text: 'NO_SPEECH' }] } }] });
    if (parts.some((part) => part.inlineData)) return json(200, { candidates: [{ content: { role: 'model', parts: [{ text: 'നാളെ ഫ്രീ റൂം ഉണ്ടോ' }] } }] });
    // Key test (no instructions).
    if (!body.systemInstruction) return json(200, { candidates: [{ content: { role: 'model', parts: [{ text: 'pong' }] } }] });

    // Chat: a model turn with a function call must come back with its thought signature, as Gemini 3 requires.
    for (const content of body.contents) {
      if (content.role === 'model' && content.parts.some((part) => part.functionCall) && !content.parts.find((part) => part.functionCall)?.thoughtSignature) {
        return error(400, 'INVALID_ARGUMENT', 'MISSING_THOUGHT_SIGNATURE');
      }
    }
    chats.push(body);
    const next = replies.shift() ?? { text: 'No scripted reply.' };
    if ('tool' in next && body.toolConfig?.functionCallingConfig?.mode !== 'NONE') {
      counter += 1;
      return json(200, { candidates: [{ content: { role: 'model', parts: [{ functionCall: { id: `call_${counter}`, name: next.tool, args: next.args }, thoughtSignature: `sig-${counter}` }] } }] });
    }
    return json(200, { candidates: [{ content: { role: 'model', parts: [{ text: 'tool' in next ? 'Done.' : next.text }] } }] });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return Object.assign(fake, {
    url: `http://127.0.0.1:${port}/v1beta`,
    requests,
    chats,
    keys,
    validKeys,
    queue: (...next: FakeReply[]) => replies.push(...next),
    failNext: (status: number, googleStatus?: string) => {
      fail = { status, googleStatus: googleStatus ?? null };
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  });
}
