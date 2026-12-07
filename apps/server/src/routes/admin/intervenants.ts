import { intervenantCreateSchema, intervenantsQuerySchema, intervenantUpdateSchema, masquerNiss } from '@pointage/shared';
import { Prisma } from '@prisma/client';
import express, { Router } from 'express';
import QRCode from 'qrcode';
import { config } from '../../lib/config.js';
import { decryptNiss, encryptNiss, hashNiss } from '../../lib/crypto.js';
import { HttpError, notFound } from '../../lib/errors.js';
import { journaliser } from '../../lib/journal.js';
import { prisma, type Tx } from '../../lib/prisma.js';
import { organisationIdOf } from '../../lib/tenant.js';
import { creerCodeActivation } from '../../services/activation.js';
import { ImportInvalide, importerIntervenants } from '../../services/importIntervenants.js';
import { emettre, intervenantSortant } from '../../sync/outbox.js';
import { SOURCES } from '../../sync/sources.js';
import { acteurAdmin, ecriture, iso, origine } from './common.js';

/** Workers (SPEC §12.2). The NISS is only ever shown masked. */
export const intervenantsRouter = Router();

const LIMOSA_ALERTE_JOURS = 15;
/** Owned by OpenBTP for internal workers synced from it (SPEC §7.1). */
const CHAMPS_OPENBTP_INTERNE = ['nom', 'prenom', 'telephone', 'email', 'actif', 'employeurId'];

type IntervenantAvecEmployeur = Prisma.IntervenantGetPayload<{ include: { employeur: true } }>;

function champsVerrouilles(i: { sourceExterne: string | null }) {
  return i.sourceExterne === SOURCES.ouvrierInterne ? CHAMPS_OPENBTP_INTERNE : [];
}

function dto(i: IntervenantAvecEmployeur & { _count?: { appareils: number } }, now = new Date()) {
  const limosaJours = i.limosaFin ? Math.floor((i.limosaFin.getTime() - now.getTime()) / 86_400_000) : null;
  return {
    id: i.id,
    nom: i.nom,
    prenom: i.prenom,
    nissMasque: i.nissChiffre ? masquerNiss(decryptNiss(i.nissChiffre)) : null,
    qualite: i.qualite,
    employeur: { id: i.employeur.id, raisonSociale: i.employeur.raisonSociale, type: i.employeur.type },
    limosaReference: i.limosaReference,
    limosaDebut: iso(i.limosaDebut),
    limosaFin: iso(i.limosaFin),
    limosaAlerte: limosaJours !== null && limosaJours <= LIMOSA_ALERTE_JOURS,
    telephone: i.telephone,
    email: i.email,
    langue: i.langue,
    actif: i.actif,
    origine: origine(i.sourceExterne),
    champsVerrouilles: champsVerrouilles(i),
    nbAppareils: i._count?.appareils ?? 0,
  };
}

async function trouver(organisationId: string, id: string) {
  const i = await prisma.intervenant.findFirst({ where: { id, organisationId }, include: { employeur: true } });
  if (!i) throw notFound('Intervenant introuvable');
  return i;
}

async function verifierEmployeur(tx: Tx, organisationId: string, employeurId: string) {
  const e = await tx.employeur.findFirst({ where: { id: employeurId, organisationId } });
  if (!e) throw new HttpError(400, 'EMPLOYEUR_INCONNU', 'Employeur inconnu');
  return e;
}

/** Unique NISS per organisation: friendly 409 instead of a database error. */
function nissDejaUtilise(e: unknown): never {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
    throw new HttpError(409, 'NISS_DEJA_UTILISE', 'Un intervenant avec ce NISS existe déjà.');
  }
  throw e;
}

intervenantsRouter.get('/', async (req, res) => {
  const q = intervenantsQuerySchema.parse(req.query);
  const now = new Date();
  const where: Prisma.IntervenantWhereInput = {
    organisationId: organisationIdOf(req),
    ...(q.employeurId ? { employeurId: q.employeurId } : {}),
    ...(q.actif ? { actif: q.actif === 'true' } : {}),
    ...(q.limosaExpirant ? { limosaFin: { not: null, lte: new Date(now.getTime() + LIMOSA_ALERTE_JOURS * 86_400_000) } } : {}),
    ...(q.sansAppareil ? { appareils: { none: { revoque: false } } } : {}),
    ...(q.q ? { OR: [{ nom: { contains: q.q } }, { prenom: { contains: q.q } }] } : {}),
  };
  const rows = await prisma.intervenant.findMany({
    where,
    include: { employeur: true, _count: { select: { appareils: { where: { revoque: false } } } } },
    orderBy: [{ actif: 'desc' }, { nom: 'asc' }, { prenom: 'asc' }],
    take: 1000,
  });
  res.json({ intervenants: rows.map((i) => dto(i, now)) });
});

/** CSV / Excel import. Body = the file itself. `?confirmer=1` creates, otherwise dry run. */
intervenantsRouter.post('/import', ecriture, express.raw({ type: () => true, limit: '5mb' }), async (req, res) => {
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw new HttpError(400, 'FICHIER_VIDE', 'Fichier vide');
  try {
    const r = await importerIntervenants(organisationIdOf(req), req.body, { confirmer: req.query.confirmer === '1', acteur: acteurAdmin(req) });
    res.json(r);
  } catch (e) {
    if (e instanceof ImportInvalide) throw new HttpError(400, 'IMPORT_INVALIDE', e.message);
    throw e;
  }
});

