import { createHmac } from 'node:crypto';
import { SYNC_TOLERANCE_SECONDES } from '@pointage/shared';
import { safeEqual } from '../lib/crypto.js';

/** HMAC-SHA256 over `${timestamp}.${rawBody}` (the timestamp is signed: no replay with a new date). */
export function signer(secret: string, timestamp: number, rawBody: string): string {
  return 'sha256=' + createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
}

export function verifierSignature(
  secret: string,
  headers: { signature?: string; timestamp?: string },
  rawBody: string,
  nowMs = Date.now(),
): 'OK' | 'HORODATAGE' | 'SIGNATURE' {
  const ts = Number(headers.timestamp);
  if (!Number.isInteger(ts) || Math.abs(nowMs / 1000 - ts) > SYNC_TOLERANCE_SECONDES) return 'HORODATAGE';
  if (!headers.signature || !safeEqual(headers.signature, signer(secret, ts, rawBody))) return 'SIGNATURE';
  return 'OK';
}
