// MP4 copies of the tutorials (owner request 2026-12-08: "help center created video in mp4", "yes mp4 upload to local").
// The browser records WebM (compose.ts); iPhones play WebM poorly, so each video is also converted with ffmpeg to MP4:
// H.264 (High, yuv420p, 30 fps) and AAC sound, with the index at the start (+faststart) so playback and seeking start at
// once. ffmpeg is a separate program (winget install Gyan.FFmpeg); FFMPEG may name its full path.
import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';

// The ffmpeg program: FFMPEG if set, else "ffmpeg" on the PATH.
export function ffmpegPath(): string {
  return process.env.FFMPEG ?? 'ffmpeg';
}

/** Converts a WebM tutorial to MP4 next to it (same name, .mp4) and returns the MP4 path. */
export function toMp4(webmFile: string): string {
  const mp4File = webmFile.replace(/\.webm$/i, '.mp4');
  if (mp4File === webmFile) throw new Error(`Not a .webm file: ${webmFile}`);
  // prettier-ignore
  execFileSync(ffmpegPath(), [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-i', webmFile,
    // Exact colours (owner request 2026-12-08: "modern theme exact color"): the browser's WebM is full-range BT.709;
    // convert it to TV-range BT.709 and label the MP4 so, or browsers show the greens too bright (checked in Edge).
    '-vf', 'scale=in_range=pc:out_range=tv:in_color_matrix=bt709:out_color_matrix=bt709,format=yuv420p',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-fps_mode', 'cfr', '-r', '30',
    '-c:a', 'aac', '-b:a', '128k', '-ar', '48000',
    '-movflags', '+faststart',
    mp4File,
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  if (!existsSync(mp4File) || statSync(mp4File).size === 0) throw new Error(`ffmpeg made no MP4 from ${webmFile}`);
  return mp4File;
}

/** The length of a video in seconds, read with ffprobe (next to ffmpeg). */
export function videoSeconds(file: string): number {
  const ffprobe = ffmpegPath().replace(/ffmpeg(\.exe)?$/i, (_whole, exe: string | undefined) => `ffprobe${exe ?? ''}`);
  const out = execFileSync(ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' });
  return Number(out.trim());
}
