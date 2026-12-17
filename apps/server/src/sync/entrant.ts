import {
  nissValide,
  SCHEMAS_ENTRANTS,
  type EntiteEntrante,
  type StatutChantier,
} from '@pointage/shared';
import type { Employeur, Prisma } from '@prisma/client';
import type { z } from 'zod';
import { encryptNiss, hashNiss } from '../lib/crypto.js';
import { journaliser } from '../lib/journal.js';
import type { Tx } from '../lib/prisma.js';
import { normaliserBce } from '../onss/mapping.js';
import { chantierSortant, emettre, intervenantSortant } from './outbox.js';
import { SOURCES } from './sources.js';

/**
 * Applies one OpenBTP entity change to Pointage (webhook or catch-up pull).
 * Field ownership (SPEC §7.1): only OpenBTP-owned fields are written; fields owned
 * by Pointage that appear in the payload are ignored and journaled.
 */
export class EntreeInvalide extends Error {}
type Resultat = 'APPLIQUE' | 'IGNORE';

export interface ChangementEntrant {
  organisationId: string;
  entite: EntiteEntrante;
  operation: 'UPSERT' | 'DELETE';
  id: string;
  majLe: Date;
  donnees: Record<string, unknown> | null;
}

/** Keys owned by Pointage: OpenBTP must not change them. */
const CHAMPS_POINTAGE: Partial<Record<EntiteEntrante, string[]>> = {
  chantier: ['ciaoActif', 'envoiOnss', 'referenceCatena', 'geoLatitude', 'geoLongitude', 'geoRayonMetres', 'ciaoDebut', 'ciaoFin'],
  ouvrier: ['limosaReference', 'limosaDebut', 'limosaFin', 'langue', 'telephone', 'qualite'],
};

const ACTEUR = 'connecteur:openbtp';

export async function appliquerChangement(tx: Tx, c: ChangementEntrant): Promise<'APPLIQUE' | 'IGNORE'> {
  const ignores = (CHAMPS_POINTAGE[c.entite] ?? []).filter((k) => c.donnees && k in c.donnees);
  if (ignores.length) {
    await journaliser(tx, { organisationId: c.organisationId, acteur: ACTEUR, action: 'synchro.champ_non_maitre_ignore', cible: `${c.entite}:${c.id}`, details: { champs: ignores } });
  }
  switch (c.entite) {
    case 'sous-traitant':
      return sousTraitant(tx, c);
    case 'ouvrier-interne':
      return ouvrierInterne(tx, c);
    case 'ouvrier':
      return ouvrier(tx, c);
    case 'chantier':
      return chantier(tx, c);
    case 'affectation':
    case 'commande':
      return autorisation(tx, c);
  }
}

