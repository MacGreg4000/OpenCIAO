import { createPrivateKey, randomUUID, sign, type KeyObject } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../lib/config.js';
import { OnssAuthError, OnssTransientError } from './errors.js';

/**
 * OAuth 2.0 client credentials with a signed JWT client assertion (RFC 7521 / 7523),
 * as required by the Social Security OAuth server (REST documentation, "Obtaining an
 * access token"). iss = sub = Chaman Client ID, aud = token URL. Tokens last 10 min;
 * renew when less than 1 min remains.
 */
export interface OnssCredentials {
  clientId: string;
  privateKey: KeyObject;
}

const b64url = (input: Buffer | string) => Buffer.from(input).toString('base64url');

export function buildClientAssertion(creds: OnssCredentials, tokenUrl: string, nowMs = Date.now()): string {
  const iat = Math.floor(nowMs / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const claims = { iss: creds.clientId, sub: creds.clientId, aud: tokenUrl, jti: randomUUID(), iat, nbf: iat, exp: iat + 120 };
  const input = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;
  const signature = sign('RSA-SHA256', Buffer.from(input), creds.privateKey);
  return `${input}.${b64url(signature)}`;
}

/** Loads the PEM private key named by Organisation.certificatRef from ONSS_KEYS_DIR. */
export async function loadPrivateKey(certificatRef: string): Promise<KeyObject> {
  // A bare file name only: no path traversal out of the secrets directory.
  if (path.basename(certificatRef) !== certificatRef) throw new OnssAuthError('certificatRef must be a file name');
  const pem = await readFile(path.join(config.ONSS_KEYS_DIR, certificatRef), 'utf8');
  return createPrivateKey(pem);
}

interface CachedToken {
  token: string;
  expiresAt: number;
}

export class OnssTokenProvider {
  private cache: CachedToken | null = null;
  private inflight: Promise<string> | null = null;

  constructor(
    private readonly creds: OnssCredentials,
    private readonly tokenUrl = config.ONSS_TOKEN_URL,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async getToken(): Promise<string> {
    if (this.cache && this.cache.expiresAt - Date.now() > 60_000) return this.cache.token;
    this.inflight ??= this.fetchToken().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  /** Drop the cached token (e.g. after a 401 from the API). */
  invalidate() {
    this.cache = null;
  }

  private async fetchToken(): Promise<string> {
    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
      client_assertion: buildClientAssertion(this.creds, this.tokenUrl),
    });
    if (config.ONSS_SCOPE) body.set('scope', config.ONSS_SCOPE);
    let res: Response;
    try {
      res = await this.fetchImpl(this.tokenUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body,
        signal: AbortSignal.timeout(15_000),
      });
    } catch (e) {
      throw new OnssTransientError(`OAuth token request failed: ${(e as Error).message}`);
    }
    const text = await res.text();
    if (res.status >= 500) throw new OnssTransientError(`OAuth server error ${res.status}`);
    if (!res.ok) throw new OnssAuthError(`OAuth token refused (${res.status}): ${text.slice(0, 300)}`);
    const json = JSON.parse(text) as { access_token?: string; expires_in?: number };
    if (!json.access_token) throw new OnssAuthError('OAuth response without access_token');
    this.cache = { token: json.access_token, expiresAt: Date.now() + (json.expires_in ?? 600) * 1000 };
    return json.access_token;
  }
}
