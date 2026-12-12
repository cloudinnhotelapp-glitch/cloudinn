// A local stand-in for the Google Gemini API (generateContent) for the AI Assistant browser test (owner request
// 2026-12-12); nothing leaves the machine and no real key is used. Chat replies come from a script the test queues (text or
// one function call each); transcription returns a fixed Malayalam sentence; speech returns a moment of silent raw PCM
// (as Gemini's speech models do), which the API turns into WAV. A request without a known key gets Google's bad-key error.
// Control: POST /control/queue {"replies": [{"text"} | {"tool", "args"}]}, POST /control/reset, GET /control/requests.
import { createServer } from 'node:http';

const port = Number(process.argv[2] ?? 4797);
// The server key (GEMINI_API_KEY in playwright.config.ts) and the key the Super Admin saves in the console test.
const KEYS = new Set(['e2e-gemini-key', 'AIzaE2eConsoleKey0123456789abcdefWXYZ']);
let replies = [];
let requests = [];
let counter = 0;

const read = (req) => new Promise((resolve) => {
  const chunks = [];
  req.on('data', (chunk) => chunks.push(chunk));
  req.on('end', () => resolve(Buffer.concat(chunks)));
});

const reply = (parts) => ({ candidates: [{ content: { role: 'model', parts } }] });

createServer(async (req, res) => {
  const body = await read(req);
  const url = req.url ?? '';
  const json = (status, payload) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(payload));
  };
  if (url === '/health') return json(200, { ok: true });
  if (url === '/control/reset') {
    replies = [];
    requests = [];
    return json(200, { ok: true });
  }
  if (url === '/control/queue') {
    replies.push(...JSON.parse(body.toString('utf8')).replies);
    return json(200, { queued: replies.length });
  }
  if (url === '/control/requests') return json(200, requests);
  const match = /^\/v1beta\/models\/([^/:]+):generateContent$/.exec(url);
  if (!match) return json(404, { error: { code: 404, message: 'Unknown path', status: 'NOT_FOUND' } });
  const key = String(req.headers['x-goog-api-key'] ?? '');
  if (!KEYS.has(key)) return json(400, { error: { code: 400, message: 'API key not valid.', status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } });
  const request = JSON.parse(body.toString('utf8'));
  const model = decodeURIComponent(match[1]);
  const parts = (request.contents ?? []).flatMap((content) => content.parts ?? []);
  const kind = request.generationConfig?.responseModalities?.includes('AUDIO') ? 'speech' : parts.some((part) => part.inlineData) ? 'transcribe' : request.systemInstruction ? 'chat' : 'test';
  requests.push({ kind, model, key });
  if (kind === 'speech') return json(200, reply([{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: Buffer.alloc(4800).toString('base64') } }]));
  if (kind === 'transcribe') return json(200, reply([{ text: 'നാളെ room 102 free ആണോ?' }]));
  if (kind === 'test') return json(200, reply([{ text: 'pong' }]));
  const next = replies.shift() ?? { text: 'No scripted reply.' };
  if (next.tool && request.toolConfig?.functionCallingConfig?.mode !== 'NONE') {
    counter += 1;
    return json(200, reply([{ functionCall: { id: `call_${counter}`, name: next.tool, args: next.args ?? {} }, thoughtSignature: `sig-${counter}` }]));
  }
  return json(200, reply([{ text: next.text ?? 'Done.' }]));
}).listen(port, '127.0.0.1');
