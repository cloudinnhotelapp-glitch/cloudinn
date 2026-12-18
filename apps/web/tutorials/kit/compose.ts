// Builds the finished tutorial video (owner request 2026-12-05) in a browser page, with no extra software: a title card,
// the screen recording with the narration lines placed at their moments, and a closing card, recorded with MediaRecorder
// to WebM (VP8 video, Opus audio, 1280×720). MediaRecorder leaves the length and the seek index out of the file, so
// both are written in afterwards (webm.ts), which lets players show the length and seek. Also writes the WebVTT subtitles and the
// thumbnail.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import type { Browser } from '@playwright/test';
import type { TimelineMark } from './director';
import { makeSeekable } from './webm';

export const WIDTH = 1280;
export const HEIGHT = 720;
// Length of the title and closing cards, in seconds.
export const INTRO_SECONDS = 3.5;
export const OUTRO_SECONDS = 3.5;

// Texts on the cards.
export interface CardText {
  title: string;
  category: string;
  languageLabel: string;
  closing: string;
  brand: string;
}

// One captured screen frame: seconds from the start of the recording and its JPEG file.
export interface RecordedFrame {
  at: number;
  file: string;
}

// Composes the video; returns its length in seconds.
export async function composeVideo(browser: Browser, input: { frames: RecordedFrame[]; recordingSeconds: number; marks: TimelineMark[]; card: CardText; out: string }): Promise<number> {
  if (input.frames.length === 0) throw new Error('No screen frames were captured.');
  const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT } });
  const page = await context.newPage();
  const files = new Map<string, string>();
  input.frames.forEach((frame, index) => files.set(`/frame-${index}.jpg`, frame.file));
  input.marks.forEach((mark, index) => files.set(`/line-${index}.wav`, mark.file));
  await page.route('http://tutorial.compose/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body style="margin:0;background:#000"></body></html>' });
    const file = files.get(pathname);
    if (!file) return route.fulfill({ status: 404 });
    return route.fulfill({ path: file, contentType: pathname.endsWith('.wav') ? 'audio/wav' : 'image/jpeg' });
  });
  writeFileSync(input.out, Buffer.alloc(0));
  await page.exposeFunction('saveChunk', (base64: string) => appendFileSync(input.out, Buffer.from(base64, 'base64')));
  await page.goto('http://tutorial.compose/');
  const milliseconds = await page.evaluate(
    async ({ lines, frameTimes, recordingSeconds, card, width, height, introSeconds, outroSeconds }) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      document.body.appendChild(canvas);
      const context = canvas.getContext('2d')!;
      const audio = new AudioContext();
      await audio.resume();
      const destination = audio.createMediaStreamDestination();
      const buffers = await Promise.all(lines.map(async (line, index) => ({ at: line.start, buffer: await audio.decodeAudioData(await (await fetch(`/line-${index}.wav`)).arrayBuffer()) })));
      // Screen frames, decoded a little ahead of the moment they are shown.
      const decoded = new Map<number, Promise<ImageBitmap>>();
      const frameImage = (index: number) => {
        if (!decoded.has(index)) decoded.set(index, fetch(`/frame-${index}.jpg`).then((response) => response.blob()).then((blob) => createImageBitmap(blob)));
        return decoded.get(index)!;
      };
      const frameAt = (seconds: number) => {
        let low = 0;
        let high = frameTimes.length - 1;
        while (low < high) {
          const middle = Math.ceil((low + high) / 2);
          if (frameTimes[middle]! <= seconds) low = middle;
          else high = middle - 1;
        }
        return low;
      };
      let shown: ImageBitmap | null = null;
      let shownIndex = -1;
      for (let i = 0; i < Math.min(30, frameTimes.length); i++) void frameImage(i);
      await frameImage(0);

      // A title or closing card: the brand gradient, small brand line, big title, and smaller lines.
      const drawCard = (big: string, small: string[]) => {
        const gradient = context.createLinearGradient(0, 0, width, height);
        gradient.addColorStop(0, '#047857');
        gradient.addColorStop(0.6, '#059669');
        gradient.addColorStop(1, '#0ea5e9');
        context.fillStyle = gradient;
        context.fillRect(0, 0, width, height);
        context.fillStyle = 'rgba(255,255,255,0.9)';
        context.font = '600 30px "Segoe UI", "Nirmala UI", sans-serif';
        context.fillText(card.brand, 96, 150);
        context.fillStyle = '#ffffff';
        context.font = '700 58px "Segoe UI", "Nirmala UI", sans-serif';
        // Wraps the title to the card width.
        const words = big.split(' ');
        const rows: string[] = [];
        let row = '';
        for (const word of words) {
          const next = row ? `${row} ${word}` : word;
          if (context.measureText(next).width > width - 192 && row) {
            rows.push(row);
            row = word;
          } else row = next;
        }
        rows.push(row);
        rows.forEach((text, index) => context.fillText(text, 96, 290 + index * 74));
        context.font = '500 30px "Segoe UI", "Nirmala UI", sans-serif';
        context.fillStyle = 'rgba(255,255,255,0.88)';
        small.forEach((text, index) => context.fillText(text, 96, 300 + rows.length * 74 + 30 + index * 46));
      };

      const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...destination.stream.getAudioTracks()]);
      // A keyframe every 2 seconds, so a jump lands quickly (videoKeyFrameIntervalDuration is newer than the DOM types).
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8,opus', videoBitsPerSecond: 4_500_000, audioBitsPerSecond: 128_000, videoKeyFrameIntervalDuration: 2000 } as MediaRecorderOptions);
      // Chunks are saved strictly one after another, in the order they come (a chunk out of place breaks the file).
      let saving: Promise<void> = Promise.resolve();
      recorder.ondataavailable = (event) => {
        if (event.data.size === 0) return;
        const chunk = event.data;
        saving = saving.then(async () => {
          const view = new Uint8Array(await chunk.arrayBuffer());
          let text = '';
          for (let i = 0; i < view.length; i += 0x8000) text += String.fromCharCode(...view.subarray(i, i + 0x8000));
          await (window as unknown as { saveChunk: (b: string) => Promise<void> }).saveChunk(btoa(text));
        });
      };
      // One corner pixel changes on every painted frame (invisible), so the encoder keeps receiving frames on a still
      // screen and writes its keyframe every 2 seconds.
      let tick = 0;
      const nudge = () => {
        tick++;
        context.fillStyle = tick % 2 ? 'rgba(0,0,0,0.03)' : 'rgba(255,255,255,0.03)';
        context.fillRect(width - 1, height - 1, 1, 1);
      };
      const stopped = new Promise((resolve) => (recorder.onstop = resolve));
      drawCard(card.title, [card.category, card.languageLabel]);
      recorder.start(1000);
      const began = performance.now();
      const startAt = audio.currentTime + 0.05;
      for (const { at, buffer } of buffers) {
        const source = audio.createBufferSource();
        source.buffer = buffer;
        source.connect(destination);
        source.start(startAt + introSeconds + at);
      }
      const elapsed = () => audio.currentTime - startAt;
      await new Promise<void>((resolve) => {
        let phase: 'intro' | 'video' | 'outro' = 'intro';
        let outroFrom = 0;
        const timer = window.setInterval(() => {
          paint();
          nudge();
        }, 1000 / 30);
        // Paints the current moment: title card, screen frame, or closing card.
        function paint() {
          if (phase === 'intro') {
            drawCard(card.title, [card.category, card.languageLabel]);
            if (elapsed() >= introSeconds) phase = 'video';
          } else if (phase === 'video') {
            const at = elapsed() - introSeconds;
            const index = frameAt(at);
            if (index !== shownIndex) {
              // Shows the frame once it is decoded (the previous one stays until then), and decodes the next ones.
              const wanted = index;
              void frameImage(wanted).then((image) => {
                if (wanted >= shownIndex) {
                  shown?.close();
                  shown = image;
                  shownIndex = wanted;
                }
              });
              for (let next = index + 1; next < Math.min(index + 30, frameTimes.length); next++) void frameImage(next);
              for (const key of decoded.keys()) if (key < index - 2) decoded.delete(key);
            }
            if (shown) context.drawImage(shown, 0, 0, width, height);
            if (at >= recordingSeconds) {
              phase = 'outro';
              outroFrom = elapsed();
            }
          } else {
            drawCard(card.closing, [card.title]);
            if (elapsed() - outroFrom >= outroSeconds) {
              window.clearInterval(timer);
              resolve();
            }
          }
        }
      });
      recorder.stop();
      await stopped;
      await saving;
      await audio.close();
      return performance.now() - began;
    },
    { lines: input.marks.map((mark) => ({ start: mark.start })), frameTimes: input.frames.map((frame) => frame.at), recordingSeconds: input.recordingSeconds, card: input.card, width: WIDTH, height: HEIGHT, introSeconds: INTRO_SECONDS, outroSeconds: OUTRO_SECONDS },
  );
  await context.close();
  writeFileSync(input.out, makeSeekable(readFileSync(input.out), milliseconds));
  return milliseconds / 1000;
}

