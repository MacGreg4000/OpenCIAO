import { REGLES } from '@pointage/shared';
import { config } from '../lib/config.js';
import { OnssTokenProvider } from './auth.js';
import { OnssAuthError, OnssRequestError, OnssTransientError } from './errors.js';
import type {
  OnssCreationResult,
  OnssPresenceRegistration,
  OnssPresenceRegistrationInput,
  OnssProblem,
  OnssRefData,
} from './types.js';

export type OnssEnvironment = 'SIMULATION' | 'PRODUCTION';

export const baseUrlFor = (env: OnssEnvironment) => (env === 'PRODUCTION' ? config.ONSS_PROD_URL : config.ONSS_SIM_URL);

/**
 * Client for the REST presenceRegistration web service (OpenAPI 1.4.1, manual v1.4).
 * Never logs request bodies: they contain NISS numbers.
 */
export class OnssCiaoClient {
  constructor(
    private readonly tokens: OnssTokenProvider,
    private readonly baseUrl: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  /** POST /presenceRegistrations/registerInBulk — one result per item, same order. */
  async registerInBulk(items: OnssPresenceRegistrationInput[]): Promise<OnssCreationResult[]> {
    if (items.length === 0) return [];
    if (items.length > REGLES.maxEnvoiOnss) throw new Error(`registerInBulk: max ${REGLES.maxEnvoiOnss} items`);
    const body = await this.request<{ items?: OnssCreationResult[] } | OnssCreationResult[]>(
      'POST',
      '/presenceRegistrations/registerInBulk',
      { items },
    );
    // OpenAPI: { items: [...] }; the manual's example shows a bare array — accept both.
    const results = Array.isArray(body) ? body : (body.items ?? []);
    if (results.length !== items.length) {
      throw new OnssTransientError(`registerInBulk: ${results.length} results for ${items.length} items`);
    }
    return results;
  }

  /** GET /presenceRegistrations/{id} */
  getById(id: string): Promise<OnssPresenceRegistration> {
    if (!/^\d{1,19}$/.test(id)) throw new Error('Invalid ONSS id');
    return this.request('GET', `/presenceRegistrations/${id}`);
  }

  /** POST /presenceRegistrations/search (pageSize max 50). */
  search(criteria: Record<string, unknown>, page = 1, pageSize = 50) {
    return this.request<{ items?: OnssPresenceRegistration[]; total?: number; totalPages?: number }>(
      'POST',
      `/presenceRegistrations/search?page=${page}&pageSize=${Math.min(pageSize, 50)}`,
      { criteria },
    );
  }

  /** GET /refData/remarks — all remark codes with FR/NL/DE/EN labels. */
  async remarks(): Promise<OnssRefData[]> {
    const res = await this.request<{ items?: OnssRefData[] }>('GET', '/refData/remarks');
    return res.items ?? [];
  }

  private async request<T>(method: 'GET' | 'POST', path: string, body?: unknown, retried = false): Promise<T> {
    const token = await this.tokens.getToken();
    let res: Response;
    try {
      res = await this.fetchImpl(this.baseUrl + path, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json, application/problem+json',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(20_000),
      });
    } catch (e) {
      throw new OnssTransientError(`ONSS ${method} ${path}: ${(e as Error).message}`);
    }
    const text = await res.text();
    if (res.ok) return (text ? JSON.parse(text) : {}) as T;

    const problem = parseProblem(text);
    if (res.status === 401 && !retried) {
      // Expired/revoked token: retry once with a fresh one.
      this.tokens.invalidate();
      return this.request<T>(method, path, body, true);
    }
    if (res.status === 401 || res.status === 403) {
      throw new OnssAuthError(`ONSS ${res.status} on ${path}: ${problem?.detail ?? problem?.title ?? ''}`.trim());
    }
    if (res.status >= 500 || res.status === 429 || res.status === 408) {
      throw new OnssTransientError(`ONSS ${res.status} on ${path}`);
    }
    throw new OnssRequestError(`ONSS ${res.status} on ${path}: ${problem?.detail ?? problem?.title ?? ''}`.trim(), res.status, problem);
  }
}

function parseProblem(text: string): OnssProblem | null {
  try {
    return JSON.parse(text) as OnssProblem;
  } catch {
    return null;
  }
}
