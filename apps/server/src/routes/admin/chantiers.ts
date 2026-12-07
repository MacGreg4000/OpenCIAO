import { autorisationCreateSchema, chantierCreateSchema, chantierInfosSchema, chantierPointageSchema } from '@pointage/shared';
import type { Autorisation, Chantier, Prisma } from '@prisma/client';
import { Router } from 'express';
import QRCode from 'qrcode';
import { config } from '../../lib/config.js';
import { HttpError, notFound } from '../../lib/errors.js';
import { journaliser } from '../../lib/journal.js';
import { prisma } from '../../lib/prisma.js';
import { organisationIdOf, parametresOrganisation } from '../../lib/tenant.js';
import { chantierSortant, emettre } from '../../sync/outbox.js';
import { acteurAdmin, ecriture, iso, origine } from './common.js';

/** Sites (SPEC §12.4): OpenBTP fields read-only, "Pointage" tab editable. */
export const chantiersRouter = Router();

const CHAMPS_OPENBTP = ['nom', 'client', 'adresse', 'statut', 'actif'];

function dto(c: Chantier) {
  const o = origine(c.sourceExterne);
  return {
    id: c.id,
    nom: c.nom,
    client: c.client,
    adresse: c.adresse,
    statut: c.statut,
    montantHtva: c.montantHtva === null ? null : Number(c.montantHtva),
    numeroDeclaration: c.numeroDeclaration,
    ciaoActif: c.ciaoActif,
    envoiOnss: c.envoiOnss,
    referenceCatena: c.referenceCatena,
    geoLatitude: c.geoLatitude,
    geoLongitude: c.geoLongitude,
    geoRayonMetres: c.geoRayonMetres,
    ciaoDebut: iso(c.ciaoDebut),
    ciaoFin: iso(c.ciaoFin),
    actif: c.actif,
    origine: o,
    champsVerrouilles: o ? CHAMPS_OPENBTP : [],
    /** What still blocks sending to ONSS (shown as warnings). */
    manques: c.ciaoActif && c.envoiOnss
      ? [
          ...(c.referenceCatena ? [] : ['REFERENCE_CATENA']),
          ...(c.geoLatitude === null || c.geoLongitude === null ? ['ZONE'] : []),
        ]
      : c.geoLatitude === null || c.geoLongitude === null ? ['ZONE'] : [],
  };
}

async function trouver(organisationId: string, id: string) {
  const c = await prisma.chantier.findFirst({ where: { id, organisationId } });
  if (!c) throw notFound('Chantier introuvable');
  return c;
}

chantiersRouter.get('/', async (req, res) => {
  const rows = await prisma.chantier.findMany({
    where: { organisationId: organisationIdOf(req) },
    orderBy: [{ actif: 'desc' }, { statut: 'asc' }, { nom: 'asc' }],
  });
  res.json({ chantiers: rows.map(dto) });
});

chantiersRouter.get('/:id', async (req, res) => {
  res.json(dto(await trouver(organisationIdOf(req), String(req.params.id))));
});

chantiersRouter.post('/', ecriture, async (req, res) => {
  const body = chantierCreateSchema.parse(req.body);
  const organisationId = organisationIdOf(req);
  const p = await parametresOrganisation(organisationId);
  const c = await prisma.$transaction(async (tx) => {
    const created = await tx.chantier.create({ data: { ...body, organisationId, geoRayonMetres: p.rayonParDefautMetres } });
    await journaliser(tx, { organisationId, acteur: acteurAdmin(req), action: 'chantier.cree', cible: created.id });
    return created;
  });
  res.status(201).json(dto(c));
});

/** Pointage tab + (sites created by hand only) general information. */
chantiersRouter.patch('/:id', ecriture, async (req, res) => {
  const organisationId = organisationIdOf(req);
  const c = await trouver(organisationId, String(req.params.id));
  const infosDemandees = Object.keys(req.body ?? {}).filter((k) => CHAMPS_OPENBTP.includes(k));
  if (infosDemandees.length && origine(c.sourceExterne)) {
    throw new HttpError(409, 'CHAMP_OPENBTP', `Ces champs se modifient dans OpenBTP : ${infosDemandees.join(', ')}`, { champs: infosDemandees });
  }
  const pick = (keys: string[]) => Object.fromEntries(Object.entries(req.body ?? {}).filter(([k]) => keys.includes(k)));
  const pointage = chantierPointageSchema.parse(pick(['ciaoActif', 'envoiOnss', 'referenceCatena', 'geoLatitude', 'geoLongitude', 'geoRayonMetres', 'ciaoDebut', 'ciaoFin']));
  const infos = chantierInfosSchema.parse(pick(CHAMPS_OPENBTP));
  const data: Prisma.ChantierUpdateInput = { ...infos, ...pointage };
  const fin = pointage.ciaoFin !== undefined ? pointage.ciaoFin : c.ciaoFin;
  const debut = pointage.ciaoDebut !== undefined ? pointage.ciaoDebut : c.ciaoDebut;
  if (debut && fin && fin < debut) throw new HttpError(400, 'PERIODE_INVALIDE', 'La fin précède le début');
  const champs = Object.keys(data).filter((k) => data[k as keyof typeof data] !== undefined);
  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.chantier.update({ where: { id: c.id }, data });
    await journaliser(tx, {
      organisationId,
      acteur: acteurAdmin(req),
      action: 'chantier.modifie',
      cible: c.id,
      alerte: pointage.ciaoActif === false && c.ciaoActif,
      details: { champs },
    });
    await emettre(tx, organisationId, 'chantier', u.id, chantierSortant(u));
    return u;
  });
  res.json(dto(updated));
});

