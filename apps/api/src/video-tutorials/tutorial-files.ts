// Server-side checks for Video Tutorials files (owner request 2026-12-05). As with guest documents, nothing the browser says
// is trusted on its own: a video's extension, reported type, and first bytes must agree (MP4 or WebM); subtitles must be
// WebVTT (or SubRip, converted to WebVTT) text in UTF-8. Large videos arrive as a temporary file on disk and are checked
// there, never loaded into memory whole. Also parses HTTP Range headers for streaming.
import { BadRequestException, CallHandler, ExecutionContext, Injectable, mixin, type NestInterceptor, PayloadTooLargeException, type Type } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { mkdirSync } from 'node:fs';
import { open } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Observable } from 'rxjs';
import type { TutorialVideoContentType } from '@hms/shared';

// A video upload kept as a temporary file by the multipart parser.
export interface DiskUploadedFile {
  originalname: string;
  mimetype: string;
  size: number;
  path: string;
}

// The folder for temporary upload files (removed after each request).
export const UPLOAD_TEMP_DIR = path.join(os.tmpdir(), 'cloudinn-uploads');

// Builds an interceptor that writes one uploaded file to a temporary file, at most the given size, with a few text fields.
export function diskFileUpload(field: string, maxBytes: number): Type<NestInterceptor> {
  mkdirSync(UPLOAD_TEMP_DIR, { recursive: true });
  const Base = FileInterceptor(field, { dest: UPLOAD_TEMP_DIR, limits: { fileSize: maxBytes, files: 1, fields: 8, fieldSize: 2048, parts: 10 } });

  // Same as the multipart interceptor, with a readable message for files over the size limit.
  @Injectable()
  class DiskUpload extends Base {
    // Runs the parser and replaces its generic "File too large" message.
    override async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
      try {
        return await super.intercept(context, next);
      } catch (error) {
        if (error instanceof PayloadTooLargeException) throw new PayloadTooLargeException(`The file is larger than ${Math.round(maxBytes / (1024 * 1024))} MB.`);
        throw error;
      }
    }
  }
  return mixin(DiskUpload);
}

// Message for any video that is not MP4 or WebM.
export const VIDEO_ONLY = 'Only MP4 and WebM video files can be uploaded.';

// Extensions and browser-reported types accepted for each video kind.
const VIDEO_EXTENSIONS: Record<TutorialVideoContentType, readonly string[]> = { 'video/mp4': ['.mp4', '.m4v'], 'video/webm': ['.webm'] };
const VIDEO_BROWSER_TYPES: Record<TutorialVideoContentType, readonly string[]> = { 'video/mp4': ['video/mp4', 'video/x-m4v'], 'video/webm': ['video/webm'] };

// Finds the real video kind from the first bytes: MP4 has "ftyp" at byte 4, WebM starts with the EBML header.
export function detectVideoType(head: Buffer): TutorialVideoContentType | null {
  if (head.length >= 12 && head.subarray(4, 8).toString('latin1') === 'ftyp') return 'video/mp4';
  if (head.length >= 4 && head.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return 'video/webm';
  return null;
}

// Checks an uploaded video on disk and returns its verified type (throws a readable 400 error otherwise).
export async function verifyVideoFile(file: DiskUploadedFile | undefined): Promise<TutorialVideoContentType> {
  if (!file?.path) throw new BadRequestException(['Choose a video file to upload.']);
  if (file.size === 0) throw new BadRequestException(['The file is empty.']);
  const handle = await open(file.path, 'r');
  const head = Buffer.alloc(16);
  try {
    await handle.read(head, 0, 16, 0);
  } finally {
    await handle.close();
  }
  const detected = detectVideoType(head);
  const name = file.originalname.toLowerCase();
  const extension = name.includes('.') ? name.slice(name.lastIndexOf('.')) : '';
  if (!detected || !Object.values(VIDEO_EXTENSIONS).some((list) => list.includes(extension))) throw new BadRequestException([VIDEO_ONLY]);
  if (!VIDEO_EXTENSIONS[detected].includes(extension) || !VIDEO_BROWSER_TYPES[detected].includes(file.mimetype.toLowerCase())) {
    throw new BadRequestException(['The file’s content does not match its name or type. Upload the original MP4 or WebM file.']);
  }
  return detected;
}

// Message for subtitles that are not WebVTT or SubRip text.
export const SUBTITLES_ONLY = 'Subtitles must be a WebVTT (.vtt) or SubRip (.srt) text file.';

// Checks uploaded subtitles and returns them as WebVTT text (SubRip is converted).
export function subtitlesToWebVtt(file: { originalname: string; buffer: Buffer } | undefined): string {
  if (!file || !Buffer.isBuffer(file.buffer)) throw new BadRequestException(['Choose a subtitle file to upload.']);
  if (file.buffer.length === 0) throw new BadRequestException(['The file is empty.']);
  const name = file.originalname.toLowerCase();
  const extension = name.includes('.') ? name.slice(name.lastIndexOf('.')) : '';
  if (extension !== '.vtt' && extension !== '.srt') throw new BadRequestException([SUBTITLES_ONLY]);
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(file.buffer);
  } catch {
    throw new BadRequestException(['Subtitles must be saved as UTF-8 text (needed for Malayalam).']);
  }
  if (text.includes('\u0000')) throw new BadRequestException([SUBTITLES_ONLY]);
  text = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  if (extension === '.vtt') {
    if (!/^WEBVTT(?:[ \t].*)?(?:\n|$)/.test(text)) throw new BadRequestException(['A WebVTT file must start with the line "WEBVTT".']);
    return text;
  }
  // SubRip: cue times use a comma before the milliseconds; WebVTT uses a dot.
  if (!/\d{2}:\d{2}:\d{2},\d{3} --> \d{2}:\d{2}:\d{2},\d{3}/.test(text)) throw new BadRequestException([SUBTITLES_ONLY]);
  return `WEBVTT\n\n${text.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')}`;
}

// A single byte range of a file of the given size, from a "Range: bytes=..." header; null when the header is missing or
// not a single byte range (the whole file is sent), 'unsatisfiable' when it lies outside the file.
export function parseRange(header: string | undefined, size: number): { start: number; end: number } | null | 'unsatisfiable' {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (match[1] === '' && match[2] === '')) return null;
  if (size === 0) return 'unsatisfiable';
  if (match[1] === '') {
    const suffix = Number(match[2]);
    if (suffix === 0) return 'unsatisfiable';
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(match[1]);
  const end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
  if (start >= size || end < start) return 'unsatisfiable';
  return { start, end };
}
