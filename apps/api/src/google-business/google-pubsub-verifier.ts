// Verifies the OIDC token Google Cloud Pub/Sub attaches to each push request (owner request 2026-12-11), as Google
// requires for authenticated push subscriptions: an RS256 JWT signed by one of Google's published keys, issued by
// accounts.google.com, for the configured audience, by the configured service account (with a verified e-mail), and not
// expired. Uses Node's crypto only (no extra dependency); Google's keys are cached for an hour.
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createPublicKey, createVerify, type JsonWebKey } from 'node:crypto';
import type { Env } from '../config/env.validation.js';

const ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);
const KEYS_TTL_MS = 60 * 60 * 1000;
const CLOCK_SKEW_SECONDS = 60;

interface JwtHeader {
  alg?: string;
  kid?: string;
}
interface JwtClaims {
  iss?: string;
  aud?: string;
  email?: string;
  email_verified?: boolean;
  exp?: number;
  iat?: number;
}

function decodePart<T>(part: string): T | null {
  try {
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

@Injectable()
export class GooglePubSubVerifier {
  private keys: { at: number; byKid: Map<string, JsonWebKey> } | null = null;

  constructor(private readonly config: ConfigService<Env, true>) {}

  /** True when push requests can be verified (audience and service account configured). */
  configured(): boolean {
    return Boolean(this.config.get('GOOGLE_PUBSUB_AUDIENCE', { infer: true }) && this.config.get('GOOGLE_PUBSUB_SERVICE_ACCOUNT', { infer: true }));
  }

  /** Throws when the Authorization header does not carry a valid token for this endpoint. */
  async verify(authorization: string | undefined): Promise<void> {
    const audience = this.config.get('GOOGLE_PUBSUB_AUDIENCE', { infer: true });
    const serviceAccount = this.config.get('GOOGLE_PUBSUB_SERVICE_ACCOUNT', { infer: true });
    if (!audience || !serviceAccount) throw new Error('Pub/Sub push verification is not configured.');
    const token = /^Bearer (.+)$/.exec(authorization ?? '')?.[1];
    if (!token) throw new Error('No bearer token.');
    const parts = token.split('.');
    if (parts.length !== 3) throw new Error('Malformed token.');
    const [h, p, s] = parts as [string, string, string];
    const header = decodePart<JwtHeader>(h);
    const claims = decodePart<JwtClaims>(p);
    if (!header || !claims || header.alg !== 'RS256' || !header.kid) throw new Error('Unsupported token.');
    const jwk = await this.key(header.kid);
    if (!jwk) throw new Error('Unknown signing key.');
    const verifier = createVerify('RSA-SHA256');
    verifier.update(`${h}.${p}`);
    if (!verifier.verify(createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(s, 'base64url'))) throw new Error('Bad signature.');
    const now = Math.floor(Date.now() / 1000);
    if (!claims.iss || !ISSUERS.has(claims.iss)) throw new Error('Wrong issuer.');
    if (claims.aud !== audience) throw new Error('Wrong audience.');
    if (claims.email !== serviceAccount || claims.email_verified !== true) throw new Error('Wrong service account.');
    if (!claims.exp || claims.exp + CLOCK_SKEW_SECONDS < now) throw new Error('Expired token.');
    if (claims.iat && claims.iat - CLOCK_SKEW_SECONDS > now) throw new Error('Token from the future.');
  }

  private async key(kid: string): Promise<JsonWebKey | null> {
    if (!this.keys || Date.now() - this.keys.at > KEYS_TTL_MS || !this.keys.byKid.has(kid)) {
      const response = await fetch(this.config.get('GOOGLE_OAUTH_CERTS_URL', { infer: true }), { signal: AbortSignal.timeout(10_000) });
      if (!response.ok) throw new Error('Google keys unavailable.');
      const body = (await response.json()) as { keys?: (JsonWebKey & { kid?: string })[] };
      this.keys = { at: Date.now(), byKid: new Map((body.keys ?? []).filter((k) => k.kid).map((k) => [k.kid!, k])) };
    }
    return this.keys.byKid.get(kid) ?? null;
  }
}
