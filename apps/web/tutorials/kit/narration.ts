// Narration audio for the tutorial videos (owner request 2026-12-05). Each line is spoken into a WAV file, cached by its
// text and voice so re-recording a tutorial does not re-speak it. English uses an installed Windows voice (kit/tts.ps1,
// offline). Windows has no Malayalam voice, so Malayalam uses Azure AI Speech (owner choice 2026-12-08: "Azure Speech",
// female voice): only the narration lines are sent, with the key from AZURE_SPEECH_KEY and AZURE_SPEECH_REGION.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { OUTPUT_DIR } from './paths';

// The voice per narration language.
export const VOICES: Record<'en' | 'ml', string | null> = { en: 'Heera', ml: 'ml-IN-SobhanaNeural' };
// Voices spoken by Azure AI Speech rather than Windows.
const AZURE_VOICES = new Set(['ml-IN-SobhanaNeural']);

// One spoken line: its WAV file and length in seconds.
export interface SpokenLine {
  text: string;
  file: string;
  seconds: number;
}

// Reads the length of a PCM WAV file from its header.
export function wavSeconds(file: string): number {
  const data = readFileSync(file);
  let offset = 12;
  let byteRate = 0;
  while (offset + 8 <= data.length) {
    const id = data.toString('ascii', offset, offset + 4);
    const size = data.readUInt32LE(offset + 4);
    if (id === 'fmt ') byteRate = data.readUInt32LE(offset + 16);
    if (id === 'data') return byteRate ? size / byteRate : 0;
    offset += 8 + size + (size % 2);
  }
  throw new Error(`No audio data in ${file}`);
}

const xml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Speaks one line with Azure AI Speech into a 24 kHz 16-bit mono WAV, retrying when the service is busy.
async function azureSpeak(text: string, voice: string, out: string): Promise<void> {
  const key = process.env.AZURE_SPEECH_KEY;
  const region = process.env.AZURE_SPEECH_REGION;
  if (!key || !region) throw new Error('Malayalam narration uses Azure AI Speech: set AZURE_SPEECH_KEY and AZURE_SPEECH_REGION.');
  const language = voice.slice(0, 5);
  // A slightly slower pace than the default, for staff who are new to the software (as for English).
  const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${language}"><voice name="${voice}"><prosody rate="-5%">${xml(text)}</prosody></voice></speak>`;
  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': key,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'riff-24khz-16bit-mono-pcm',
        'User-Agent': 'tutorial-narration',
      },
      body: ssml,
    });
    if (response.ok) {
      writeFileSync(out, Buffer.from(await response.arrayBuffer()));
      return;
    }
    if (attempt >= 5 || ![429, 500, 502, 503, 504].includes(response.status)) {
      throw new Error(`Azure AI Speech answered ${response.status} ${response.statusText} for: ${text.slice(0, 60)}`);
    }
    await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
  }
}

// Speaks the lines (only those not cached yet) and returns them with their files and lengths.
export async function speak(lines: string[], language: 'en' | 'ml'): Promise<SpokenLine[]> {
  const voice = VOICES[language];
  if (!voice) throw new Error(`No ${language} narration voice is installed on this computer.`);
  const cache = path.join(OUTPUT_DIR, '.narration-cache');
  mkdirSync(cache, { recursive: true });
  const files = lines.map((text) => path.join(cache, `${createHash('sha1').update(`${voice}\n${text}`).digest('hex')}.wav`));
  const jobs = lines.map((text, index) => ({ text, voice, out: files[index]! })).filter((job) => !existsSync(job.out));
  if (jobs.length > 0 && AZURE_VOICES.has(voice)) {
    for (const job of jobs) await azureSpeak(job.text, job.voice, job.out);
  } else if (jobs.length > 0) {
    const jobFile = path.join(cache, `jobs-${process.pid}.json`);
    writeFileSync(jobFile, JSON.stringify(jobs), 'utf8');
    execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(import.meta.dirname, 'tts.ps1'), '-Jobs', jobFile], { stdio: 'pipe' });
  }
  return lines.map((text, index) => ({ text, file: files[index]!, seconds: wavSeconds(files[index]!) }));
}