intervenantsRouter.get('/:id', async (req, res) => {
  const organisationId = organisationIdOf(req);
  const i = await trouver(organisationId, String(req.params.id));
  const [appareils, pointages, codes] = await Promise.all([
    prisma.appareil.findMany({ where: { intervenantId: i.id }, orderBy: { createdAt: 'desc' } }),
    prisma.pointage.findMany({ where: { intervenantId: i.id }, orderBy: { horodatage: 'desc' }, take: 50, include: { chantier: { select: { id: true, nom: true } } } }),
    prisma.codeActivation.findMany({ where: { intervenantId: i.id, utiliseLe: null, expireLe: { gt: new Date() } }, orderBy: { createdAt: 'desc' } }),
  ]);
  res.json({
    ...dto({ ...i, _count: { appareils: appareils.filter((a) => !a.revoque).length } }),
    appareils: appareils.map((a) => ({ id: a.id, plateforme: a.plateforme, modele: a.modele, versionApp: a.versionApp, revoque: a.revoque, dernierContact: iso(a.dernierContact), createdAt: iso(a.createdAt) })),
    pointages: pointages.map((p) => ({ id: p.id, type: p.type, horodatage: iso(p.horodatage), chantier: p.chantier, statut: p.statut, onssValidite: p.onssValidite })),
    codesActifs: codes.map((c) => ({ expireLe: iso(c.expireLe) })),
  });
});

intervenantsRouter.post('/', ecriture, async (req, res) => {
  const body = intervenantCreateSchema.parse(req.body);
  const organisationId = organisationIdOf(req);
  const created = await prisma
    .$transaction(async (tx) => {
      await verifierEmployeur(tx, organisationId, body.employeurId);
      const { niss, ...rest } = body;
      const i = await tx.intervenant.create({
        data: { ...rest, organisationId, nissChiffre: encryptNiss(niss), nissHash: hashNiss(niss) },
        include: { employeur: true },
      });
      await journaliser(tx, { organisationId, acteur: acteurAdmin(req), action: 'intervenant.cree', cible: i.id });
      await emettre(tx, organisationId, 'intervenant', i.id, intervenantSortant(i));
      return i;
    })
    .catch(nissDejaUtilise);
  res.status(201).json(dto(created));
});

intervenantsRouter.patch('/:id', ecriture, async (req, res) => {
  const body = intervenantUpdateSchema.parse(req.body);
  const organisationId = organisationIdOf(req);
  const i = await trouver(organisationId, String(req.params.id));
  const champs = Object.keys(body).filter((k) => body[k as keyof typeof body] !== undefined);
  const refuses = champs.filter((k) => champsVerrouilles(i).includes(k));
  if (refuses.length) throw new HttpError(409, 'CHAMP_OPENBTP', `Ces champs se modifient dans OpenBTP : ${refuses.join(', ')}`, { champs: refuses });
  const updated = await prisma
    .$transaction(async (tx) => {
      if (body.employeurId) await verifierEmployeur(tx, organisationId, body.employeurId);
      const { niss, ...rest } = body;
      const u = await tx.intervenant.update({
        where: { id: i.id },
        data: { ...rest, ...(niss ? { nissChiffre: encryptNiss(niss), nissHash: hashNiss(niss) } : {}) },
        include: { employeur: true },
      });
      // Field names only: never the NISS value.
      await journaliser(tx, { organisationId, acteur: acteurAdmin(req), action: 'intervenant.modifie', cible: i.id, details: { champs } });
      await emettre(tx, organisationId, 'intervenant', u.id, intervenantSortant(u));
      return u;
    })
    .catch(nissDejaUtilise);
  res.json(dto(updated));
});

/** New activation code (previous unused codes are cancelled), with link and QR (SPEC §8.1). */
intervenantsRouter.post('/:id/activation', ecriture, async (req, res) => {
  const organisationId = organisationIdOf(req);
  const i = await trouver(organisationId, String(req.params.id));
  if (!i.actif) throw new HttpError(409, 'INTERVENANT_INACTIF', 'Intervenant inactif');
  const now = new Date();
  const { code, expireLe } = await prisma.$transaction(async (tx) => {
    await tx.codeActivation.updateMany({ where: { intervenantId: i.id, utiliseLe: null, expireLe: { gt: now } }, data: { expireLe: now } });
    const c = await creerCodeActivation(tx, i.id);
    await journaliser(tx, { organisationId, acteur: acteurAdmin(req), action: 'intervenant.code_activation', cible: i.id });
    return c;
  });
  // The link carries the server address: one app for several organisations (SPEC §15).
  const lien = `${config.PUBLIC_URL}/activer/${code}`;
  res.status(201).json({ code, expireLe: expireLe.toISOString(), lien, qrSvg: await QRCode.toString(lien, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }) });
});

intervenantsRouter.post('/:id/appareils/:appareilId/revoquer', ecriture, async (req, res) => {
  const organisationId = organisationIdOf(req);
  const i = await trouver(organisationId, String(req.params.id));
  const a = await prisma.appareil.findFirst({ where: { id: String(req.params.appareilId), intervenantId: i.id } });
  if (!a) throw notFound('Appareil introuvable');
  await prisma.$transaction(async (tx) => {
    await tx.appareil.update({ where: { id: a.id }, data: { revoque: true, pushToken: null } });
    await journaliser(tx, { organisationId, acteur: acteurAdmin(req), action: 'appareil.revoque', cible: a.id, details: { intervenantId: i.id } });
  });
  res.status(204).end();
});