// --- Subtitles ---------------------------------------------------------------------------------------------------------

// Formats seconds as a WebVTT time.
function vttTime(seconds: number): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
}

// WebVTT subtitles from the narration: long lines are split at sentence ends, timed by their share of the characters.
export function subtitles(marks: TimelineMark[]): string {
  const cues: string[] = ['WEBVTT', ''];
  for (const mark of marks) {
    const parts = mark.text.match(/[^.!?।]+[.!?।]*\s*/g)?.map((part) => part.trim()).filter(Boolean) ?? [mark.text];
    const total = parts.reduce((sum, part) => sum + part.length, 0);
    let from = INTRO_SECONDS + mark.start;
    for (const part of parts) {
      const length = (mark.seconds * part.length) / total;
      cues.push(`${vttTime(from)} --> ${vttTime(from + length)}`, part, '');
      from += length;
    }
  }
  return cues.join('\n');
}

// --- Thumbnail ---------------------------------------------------------------------------------------------------------

// A 1280×720 JPEG: a still of the app with the title on a coloured band.
export async function thumbnail(browser: Browser, input: { still: Buffer; title: string; category: string; out: string }): Promise<void> {
  const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT } });
  const page = await context.newPage();
  const escape = (text: string) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  await page.setContent(`<!doctype html><html><body style="margin:0;width:${WIDTH}px;height:${HEIGHT}px;position:relative;overflow:hidden;font-family:'Segoe UI','Nirmala UI',sans-serif">
    <img src="data:image/jpeg;base64,${input.still.toString('base64')}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">
    <div style="position:absolute;left:0;right:0;bottom:0;padding:34px 56px 40px;background:linear-gradient(90deg,rgba(4,120,87,.96),rgba(5,150,105,.93) 60%,rgba(14,165,233,.9))">
      <div style="color:rgba(255,255,255,.9);font:600 26px 'Segoe UI',sans-serif">CloudMyHotel Tutorial · ${escape(input.category)}</div>
      <div style="color:#fff;font:700 52px/1.15 'Segoe UI','Nirmala UI',sans-serif;margin-top:8px">${escape(input.title)}</div>
    </div>
    <div style="position:absolute;left:592px;top:222px;width:96px;height:96px;border-radius:9999px;background:rgba(15,23,42,.72);display:flex;align-items:center;justify-content:center">
      <div style="width:0;height:0;border-top:22px solid transparent;border-bottom:22px solid transparent;border-left:36px solid #fff;margin-left:8px"></div>
    </div>
  </body></html>`);
  await page.screenshot({ path: input.out, type: 'jpeg', quality: 85 });
  await context.close();
}
