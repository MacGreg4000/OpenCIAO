/** What to do with a queued clock event after a send attempt. */
export type Issue = 'ENVOYE' | 'REESSAYER' | 'REFUSE' | 'APPAREIL_REVOQUE';

export function issueEnvoi(status: number | null): Issue {
  if (status === null) return 'REESSAYER'; // network error / timeout
  if (status === 200 || status === 201) return 'ENVOYE';
  if (status === 401) return 'APPAREIL_REVOQUE';
  if (status === 408 || status === 429 || status >= 500) return 'REESSAYER';
  return 'REFUSE'; // 400, 403, 409, 422: the server will never accept it
}

/** Backoff: 5 s, 15 s, 30 s, then every 60 s. */
export function delaiRelanceMs(tentatives: number): number {
  return [5_000, 15_000, 30_000][tentatives - 1] ?? 60_000;
}

/** ONSS refuses registrations older than 10 min: warn after 8 min still waiting (SPEC §8.3). */
export const ALERTE_ATTENTE_MS = 8 * 60_000;

export function attenteTropLongue(plusAncienEnAttente: number | null, maintenant: number): boolean {
  return plusAncienEnAttente !== null && maintenant - plusAncienEnAttente > ALERTE_ATTENTE_MS;
}
