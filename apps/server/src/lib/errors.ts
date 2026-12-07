/** Error carried to the HTTP layer with a status and a stable machine code. */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export const unauthorized = (msg = 'Non authentifié') => new HttpError(401, 'UNAUTHORIZED', msg);
export const forbidden = (msg = 'Accès refusé') => new HttpError(403, 'FORBIDDEN', msg);
export const notFound = (msg = 'Introuvable') => new HttpError(404, 'NOT_FOUND', msg);