/** QR to display on site: the app opens this site directly. */
chantiersRouter.get('/:id/qr', async (req, res) => {
  const c = await trouver(organisationIdOf(req), String(req.params.id));
  const lien = `${config.PUBLIC_URL}/chantier/${c.id}`;
  res.json({ lien, qrSvg: await QRCode.toString(lien, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }) });
});

// ---------- Autorisations ----------

type AutorisationDetail = Autorisation & {
  intervenant: { id: string; nom: string; prenom: string } | null;
  employeur: { id: string; raisonSociale: string } | null;
};

const autorisationDto = (a: AutorisationDetail) => ({
  id: a.id,
  origine: a.origine,
  intervenant: a.intervenant,
  employeur: a.employeur,
  debut: iso(a.debut),
  fin: iso(a.fin),
  actif: a.actif,
});

const includeAutorisation = {
  intervenant: { select: { id: true, nom: true, prenom: true } },
  employeur: { select: { id: true, raisonSociale: true } },
} as const;

chantiersRouter.get('/:id/autorisations', async (req, res) => {
  const c = await trouver(organisationIdOf(req), String(req.params.id));
  const rows = await prisma.autorisation.findMany({ where: { chantierId: c.id }, include: includeAutorisation, orderBy: [{ actif: 'desc' }, { createdAt: 'desc' }] });
  res.json({ autorisations: rows.map(autorisationDto) });
});

chantiersRouter.post('/:id/autorisations', ecriture, async (req, res) => {
  const body = autorisationCreateSchema.parse(req.body);
  const organisationId = organisationIdOf(req);
  const c = await trouver(organisationId, String(req.params.id));
  if (body.intervenantId && !(await prisma.intervenant.findFirst({ where: { id: body.intervenantId, organisationId } }))) {
    throw new HttpError(400, 'INTERVENANT_INCONNU', 'Intervenant inconnu');
  }
  if (body.employeurId && !(await prisma.employeur.findFirst({ where: { id: body.employeurId, organisationId } }))) {
    throw new HttpError(400, 'EMPLOYEUR_INCONNU', 'Employeur inconnu');
  }
  if (body.debut && body.fin && body.fin < body.debut) throw new HttpError(400, 'PERIODE_INVALIDE', 'La fin précède le début');
  const a = await prisma.$transaction(async (tx) => {
    const created = await tx.autorisation.create({
      data: { chantierId: c.id, intervenantId: body.intervenantId ?? null, employeurId: body.employeurId ?? null, origine: 'MANUELLE', debut: body.debut, fin: body.fin },
      include: includeAutorisation,
    });
    await journaliser(tx, { organisationId, acteur: acteurAdmin(req), action: 'autorisation.creee', cible: created.id, details: { chantierId: c.id } });
    return created;
  });
  res.status(201).json(autorisationDto(a));
});

/** Manual authorizations only: those from OpenBTP follow the planning / orders. */
chantiersRouter.post('/:id/autorisations/:aid/desactiver', ecriture, async (req, res) => {
  const organisationId = organisationIdOf(req);
  const c = await trouver(organisationId, String(req.params.id));
  const a = await prisma.autorisation.findFirst({ where: { id: String(req.params.aid), chantierId: c.id } });
  if (!a) throw notFound('Autorisation introuvable');
  if (a.origine !== 'MANUELLE') throw new HttpError(409, 'AUTORISATION_OPENBTP', 'Cette autorisation vient d’OpenBTP (planning ou commande) : modifie-la dans OpenBTP.');
  await prisma.$transaction(async (tx) => {
    await tx.autorisation.update({ where: { id: a.id }, data: { actif: false } });
    await journaliser(tx, { organisationId, acteur: acteurAdmin(req), action: 'autorisation.desactivee', cible: a.id });
  });
  res.status(204).end();
});
