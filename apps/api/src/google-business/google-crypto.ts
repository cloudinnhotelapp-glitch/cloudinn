// Encryption of Google OAuth tokens at rest (AES-256-GCM) and hashing of one-time OAuth values (owner request 2026-12-11).
// The key is derived with HKDF from GOOGLE_TOKEN_ENCRYPTION_KEY, so it is separate from every other secret; changing the
// setting makes stored tokens unreadable, and the business is then asked to reconnect.
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';

const KEY_INFO = 'cloudinn:google-business-token:v1';

function keyFor(secret: string): Buffer {
  return Buffer.from(hkdfSync('sha256', secret, Buffer.alloc(0), KEY_INFO, 32));
}

/** base64 of a 12-byte IV, the 16-byte tag, and the ciphertext. */
export function encryptGoogleToken(secret: string, token: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFor(secret), iv);
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
}

/** The token, or null when it cannot be read (other key, or altered). */
export function decryptGoogleToken(secret: string, stored: string): string | null {
  try {
    const raw = Buffer.from(stored, 'base64');
    if (raw.length < 29) return null;
    const decipher = createDecipheriv('aes-256-gcm', keyFor(secret), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

/** A random URL-safe value (OAuth state, completion code). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** SHA-256 hex of a one-time value; only the hash is stored. */
export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
