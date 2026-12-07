import * as SQLite from 'expo-sqlite';

/**
 * Local database: the offline queue of clock events (SPEC §8.3) and a cache of
 * the last known server data (sites, profile, history) for offline use.
 * The web preview uses db.web.ts (same functions, browser storage).
 */
export type EtatLigne = 'EN_ATTENTE' | 'ENVOYE' | 'REFUSE';

export interface LigneFile {
  id_local: string;
  corps: string;
  chantier_nom: string;
  type: 'IN' | 'OUT';
  horodatage: string;
  etat: EtatLigne;
  tentatives: number;
  prochain_essai: number;
  erreur: string | null;
  statut_serveur: string | null;
  cree_le: number;
}

let db: Promise<SQLite.SQLiteDatabase> | null = null;

function base(): Promise<SQLite.SQLiteDatabase> {
  db ??= (async () => {
    const d = await SQLite.openDatabaseAsync('pointage.db');
    await d.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS file_pointages (
        id_local TEXT PRIMARY KEY NOT NULL,
        corps TEXT NOT NULL,
        chantier_nom TEXT NOT NULL,
        type TEXT NOT NULL,
        horodatage TEXT NOT NULL,
        etat TEXT NOT NULL DEFAULT 'EN_ATTENTE',
        tentatives INTEGER NOT NULL DEFAULT 0,
        prochain_essai INTEGER NOT NULL DEFAULT 0,
        erreur TEXT,
        statut_serveur TEXT,
        cree_le INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS cache (cle TEXT PRIMARY KEY NOT NULL, valeur TEXT NOT NULL, maj INTEGER NOT NULL);
    `);
    return d;
  })();
  return db;
}

export async function insererLigne(l: Pick<LigneFile, 'id_local' | 'corps' | 'chantier_nom' | 'type' | 'horodatage' | 'cree_le'>) {
  await (await base()).runAsync(
    'INSERT INTO file_pointages (id_local, corps, chantier_nom, type, horodatage, cree_le) VALUES (?, ?, ?, ?, ?, ?)',
    [l.id_local, l.corps, l.chantier_nom, l.type, l.horodatage, l.cree_le],
  );
}

/** Waiting events, oldest first (send order). */
export async function lignesEnAttente(): Promise<LigneFile[]> {
  return (await base()).getAllAsync<LigneFile>("SELECT * FROM file_pointages WHERE etat = 'EN_ATTENTE' ORDER BY horodatage ASC, cree_le ASC");
}

export async function marquerEnvoye(idLocal: string, statut: string) {
  await (await base()).runAsync("UPDATE file_pointages SET etat = 'ENVOYE', statut_serveur = ?, erreur = NULL WHERE id_local = ?", [statut, idLocal]);
}

export async function marquerRefuse(idLocal: string, code: string | null) {
  await (await base()).runAsync("UPDATE file_pointages SET etat = 'REFUSE', erreur = ? WHERE id_local = ?", [code, idLocal]);
}

export async function reporter(idLocal: string, tentatives: number, prochainEssai: number, code: string | null) {
  await (await base()).runAsync('UPDATE file_pointages SET tentatives = ?, prochain_essai = ?, erreur = ? WHERE id_local = ?', [tentatives, prochainEssai, code, idLocal]);
}

/** Most recent first. */
export async function toutesLignes(limite: number): Promise<LigneFile[]> {
  return (await base()).getAllAsync<LigneFile>('SELECT * FROM file_pointages ORDER BY horodatage DESC LIMIT ?', [limite]);
}

export async function lireLigne(idLocal: string): Promise<LigneFile | null> {
  return (await base()).getFirstAsync<LigneFile>('SELECT * FROM file_pointages WHERE id_local = ?', [idLocal]);
}

export async function lireCache<T>(cle: string): Promise<T | null> {
  const r = await (await base()).getFirstAsync<{ valeur: string }>('SELECT valeur FROM cache WHERE cle = ?', [cle]);
  return r ? (JSON.parse(r.valeur) as T) : null;
}

export async function ecrireCache(cle: string, valeur: unknown) {
  await (await base()).runAsync('INSERT OR REPLACE INTO cache (cle, valeur, maj) VALUES (?, ?, ?)', [cle, JSON.stringify(valeur), Date.now()]);
}

/** Logout: cache and sent events go; events not yet sent stay (they are real clock events). */
export async function viderBase() {
  await (await base()).execAsync("DELETE FROM cache; DELETE FROM file_pointages WHERE etat != 'EN_ATTENTE';");
}
