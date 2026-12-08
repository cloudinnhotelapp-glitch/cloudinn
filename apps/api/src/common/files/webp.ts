// Uploaded pictures are stored as compressed WebP (owner request 2026-12-08: "uploaded files like guest id and punch in
// punch out images, all uploaded files store in compressed format webp"). After the usual checks (extension, browser
// type, and first bytes agree), a JPG or PNG is turned upright by its camera orientation, made no larger than the
// profile's longest side, stripped of its metadata (camera, place), and saved as WebP. PDFs are kept as they are.
// Offer and advertisement pictures are not converted: WhatsApp only accepts JPG or PNG photos (owner decision 2026-12-08).
import { BadRequestException } from '@nestjs/common';
import sharp from 'sharp';

/** How much a kind of picture is reduced. */
export interface WebpProfile {
  /** Longest side in pixels (smaller pictures are not enlarged). */
  maxSide: number;
  /** WebP quality, 1–100. */
  quality: number;
}

/** Guest IDs, asset papers, receipts: large and sharp enough to read every line. */
export const DOCUMENT_WEBP: WebpProfile = { maxSide: 2400, quality: 85 };
/** Punch-in and punch-out photos: a face is enough. */
export const PHOTO_WEBP: WebpProfile = { maxSide: 1280, quality: 78 };
/** Website pictures and tutorial thumbnails: shown on screens. */
export const DISPLAY_WEBP: WebpProfile = { maxSide: 2000, quality: 80 };

/** A file as it is stored. */
export interface StoredUpload {
  content: Buffer;
  contentType: string;
  /** The original name with ".webp" when the picture was converted. */
  fileName: string;
}

const CONVERTED = new Set(['image/jpeg', 'image/png']);

// Huge pictures are refused before decoding (60 megapixels; a phone camera makes 12–50).
const MAX_INPUT_PIXELS = 60_000_000;

/** Converts one picture to WebP. */
export async function toWebp(content: Buffer, profile: WebpProfile): Promise<Buffer> {
  try {
    return await sharp(content, { failOn: 'error', limitInputPixels: MAX_INPUT_PIXELS }).rotate().resize({ width: profile.maxSide, height: profile.maxSide, fit: 'inside', withoutEnlargement: true }).webp({ quality: profile.quality, effort: 4 }).toBuffer();
  } catch {
    throw new BadRequestException(['The picture could not be read. Upload the original JPG or PNG file.']);
  }
}

/** The name shown for a converted file: the same name ending in ".webp". */
export function webpFileName(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return `${dot > 0 ? fileName.slice(0, dot) : fileName}.webp`;
}

/** A checked upload as it will be stored: JPG and PNG as WebP, anything else (PDF) unchanged. */
export async function compressUpload(content: Buffer, contentType: string, fileName: string, profile: WebpProfile): Promise<StoredUpload> {
  if (!CONVERTED.has(contentType)) return { content, contentType, fileName };
  return { content: await toWebp(content, profile), contentType: 'image/webp', fileName: webpFileName(fileName) };
}
