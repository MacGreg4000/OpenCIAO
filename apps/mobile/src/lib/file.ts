import type { PointageRequest } from '@pointage/shared';
import { delaiRelanceMs, issueEnvoi } from '../logic/envoi';
import { appel, ErreurApi, type PointageServeur } from './api';
import { insererLigne, lireLigne, lignesEnAttente, marquerEnvoye, marquerRefuse, reporter, toutesLignes } from './db';

/**
 * Offline queue (SPEC §8.3, §8.6). Every clock event is written here first, with
 * its real time, then sent. Sent oldest first and in order (an OUT never overtakes
 * its IN). Resending is safe: the server is idempotent on idLocal.
 */
export type { EtatLigne, LigneFile } from './db';

type Evenement = { revoque?: boolean; envoye?: boolean };
type Ecouteur = (e: Evenement) => void;
const ecouteurs = new Set<Ecouteur>();
export function ecouterFile(f: Ecouteur) {
  ecouteurs.add(f);
  return () => void ecouteurs.delete(f);
}
const prevenir = (e: Evenement = {}) => ecouteurs.forEach((f) => f(e));

export async function ajouter(corps: Omit<PointageRequest, 'envoyeLe'>, chantierNom: string) {
  await insererLigne({ id_local: corps.idLocal, corps: JSON.stringify(corps), chantier_nom: chantierNom, type: corps.type, horodatage: corps.horodatage, cree_le: Date.now() });
  prevenir();
}

let enCours: Promise<void> | null = null;

/** Tries to send what is due. Safe to call often (a single run at a time). */
export function envoyer(force = false): Promise<void> {
  enCours ??= (async () => {
    let envoye = false;
    try {
      for (const l of await lignesEnAttente()) {
        if (!force && l.prochain_essai > Date.now()) break; // keep the order
        const corps = { ...(JSON.parse(l.corps) as PointageRequest), envoyeLe: new Date().toISOString() };
        let status: number | null;
        let code: string | null = null;
        let pointage: PointageServeur | null = null;
        try {
          pointage = (await appel<{ pointage: PointageServeur }>('/pointages', { body: corps })).pointage;
          status = 201;
        } catch (e) {
          status = e instanceof ErreurApi ? e.status : null;
          code = e instanceof ErreurApi ? e.code : 'RESEAU';
        }
        const issue = issueEnvoi(status);
        if (issue === 'ENVOYE') {
          await marquerEnvoye(l.id_local, pointage!.statut);
          envoye = true;
        } else if (issue === 'REFUSE') {
          await marquerRefuse(l.id_local, code);
        } else if (issue === 'APPAREIL_REVOQUE') {
          prevenir({ revoque: true });
          return;
        } else {
          const t = l.tentatives + 1;
          await reporter(l.id_local, t, Date.now() + delaiRelanceMs(t), code);
          break;
        }
      }
    } finally {
      prevenir({ envoye });
      enCours = null;
    }
  })();
  return enCours;
}

export const lignes = (limite = 50) => toutesLignes(limite);

export async function enAttente(): Promise<{ nombre: number; plusAncien: number | null }> {
  const l = await lignesEnAttente();
  return { nombre: l.length, plusAncien: l[0] ? new Date(l[0].horodatage).getTime() : null };
}

export const ligne = (idLocal: string) => lireLigne(idLocal);

/** Last event known on the phone (sent or not): the source of truth for IN/OUT offline. */
export async function dernierLocal() {
  return (await toutesLignes(20)).find((l) => l.etat !== 'REFUSE') ?? null;
}
