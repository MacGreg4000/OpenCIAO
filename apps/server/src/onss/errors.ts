import type { OnssProblem } from './types.js';

/** 401/403 or OAuth refusal: certificate, Chaman rights or configuration. Needs a human. */
export class OnssAuthError extends Error {
  readonly kind = 'auth';
}

/** Network, timeout, 5xx, 429: retry later. */
export class OnssTransientError extends Error {
  readonly kind = 'transient';
}

/** 400/404/422…: the request itself is wrong. */
export class OnssRequestError extends Error {
  readonly kind = 'request';
  constructor(
    message: string,
    public readonly status: number,
    public readonly problem: OnssProblem | null,
  ) {
    super(message);
  }
}
