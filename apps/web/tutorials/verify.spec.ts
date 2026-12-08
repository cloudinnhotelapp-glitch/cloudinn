// Checks every produced tutorial video (owner request 2026-12-05: "verify the recordings"), in the browser that plays
// them: the file states its length (so players can show it and seek), seeking lands where asked, the audio track holds
// speech where the narration should be and the picture is never blank, and the subtitles parse. Saves a contact sheet
// (frames at 8 moments) per video to output/<id>/<id>.<lang>.sheet.png for a visual check. Needs no servers:
//   pnpm exec playwright test -c tutorials/verify.config.ts
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { readManifest } from './kit/record';
import { OUTPUT_DIR } from './kit/paths';
import { INTRO_SECONDS } from './kit/compose';
import { countCuePoints } from './kit/webm';

const manifest = readManifest();
const wanted = (process.env.TUTORIALS ?? '').split(',').map((value) => value.trim()).filter(Boolean);

for (const entry of Object.values(manifest).filter((item) => wanted.length === 0 || wanted.includes(item.id) || wanted.includes(item.module.slice(0, 1)))) {
  for (const [language, version] of Object.entries(entry.versions)) {
    test(`${entry.id} [${language}]`, async ({ page }) => {
      const videoFile = path.join(OUTPUT_DIR, version.video);
      const vtt = readFileSync(path.join(OUTPUT_DIR, version.subtitles), 'utf8');
      expect(vtt.startsWith('WEBVTT')).toBe(true);
      const cues = [...vtt.matchAll(/(\d\d):(\d\d):(\d\d)\.(\d{3}) --> (\d\d):(\d\d):(\d\d)\.(\d{3})/g)].map((m) => ({
        start: +m[1]! * 3600 + +m[2]! * 60 + +m[3]! + +m[4]! / 1000,
        end: +m[5]! * 3600 + +m[6]! * 60 + +m[7]! + +m[8]! / 1000,
      }));
      expect(cues.length).toBeGreaterThan(3);
      expect(existsSync(path.join(OUTPUT_DIR, entry.thumbnail!))).toBe(true);
      // A seek index with an entry about every 2 seconds (one per keyframe), so a jump needs only a byte range.
      expect(countCuePoints(readFileSync(videoFile))).toBeGreaterThan(version.seconds / 3);

      await page.route('http://tutorial.verify/**', (route) =>
        new URL(route.request().url()).pathname === '/video.webm'
          ? route.fulfill({ path: videoFile, contentType: 'video/webm' })
          : route.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="margin:0;background:#222"></body>' }),
      );
      await page.goto('http://tutorial.verify/');
      const result = await page.evaluate(
        async ({ cueList }) => {
          const video = document.createElement('video');
          // A blob address, which the browser can always seek in (the API streams with byte ranges, which seek the same way).
          video.src = URL.createObjectURL(await (await fetch('/video.webm')).blob());
          video.muted = true;
          video.preload = 'auto';
          document.body.appendChild(video);
          await new Promise((resolve, reject) => {
            video.onloadedmetadata = resolve;
            video.onerror = () => reject(new Error('video error'));
          });
          const duration = video.duration;
          // Seeks and takes small frames for the contact sheet; measures how far each frame is from plain black.
          const canvas = document.createElement('canvas');
          canvas.width = 1280;
          canvas.height = 720;
          const sheet = document.createElement('canvas');
          sheet.width = 1280;
          sheet.height = 720 / 2;
          const sheetContext = sheet.getContext('2d')!;
          const context = canvas.getContext('2d', { willReadFrequently: true })!;
          const seeks: { asked: number; got: number; brightness: number }[] = [];
          const moments = [0.05, 0.18, 0.31, 0.44, 0.57, 0.7, 0.83, 0.96];
          for (const [index, share] of moments.entries()) {
            const asked = duration * share;
            await new Promise((resolve) => {
              video.onseeked = resolve;
              video.currentTime = asked;
            });
            await new Promise((resolve) => requestAnimationFrame(resolve));
            context.drawImage(video, 0, 0, 1280, 720);
            const pixels = context.getImageData(0, 0, 1280, 720).data;
            let sum = 0;
            for (let i = 0; i < pixels.length; i += 4 * 97) sum += pixels[i]! + pixels[i + 1]! + pixels[i + 2]!;
            seeks.push({ asked, got: video.currentTime, brightness: sum / (pixels.length / (4 * 97)) / 3 });
            sheetContext.drawImage(canvas, (index % 4) * 320, Math.floor(index / 4) * 180, 320, 180);
          }
          document.body.innerHTML = '';
          document.body.appendChild(sheet);
          // The audio: loudness inside each narration cue versus the quiet title card.
          const audio = new OfflineAudioContext(1, 44100, 44100);
          const buffer = await audio.decodeAudioData(await (await fetch('/video.webm')).arrayBuffer());
          const samples = buffer.getChannelData(0);
          const rms = (from: number, to: number) => {
            const a = Math.floor(from * buffer.sampleRate);
            const b = Math.min(samples.length, Math.floor(to * buffer.sampleRate));
            let total = 0;
            for (let i = a; i < b; i++) total += samples[i]! * samples[i]!;
            return Math.sqrt(total / Math.max(1, b - a));
          };
          const cueLoudness = cueList.map((cue) => rms(cue.start, cue.end));
          return { duration, seeks, audioSeconds: buffer.duration, cueLoudness, introLoudness: rms(0.2, 2.5) };
        },
        { cueList: cues },
      );
      await page.locator('canvas').screenshot({ path: path.join(OUTPUT_DIR, version.video.replace(/\.webm$/, '.sheet.png')) });

      // The file states its length, matching what was recorded.
      expect(Number.isFinite(result.duration)).toBe(true);
      expect(Math.abs(result.duration - version.seconds)).toBeLessThan(2);
      // Seeking lands where asked, and no frame is blank.
      for (const seek of result.seeks) {
        expect(Math.abs(seek.got - seek.asked)).toBeLessThan(0.6);
        expect(seek.brightness).toBeGreaterThan(20);
      }
      // Speech where the narration is, silence on the title card.
      // (The recorder stops writing audio during the silent closing card, so the audio covers every cue, not the card.)
      expect(result.audioSeconds).toBeGreaterThan(Math.max(...cues.map((cue) => cue.end)) - 0.1);
      expect(result.introLoudness).toBeLessThan(0.005);
      const loud = result.cueLoudness.filter((value) => value > 0.01).length;
      expect(loud / result.cueLoudness.length).toBeGreaterThan(0.9);
      expect(cues[0]!.start).toBeGreaterThanOrEqual(INTRO_SECONDS);
    });
  }
}
