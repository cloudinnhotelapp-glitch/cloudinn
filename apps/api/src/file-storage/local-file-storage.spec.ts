// Unit tests for the local private storage adapter: store/read/delete, atomic writes, and refusal of unsafe keys.
import { existsSync, readdirSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { InvalidStorageKeyError } from './file-storage.js';
import { LocalFileStorage } from './local-file-storage.js';

describe('LocalFileStorage', () => {
  let root: string;
  let storage: LocalFileStorage;

  // Uses a fresh temporary folder for every test.
  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'cloudinn-storage-unit-'));
    storage = new LocalFileStorage(root);
  });

  // Removes the temporary folder.
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  // Proves bytes round-trip, no temporary file is left behind, and deleting is idempotent.
  it('stores, reads, and deletes files', async () => {
    const key = 'guest-documents/business-1/0b1e7c9a-0000-4000-8000-000000000001';
    await storage.put(key, Buffer.from('hello'));
    expect((await storage.read(key))!.toString()).toBe('hello');
    expect(readdirSync(path.join(root, 'guest-documents', 'business-1'))).toEqual(['0b1e7c9a-0000-4000-8000-000000000001']);
    await storage.delete(key);
    expect(await storage.read(key)).toBeNull();
    await expect(storage.delete(key)).resolves.toBeUndefined();
  });

  // Proves a file on disk is stored without loading it whole, its size is known, and byte ranges stream (Video Tutorials,
  // owner request 2026-12-05).
  it('stores files from disk and streams byte ranges', async () => {
    const source = path.join(root, 'upload-source');
    await writeFile(source, '0123456789');
    const key = 'video-tutorials/videos/0b1e7c9a-0000-4000-8000-000000000002';
    await storage.putFile(key, source);
    expect(await storage.size(key)).toBe(10);
    const read = async (range?: { start: number; end: number }) => {
      const stream = (await storage.openRead(key, range))!;
      const parts: Buffer[] = [];
      for await (const part of stream) parts.push(part as Buffer);
      return Buffer.concat(parts).toString();
    };
    expect(await read()).toBe('0123456789');
    expect(await read({ start: 2, end: 5 })).toBe('2345');
    expect(await storage.size('video-tutorials/videos/missing')).toBeNull();
    expect(await storage.openRead('video-tutorials/videos/missing')).toBeNull();
    await expect(storage.putFile('../outside', source)).rejects.toBeInstanceOf(InvalidStorageKeyError);
  });

  // Proves keys that could escape the root folder or carry file names are refused before touching the disk.
  it('refuses unsafe keys', async () => {
    for (const key of ['../outside', 'a/../../outside', '/etc/passwd', 'C:\\Windows\\x', 'a//b', 'name.pdf', 'UPPER', '', 'a/b/c/d/e/f/g']) {
      await expect(storage.put(key, Buffer.from('x'))).rejects.toBeInstanceOf(InvalidStorageKeyError);
      await expect(storage.read(key)).rejects.toBeInstanceOf(InvalidStorageKeyError);
    }
    expect(existsSync(path.join(root, '..', 'outside'))).toBe(false);
  });
});
