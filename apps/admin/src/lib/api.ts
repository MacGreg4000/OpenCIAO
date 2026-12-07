export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

/** Same-origin JSON call to the Pointage API (session cookie sent automatically). */
export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api/admin${path}`, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    credentials: 'same-origin',
    headers: init.body ? { 'Content-Type': 'application/json' } : {},
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, data?.erreur?.code ?? 'ERREUR', data?.erreur?.message ?? 'Erreur');
  }
  return data as T;
}

export type Etape = 'OK' | 'TOTP_ENROLEMENT' | 'TOTP_VERIFICATION';
export interface Me {
  utilisateur: { id: string; email: string; nom: string | null; role: string; totpActif: boolean };
  organisation: { id: string; nom: string; onssEnv: string };
}
