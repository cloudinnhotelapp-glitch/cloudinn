// Narration audio for the tutorial videos (owner request 2026-12-05). Each line is spoken by an installed Windows voice
// (kit/tts.ps1, offline) into a WAV file, cached by its text and voice so re-recording a tutorial does not re-speak it.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { OUTPUT_DIR } from './paths';

// The voice per narration language. Malayalam has no installed voice (see the catalog report).
export const VOICES: Record<'en' | 'ml', string | null> = { en: 'Heera', ml: null };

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

// Speaks the lines (only those not cached yet) and returns them with their files and lengths.
export function speak(lines: string[], language: 'en' | 'ml'): SpokenLine[] {
  const voice = VOICES[language];
  if (!voice) throw new Error(`No ${language} narration voice is installed on this computer.`);
  const cache = path.join(OUTPUT_DIR, '.narration-cache');
  mkdirSync(cache, { recursive: true });
  const files = lines.map((text) => path.join(cache, `${createHash('sha1').update(`${voice}\n${text}`).digest('hex')}.wav`));
  const jobs = lines.map((text, index) => ({ text, voice, out: files[index]! })).filter((job) => !existsSync(job.out));
  if (jobs.length > 0) {
    const jobFile = path.join(cache, `jobs-${process.pid}.json`);
    writeFileSync(jobFile, JSON.stringify(jobs), 'utf8');
    execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(import.meta.dirname, 'tts.ps1'), '-Jobs', jobFile], { stdio: 'pipe' });
  }
  return lines.map((text, index) => ({ text, file: files[index]!, seconds: wavSeconds(files[index]!) }));
}