function parse<E extends EntiteEntrante>(entite: E, donnees: unknown): z.infer<(typeof SCHEMAS_ENTRANTS)[E]> {
  const r = SCHEMAS_ENTRANTS[entite].safeParse(donnees);
  if (!r.success) throw new EntreeInvalide(`${entite}: ${r.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
  return r.data as z.infer<(typeof SCHEMAS_ENTRANTS)[E]>;
}

/** Older than what we already applied (webhook arriving after the pull, or reordered). */
const perime = (majExterneLe: Date | null, majLe: Date) => majExterneLe !== null && majExterneLe > majLe;

// ---------- sous-traitant -> Employeur ----------

/** Raw OpenBTP "tva" -> Belgian BCE or foreign VAT. */
export function identifiantEmployeur(tva: string | null, pays: string | null) {
  const compact = (tva ?? '').toUpperCase().replace(/[\s.\-/]/g, '');
  if (!compact) return { type: 'SOUS_TRAITANT_BE' as const, numeroBce: null, numeroTvaEtranger: null, pays: pays ?? 'BE' };
  const be = /^(BE)?([01]?\d{9})$/.exec(compact);
  if (be && (!pays || pays.toUpperCase() === 'BE')) {
    return { type: 'SOUS_TRAITANT_BE' as const, numeroBce: normaliserBce(be[2]!), numeroTvaEtranger: null, pays: 'BE' };
  }
  const prefix = /^[A-Z]{2}/.exec(compact)?.[0] ?? null;
  return { type: 'SOUS_TRAITANT_ETRANGER' as const, numeroBce: null, numeroTvaEtranger: tva!.trim(), pays: pays?.toUpperCase() ?? prefix };
}

async function sousTraitant(tx: Tx, c: ChangementEntrant): Promise<Resultat> {
  const where = { organisationId_sourceExterne_idExterne: { organisationId: c.organisationId, sourceExterne: SOURCES.sousTraitant, idExterne: c.id } };
  const existing = await tx.employeur.findUnique({ where });
  if (c.operation === 'DELETE') {
    if (existing) await tx.employeur.update({ where: { id: existing.id }, data: { actif: false, majExterneLe: c.majLe } });
    return 'APPLIQUE';
  }
  if (existing && perime(existing.majExterneLe, c.majLe)) return 'IGNORE';
  const d = parse('sous-traitant', c.donnees);
  const ident = identifiantEmployeur(d.tva, d.pays);
  const data = {
    raisonSociale: d.nom,
    ...(existing?.type === 'INTERNE' ? {} : ident),
    emailContact: d.email,
    actif: d.actif,
    majExterneLe: c.majLe,
  };
  if (existing) await tx.employeur.update({ where: { id: existing.id }, data });
  else await tx.employeur.create({ data: { ...data, ...ident, organisationId: c.organisationId, sourceExterne: SOURCES.sousTraitant, idExterne: c.id } });
  return 'APPLIQUE';
}

// ---------- ouvrier interne -> Intervenant (master OpenBTP) ----------

async function employeurInterne(tx: Tx, organisationId: string): Promise<Employeur> {
  const found = await tx.employeur.findFirst({ where: { organisationId, type: 'INTERNE' }, orderBy: { createdAt: 'asc' } });
  if (found) return found;
  const org = await tx.organisation.findUniqueOrThrow({ where: { id: organisationId } });
  return tx.employeur.create({ data: { organisationId, raisonSociale: org.nom, type: 'INTERNE', numeroBce: org.numeroBce, pays: 'BE' } });
}

async function ouvrierInterne(tx: Tx, c: ChangementEntrant): Promise<Resultat> {
  const where = { organisationId_sourceExterne_idExterne: { organisationId: c.organisationId, sourceExterne: SOURCES.ouvrierInterne, idExterne: c.id } };
  let existing = await tx.intervenant.findUnique({ where });
  if (c.operation === 'DELETE') {
    if (existing) await tx.intervenant.update({ where: { id: existing.id }, data: { actif: false, majExterneLe: c.majLe } });
    return 'APPLIQUE';
  }
  if (existing && perime(existing.majExterneLe, c.majLe)) return 'IGNORE';
  const d = parse('ouvrier-interne', c.donnees);
  const niss = d.numeroNational && nissValide(d.numeroNational) ? d.numeroNational : null;
  const byNiss = niss ? await tx.intervenant.findUnique({ where: { organisationId_nissHash: { organisationId: c.organisationId, nissHash: hashNiss(niss) } } }) : null;
  let lie = false;
  // A worker already entered by hand in Pointage with the same NISS: link it instead of creating a duplicate.
  if (!existing && byNiss && !byNiss.sourceExterne) {
    existing = byNiss;
    lie = true;
  }
  // OpenBTP is the master of internal workers, NISS included, unless it belongs to someone else here.
  const nissLibre = !!niss && (!byNiss || byNiss.id === existing?.id);
  if (niss && !nissLibre) {
    await journaliser(tx, { organisationId: c.organisationId, acteur: ACTEUR, action: 'synchro.niss_deja_utilise', cible: `ouvrier-interne:${c.id}` });
  }
  const data = {
    nom: d.nom,
    prenom: d.prenom,
    telephone: d.telephone,
    email: d.email,
    actif: d.actif,
    majExterneLe: c.majLe,
    ...(nissLibre && niss ? { nissChiffre: encryptNiss(niss), nissHash: hashNiss(niss) } : {}),
    ...(lie ? { sourceExterne: SOURCES.ouvrierInterne, idExterne: c.id } : {}),
  };
  const intervenant = existing
    ? await tx.intervenant.update({ where: { id: existing.id }, data, include: { employeur: true } })
    : await tx.intervenant.create({
        data: {
          ...data,
          organisationId: c.organisationId,
          employeurId: (await employeurInterne(tx, c.organisationId)).id,
          qualite: 'SALARIE',
          sourceExterne: SOURCES.ouvrierInterne,
          idExterne: c.id,
        },
        include: { employeur: true },
      });
  if (!existing || lie) await emettre(tx, c.organisationId, 'intervenant', intervenant.id, intervenantSortant(intervenant));
  return 'APPLIQUE';
}

// ---------- ouvrier (subcontractor worker): master Pointage, bootstrap only ----------

function qualiteDepuisStatut(statut: string | null): string {
  const s = (statut ?? '').toUpperCase();
  if (s.includes('INDEPENDANT') || s.includes('ASSOCIE')) return 'INDEPENDANT';
  return 'SALARIE';
}

async function ouvrier(tx: Tx, c: ChangementEntrant): Promise<Resultat> {
  if (c.operation === 'DELETE') {
    // Pointage is the master of subcontractor workers: an OpenBTP deletion is only noted.
    await journaliser(tx, { organisationId: c.organisationId, acteur: ACTEUR, action: 'synchro.ouvrier_supprime_openbtp', cible: c.id });
    return 'IGNORE';
  }
  const d = parse('ouvrier', c.donnees);
  const niss = d.numeroNational && nissValide(d.numeroNational) ? d.numeroNational : null;
  const byExt = await tx.intervenant.findUnique({
    where: { organisationId_sourceExterne_idExterne: { organisationId: c.organisationId, sourceExterne: SOURCES.ouvrier, idExterne: c.id } },
  });
  if (byExt) {
    // Only fill a missing NISS; everything else belongs to Pointage.
    if (!byExt.nissChiffre && niss) {
      const clash = await tx.intervenant.findUnique({ where: { organisationId_nissHash: { organisationId: c.organisationId, nissHash: hashNiss(niss) } } });
      if (!clash) await tx.intervenant.update({ where: { id: byExt.id }, data: { nissChiffre: encryptNiss(niss), nissHash: hashNiss(niss) } });
    }
    return 'IGNORE';
  }
  // Link an existing Pointage worker with the same NISS.
  if (niss) {
    const byNiss = await tx.intervenant.findUnique({ where: { organisationId_nissHash: { organisationId: c.organisationId, nissHash: hashNiss(niss) } } });
    if (byNiss) {
      if (byNiss.sourceExterne && byNiss.sourceExterne !== SOURCES.ouvrier) return 'IGNORE';
      const linked = await tx.intervenant.update({
        where: { id: byNiss.id },
        data: { sourceExterne: SOURCES.ouvrier, idExterne: c.id, majExterneLe: c.majLe },
        include: { employeur: true },
      });
      await emettre(tx, c.organisationId, 'intervenant', linked.id, intervenantSortant(linked));
      return 'APPLIQUE';
    }
  }
  const employeur = await tx.employeur.findUnique({
    where: { organisationId_sourceExterne_idExterne: { organisationId: c.organisationId, sourceExterne: SOURCES.sousTraitant, idExterne: d.sousTraitantId } },
  });
  if (!employeur) throw new EntreeInvalide(`ouvrier ${c.id}: sous-traitant ${d.sousTraitantId} inconnu`);
  const created = await tx.intervenant.create({
    data: {
      organisationId: c.organisationId,
      employeurId: employeur.id,
      nom: d.nom,
      prenom: d.prenom,
      qualite: qualiteDepuisStatut(d.statut),
      langue: employeur.langue,
      ...(niss ? { nissChiffre: encryptNiss(niss), nissHash: hashNiss(niss) } : {}),
      sourceExterne: SOURCES.ouvrier,
      idExterne: c.id,
      majExterneLe: c.majLe,
    },
    include: { employeur: true },
  });
  await emettre(tx, c.organisationId, 'intervenant', created.id, intervenantSortant(created));
  return 'APPLIQUE';
}

// ---------- chantier ----------

/**
 * OpenBTP `Chantier.statut` -> Pointage status. OpenBTP values: EN_PREPARATION,
 * EN_COURS, TERMINE (A_VENIR is legacy, migrated to EN_PREPARATION).
 */
export function statutChantier(raw: string): StatutChantier {
  switch (raw.trim().toUpperCase()) {
    case 'EN_COURS':
      return 'EN_COURS';
    case 'TERMINE':
      return 'TERMINE';
    default:
      return 'PREPARATION';
  }
}

async function chantier(tx: Tx, c: ChangementEntrant): Promise<Resultat> {
  const where = { organisationId_sourceExterne_idExterne: { organisationId: c.organisationId, sourceExterne: SOURCES.chantier, idExterne: c.id } };
  const existing = await tx.chantier.findUnique({ where });
  if (c.operation === 'DELETE') {
    if (existing) await tx.chantier.update({ where: { id: existing.id }, data: { actif: false, majExterneLe: c.majLe } });
    return 'APPLIQUE';
  }
  if (existing && perime(existing.majExterneLe, c.majLe)) return 'IGNORE';
  const d = parse('chantier', c.donnees);
  const data = {
    nom: d.nom,
    client: d.client,
    adresse: d.adresse,
    statut: statutChantier(d.statut),
    montantHtva: d.montantHtva ?? null,
    numeroDeclaration: d.numeroIdentification,
    actif: true,
    majExterneLe: c.majLe,
  };
  if (existing) {
    await tx.chantier.update({ where: { id: existing.id }, data });
    return 'APPLIQUE';
  }
  const org = await tx.organisation.findUniqueOrThrow({ where: { id: c.organisationId } });
  const rayon = Number((org.parametres as Prisma.JsonObject | null)?.rayonParDefautMetres) || 150;
  const created = await tx.chantier.create({
    data: {
      ...data,
      organisationId: c.organisationId,
      sourceExterne: SOURCES.chantier,
      idExterne: c.id,
      // Initial value only: the site zone is then managed in Pointage.
      geoLatitude: d.latitude ?? null,
      geoLongitude: d.longitude ?? null,
      geoRayonMetres: rayon,
    },
  });
  await emettre(tx, c.organisationId, 'chantier', created.id, chantierSortant(created));
  return 'APPLIQUE';
}

// ---------- affectation / commande -> Autorisation ----------

async function autorisation(tx: Tx, c: ChangementEntrant): Promise<Resultat> {
  const source = c.entite === 'affectation' ? SOURCES.affectation : SOURCES.commande;
  const existing = await tx.autorisation.findFirst({
    where: { sourceExterne: source, idExterne: c.id, chantier: { organisationId: c.organisationId } },
  });
  if (c.operation === 'DELETE') {
    if (existing) await tx.autorisation.update({ where: { id: existing.id }, data: { actif: false } });
    return 'APPLIQUE';
  }
  const ext = (sourceExterne: string, idExterne: string) => ({
    organisationId_sourceExterne_idExterne: { organisationId: c.organisationId, sourceExterne, idExterne },
  });

  let chantierIdExt: string;
  let cible: { employeurId: string | null; intervenantId: string | null };
  let debut: Date | null = null;
  let fin: Date | null = null;
  let actif = true;
  if (c.entite === 'affectation') {
    const d = parse('affectation', c.donnees);
    chantierIdExt = d.chantierId;
    debut = d.debut ? new Date(d.debut) : null;
    fin = d.fin ? new Date(d.fin) : null;
    if (d.sousTraitantId) {
      const e = await tx.employeur.findUnique({ where: ext(SOURCES.sousTraitant, d.sousTraitantId) });
      if (!e) throw new EntreeInvalide(`affectation ${c.id}: sous-traitant ${d.sousTraitantId} inconnu`);
      cible = { employeurId: e.id, intervenantId: null };
    } else if (d.ouvrierInterneId) {
      const i = await tx.intervenant.findUnique({ where: ext(SOURCES.ouvrierInterne, d.ouvrierInterneId) });
      if (!i) throw new EntreeInvalide(`affectation ${c.id}: ouvrier interne ${d.ouvrierInterneId} inconnu`);
      cible = { employeurId: null, intervenantId: i.id };
    } else throw new EntreeInvalide(`affectation ${c.id}: ni sous-traitant ni ouvrier interne`);
  } else {
    const d = parse('commande', c.donnees);
    chantierIdExt = d.chantierId;
    const e = await tx.employeur.findUnique({ where: ext(SOURCES.sousTraitant, d.sousTraitantId) });
    if (!e) throw new EntreeInvalide(`commande ${c.id}: sous-traitant ${d.sousTraitantId} inconnu`);
    cible = { employeurId: e.id, intervenantId: null };
    actif = !/ANNUL|REFUS/i.test(d.statut ?? '');
  }
  const ch = await tx.chantier.findUnique({ where: ext(SOURCES.chantier, chantierIdExt) });
  if (!ch) throw new EntreeInvalide(`${c.entite} ${c.id}: chantier ${chantierIdExt} inconnu`);

  const data = {
    chantierId: ch.id,
    ...cible,
    origine: c.entite === 'affectation' ? 'PLANNING_OPENBTP' : 'COMMANDE_OPENBTP',
    debut,
    fin,
    actif,
  };
  if (existing) await tx.autorisation.update({ where: { id: existing.id }, data });
  else await tx.autorisation.create({ data: { ...data, sourceExterne: source, idExterne: c.id } });
  return 'APPLIQUE';
}
