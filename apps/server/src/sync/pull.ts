import { CHEMINS_OPENBTP, ENTITES_ENTRANTES, pageSyncSchema, type EntiteEntrante } from '@pointage/shared';
import type { Connecteur, Prisma } from '@prisma/client';
import { journaliser } from '../lib/journal.js';
import { logger } from '../lib/logger.js';
import { prisma } from '../lib/prisma.js';
import { ouvrir } from './connecteur.js';
import type { ChangementEntrant } from './entrant.js';
import { traiterEntrant } from './reception.js';
import { SOURCES } from './sources.js';

/**
 * Safety net (SPEC §7.2): every 5 min, read what changed in OpenBTP since the
 * stored cursor; every night (and on demand) read everything and deactivate what
 * disappeared. Entities are read in dependency order (ENTITES_ENTRANTES).
 */
const LIMITE = 200;
const MAX_PAGES = 50;

type Curseur = { majDepuis: string; apresId: string };
type Curseurs = Partial<Record<EntiteEntrante, Curseur>>;

export class OpenbtpIndisponible extends Error {}

async function lirePage(c: Connecteur, cleApi: string, entite: EntiteEntrante, curseur: Curseur | null, fetchImpl: typeof fetch) {
  const url = new URL(`${c.urlBase}/api/pointage-sync/${CHEMINS_OPENBTP[entite]}`);
  if (curseur) {
    url.searchParams.set('majDepuis', curseur.majDepuis);
    url.searchParams.set('apresId', curseur.apresId);
  }
  url.searchParams.set('limite', String(LIMITE));
  let res: Response;
  try {
    res = await fetchImpl(url, { headers: { Authorization: `Bearer ${cleApi}`, Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
  } catch (e) {
    throw new OpenbtpIndisponible(`${entite}: ${(e as Error).message}`);
  }
  if (!res.ok) throw new OpenbtpIndisponible(`${entite}: HTTP ${res.status}`);
  return pageSyncSchema.parse(await res.json());
}

/** Applies one pulled change; only failures are recorded (as ERREUR events). */
const appliquerEtTracer = (connecteur: Connecteur, c: ChangementEntrant, evenementId: string) =>
  traiterEntrant(connecteur, c, evenementId, { tracerSucces: false });

/** Incremental catch-up. Returns the number of changes read. */
export async function rattraper(connecteur: Connecteur, fetchImpl: typeof fetch = fetch, now = new Date()): Promise<number> {
  const { cleApi } = ouvrir(connecteur);
  const curseurs: Curseurs = { ...((connecteur.curseurs as Curseurs | null) ?? {}) };
  let total = 0;
  for (const entite of ENTITES_ENTRANTES) {
    for (let page = 0; page < MAX_PAGES; page++) {
      const res = await lirePage(connecteur, cleApi, entite, curseurs[entite] ?? null, fetchImpl);
      for (const item of res.items) {
        await appliquerEtTracer(
          connecteur,
          { organisationId: connecteur.organisationId, entite, operation: 'UPSERT', id: item.id, majLe: new Date(item.majLe), donnees: item.donnees },
          `pull:${entite}:${item.id}:${item.majLe}`,
        );
        curseurs[entite] = { majDepuis: item.majLe, apresId: item.id };
        total++;
      }
      // Save progress after each page (a crash resumes from here).
      await prisma.connecteur.update({ where: { id: connecteur.id }, data: { curseurs: curseurs as Prisma.InputJsonValue } });
      if (!res.suivant) break;
    }
  }
  await prisma.connecteur.update({ where: { id: connecteur.id }, data: { derniereSynchroReussie: now } });
  return total;
}

/** Full resync: read everything, apply, deactivate what no longer exists in OpenBTP (never delete). */
export async function resynchroniserTout(connecteur: Connecteur, fetchImpl: typeof fetch = fetch, now = new Date()) {
  const { cleApi } = ouvrir(connecteur);
  const vus: Record<EntiteEntrante, Set<string>> = Object.fromEntries(ENTITES_ENTRANTES.map((e) => [e, new Set<string>()])) as never;
  const curseurs: Curseurs = {};
  for (const entite of ENTITES_ENTRANTES) {
    let curseur: Curseur | null = null;
    for (;;) {
      const res = await lirePage(connecteur, cleApi, entite, curseur, fetchImpl);
      for (const item of res.items) {
        vus[entite].add(item.id);
        await appliquerEtTracer(
          connecteur,
          { organisationId: connecteur.organisationId, entite, operation: 'UPSERT', id: item.id, majLe: new Date(item.majLe), donnees: item.donnees },
          `full:${entite}:${item.id}:${item.majLe}`,
        );
        curseurs[entite] = { majDepuis: item.majLe, apresId: item.id };
      }
      if (!res.suivant) break;
      curseur = res.suivant;
    }
  }

  const orgId = connecteur.organisationId;
  const absent = (set: Set<string>) => ({ notIn: [...set] });
  const desactives = {
    employeurs: (await prisma.employeur.updateMany({ where: { organisationId: orgId, sourceExterne: SOURCES.sousTraitant, actif: true, idExterne: absent(vus['sous-traitant']) }, data: { actif: false } })).count,
    ouvriersInternes: (await prisma.intervenant.updateMany({ where: { organisationId: orgId, sourceExterne: SOURCES.ouvrierInterne, actif: true, idExterne: absent(vus['ouvrier-interne']) }, data: { actif: false } })).count,
    chantiers: (await prisma.chantier.updateMany({ where: { organisationId: orgId, sourceExterne: SOURCES.chantier, actif: true, idExterne: absent(vus.chantier) }, data: { actif: false } })).count,
    affectations: (await prisma.autorisation.updateMany({ where: { chantier: { organisationId: orgId }, sourceExterne: SOURCES.affectation, actif: true, idExterne: absent(vus.affectation) }, data: { actif: false } })).count,
    commandes: (await prisma.autorisation.updateMany({ where: { chantier: { organisationId: orgId }, sourceExterne: SOURCES.commande, actif: true, idExterne: absent(vus.commande) }, data: { actif: false } })).count,
  };
  await prisma.connecteur.update({
    where: { id: connecteur.id },
    data: { curseurs: curseurs as Prisma.InputJsonValue, derniereSynchroComplete: now, derniereSynchroReussie: now },
  });
  await journaliser(prisma, {
    organisationId: orgId,
    acteur: 'systeme',
    action: 'synchro.complete',
    details: { lus: Object.fromEntries(Object.entries(vus).map(([k, v]) => [k, v.size])), desactives },
  });
  logger.info({ connecteurId: connecteur.id, desactives }, 'OpenBTP full resync done');
  return { lus: Object.fromEntries(Object.entries(vus).map(([k, v]) => [k, v.size])), desactives };
}
