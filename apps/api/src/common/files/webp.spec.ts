// Unit tests for storing uploaded pictures as compressed WebP (owner request 2026-12-08).
import { BadRequestException } from '@nestjs/common';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { compressUpload, DOCUMENT_WEBP, PHOTO_WEBP, toWebp, webpFileName } from './webp.js';

const isWebp = (body: Buffer) => body.subarray(0, 4).toString('ascii') === 'RIFF' && body.subarray(8, 12).toString('ascii') === 'WEBP';

// A photo-like picture: a smooth gradient with a little grain, so PNG cannot shrink it the way it shrinks a flat colour.
async function photo(width: number, height: number, format: 'jpeg' | 'png', withMetadata = false) {
  const pixels = Buffer.alloc(width * height * 3);
  let seed = 12345;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let c = 0; c < 3; c++) {
        seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
        const grain = ((seed >>> 24) % 17) - 8;
        pixels[(y * width + x) * 3 + c] = Math.max(0, Math.min(255, Math.round((x / width) * 180 + (y / height) * 60 + c * 10 + grain)));
      }
    }
  }
  const image = sharp(pixels, { raw: { width, height, channels: 3 } });
  const withMeta = withMetadata ? image.withMetadata({ orientation: 6, exif: { IFD0: { Make: 'TestCam', Model: 'Phone 1' } } }) : image;
  return format === 'jpeg' ? withMeta.jpeg({ quality: 95 }).toBuffer() : withMeta.png().toBuffer();
}

describe('WebP storage', () => {
  it('converts a PNG to a smaller WebP and limits the longest side', async () => {
    const png = await photo(3000, 1500, 'png');
    const webp = await toWebp(png, DOCUMENT_WEBP);
    expect(isWebp(webp)).toBe(true);
    expect(webp.length).toBeLessThan(png.length);
    const meta = await sharp(webp).metadata();
    expect([meta.width, meta.height]).toEqual([2400, 1200]);
  });

  it('never enlarges small pictures', async () => {
    const meta = await sharp(await toWebp(await photo(40, 30, 'jpeg'), PHOTO_WEBP)).metadata();
    expect([meta.width, meta.height]).toEqual([40, 30]);
  });

  it('turns the picture upright and removes camera metadata', async () => {
    const jpeg = await photo(60, 20, 'jpeg', true);
    expect((await sharp(jpeg).metadata()).exif).toBeDefined();
    const meta = await sharp(await toWebp(jpeg, PHOTO_WEBP)).metadata();
    // Orientation 6 means the camera was turned: the stored picture is 20 wide and 60 tall, with no orientation or EXIF left.
    expect([meta.width, meta.height]).toEqual([20, 60]);
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
  });

  it('keeps PDFs unchanged and renames converted pictures', async () => {
    const pdf = Buffer.from('%PDF-1.7\n%%EOF\n');
    expect(await compressUpload(pdf, 'application/pdf', 'licence.pdf', DOCUMENT_WEBP)).toEqual({ content: pdf, contentType: 'application/pdf', fileName: 'licence.pdf' });
    const stored = await compressUpload(await photo(10, 10, 'png'), 'image/png', 'Passport scan.PNG', DOCUMENT_WEBP);
    expect(stored.contentType).toBe('image/webp');
    expect(stored.fileName).toBe('Passport scan.webp');
    expect(isWebp(stored.content)).toBe(true);
    expect(webpFileName('no-extension')).toBe('no-extension.webp');
    expect(webpFileName('.hidden')).toBe('.hidden.webp');
  });

  it('refuses a file that is not a readable picture', async () => {
    const broken = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('not-really-a-png')]);
    await expect(toWebp(broken, DOCUMENT_WEBP)).rejects.toBeInstanceOf(BadRequestException);
  });
});
