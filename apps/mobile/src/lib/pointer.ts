import * as Crypto from 'expo-crypto';
import type { Etat } from './api';
import { ajouter, dernierLocal, envoyer, ligne } from './file';
import type { EvenementConnu } from '../logic/etat';
import type { Position } from '../logic/zone';

/** Server view of the last event, in the shape used by etatCourant(). */
export function evenementServeur(e: Etat | null): EvenementConnu | null {
  if (!e) return null;
  if (e.pointeIn) return { type: 'IN', horodatage: e.depuis, chantierId: e.chantier.id, chantierNom: e.chantier.nom };
  const d = e.dernierPointage;
  return d ? { type: d.type, horodatage: d.horodatage, chantierId: d.chantierId, chantierNom: d.chantierNom ?? null } : null;
}

export async function evenementLocal(): Promise<EvenementConnu | null> {
  const l = await dernierLocal();
  if (!l) return null;
  const corps = JSON.parse(l.corps) as { chantierId: string };
  return { type: l.type, horodatage: l.horodatage, chantierId: corps.chantierId, chantierNom: l.chantier_nom };
}

export type Issue = { etat: 'ENVOYE'; statut: string } | { etat: 'EN_ATTENTE' } | { etat: 'REFUSE'; code: string };

const ATTENTE_ENVOI_MS = 6_000;

/**
 * Writes the clock event to the queue first (the real time is kept even offline),
 * then tries to send it for a few seconds to show the result right away.
 */
export async function pointer(
  type: 'IN' | 'OUT',
  chantier: { id: string; nom: string },
  p: Position,
  horodatage: Date,
  source: 'MANUEL' | 'NOTIFICATION' = 'MANUEL',
): Promise<{ idLocal: string; issue: Issue }> {
  const idLocal = Crypto.randomUUID();
  await ajouter(
    {
      idLocal,
      chantierId: chantier.id,
      type,
      horodatage: horodatage.toISOString(),
      latitude: p.latitude,
      longitude: p.longitude,
      precision: p.precision,
      source,
      positionSimulee: p.simulee,
    },
    chantier.nom,
  );
  const fin = Date.now() + ATTENTE_ENVOI_MS;
  // A send already running may have started before this event: try twice.
  for (let i = 0; i < 2 && Date.now() < fin; i++) {
    await Promise.race([envoyer(true), new Promise((r) => setTimeout(r, Math.max(0, fin - Date.now())))]);
    const l = await ligne(idLocal);
    if (l?.etat === 'ENVOYE') return { idLocal, issue: { etat: 'ENVOYE', statut: l.statut_serveur ?? '' } };
    if (l?.etat === 'REFUSE') return { idLocal, issue: { etat: 'REFUSE', code: l.erreur ?? 'INCONNUE' } };
    if (l && l.tentatives > 0) break; // network down: no use waiting
  }
  return { idLocal, issue: { etat: 'EN_ATTENTE' } };
}
