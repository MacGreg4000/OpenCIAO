import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { normaliserNiss } from '@pointage/shared';
import { config } from './config.js';

const ALGO = 'aes-256-gcm';

function key(hex: string): Buffer {
  return Buffer.from(hex, 'hex');
}

/** AES-256-GCM. Output: "v1:" + base64(iv | tag | ciphertext). */
export function encrypt(plain: string, keyHex: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGO, key(keyHex), iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return 'v1:' + Buffer.concat([iv, cipher.getAuthTag(), ct]).toString('base64');
}

export function decrypt(payload: string, keyHex: string): string {
  if (!payload.startsWith('v1:')) throw new Error('Unknown ciphertext version');
  const raw = Buffer.from(payload.slice(3), 'base64');
  const decipher = createDecipheriv(ALGO, key(keyHex), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
}

export const encryptNiss = (niss: string) => encrypt(normaliserNiss(niss), config.NISS_ENCRYPTION_KEY);
export const decryptNiss = (payload: string) => decrypt(payload, config.NISS_ENCRYPTION_KEY);
/** Keyed hash: a plain SHA of an 11-digit NISS is brute-forceable. */
export const hashNiss = (niss: string) =>
  createHmac('sha256', key(config.NISS_HASH_KEY)).update(normaliserNiss(niss)).digest('hex');

export const encryptTotpSecret = (s: string) => encrypt(s, config.TOTP_ENCRYPTION_KEY);
export const decryptTotpSecret = (s: string) => decrypt(s, config.TOTP_ENCRYPTION_KEY);

/** 256-bit random token, base64url. */
export const randomToken = () => randomBytes(32).toString('base64url');
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/** Activation code: 8 chars, no ambiguous characters (0/O, 1/I/L). */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function randomActivationCode(length = 8): string {
  const bytes = randomBytes(length * 2);
  let out = '';
  for (let i = 0; out.length < length && i < bytes.length; i++) {
    const b = bytes[i]!;
    if (b < 248) out += CODE_ALPHABET[b % CODE_ALPHABET.length]; // 248 = 31*8, unbiased
  }
  return out.length === length ? out : randomActivationCode(length);
}
