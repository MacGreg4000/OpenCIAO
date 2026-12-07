/**
 * Web preview only (no SQLite without cross-origin isolation): same functions as
 * db.ts, kept in localStorage. Never used on phones.
 */
import type { LigneFile } from './db';

export type { EtatLigne, LigneFile } from './db';

const CLE_FILE = 'pointage.web.file';
const CLE_CACHE = 'pointage.web.cache';

const lireTout = (): LigneFile[] => JSON.parse(globalThis.localStorage?.getItem(CLE_FILE) ?? '[]') as LigneFile[];
const ecrireTout = (l: LigneFile[]) => globalThis.localStorage?.setItem(CLE_FILE, JSON.stringify(l));
const maj = (idLocal: string, champs: Partial<LigneFile>) => ecrireTout(lireTout().map((l) => (l.id_local === idLocal ? { ...l, ...champs } : l)));
const cache = (): Record<string, unknown> => JSON.parse(globalThis.localStorage?.getItem(CLE_CACHE) ?? '{}') as Record<string, unknown>;

export async function insererLigne(l: Pick<LigneFile, 'id_local' | 'corps' | 'chantier_nom' | 'type' | 'horodatage' | 'cree_le'>) {
  ecrireTout([...lireTout(), { ...l, etat: 'EN_ATTENTE', tentatives: 0, prochain_essai: 0, erreur: null, statut_serveur: null }]);
}

export async function lignesEnAttente() {
  return lireTout()
    .filter((l) => l.etat === 'EN_ATTENTE')
    .sort((a, b) => a.horodatage.localeCompare(b.horodatage) || a.cree_le - b.cree_le);
}

export const marquerEnvoye = async (idLocal: string, statut: string) => maj(idLocal, { etat: 'ENVOYE', statut_serveur: statut, erreur: null });
export const marquerRefuse = async (idLocal: string, code: string | null) => maj(idLocal, { etat: 'REFUSE', erreur: code });
export const reporter = async (idLocal: string, tentatives: number, prochainEssai: number, code: string | null) =>
  maj(idLocal, { tentatives, prochain_essai: prochainEssai, erreur: code });

export async function toutesLignes(limite: number) {
  return lireTout()
    .sort((a, b) => b.horodatage.localeCompare(a.horodatage))
    .slice(0, limite);
}

export const lireLigne = async (idLocal: string) => lireTout().find((l) => l.id_local === idLocal) ?? null;
export const lireCache = async <T,>(cle: string) => (cache()[cle] as T | undefined) ?? null;
export const ecrireCache = async (cle: string, valeur: unknown) => globalThis.localStorage?.setItem(CLE_CACHE, JSON.stringify({ ...cache(), [cle]: valeur }));

export async function viderBase() {
  globalThis.localStorage?.removeItem(CLE_CACHE);
  ecrireTout(lireTout().filter((l) => l.etat === 'EN_ATTENTE'));
}
