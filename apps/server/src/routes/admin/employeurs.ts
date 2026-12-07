import { employeurCreateSchema, employeurUpdateSchema } from '@pointage/shared';
import { Router } from 'express';
import { HttpError, notFound } from '../../lib/errors.js';
import { journaliser } from '../../lib/journal.js';
import { prisma } from '../../lib/prisma.js';
import { organisationIdOf } from '../../lib/tenant.js';
import { acteurAdmin, ecriture, origine } from './common.js';

/** Employers: synced from OpenBTP (read-only except the language) or created by hand (SPEC §12.3). */
export const employeursRouter = Router();

const CHAMPS_POINTAGE = ['langue'];

function dto(e: { id: string; raisonSociale: string; type: string; numeroBce: string | null; numeroTvaEtranger: string | null; pays: string | null; emailContact: string | null; langue: string; actif: boolean; sourceExterne: string | null; _count?: { intervenants: number } }) {
  return {
    id: e.id,
    raisonSociale: e.raisonSociale,
    type: e.type,
    numeroBce: e.numeroBce,
    numeroTvaEtranger: e.numeroTvaEtranger,
    pays: e.pays,
    emailContact: e.emailContact,
    langue: e.langue,
    actif: e.actif,
    origine: origine(e.sourceExterne),
    nbIntervenants: e._count?.intervenants ?? 0,
  };
}

employeursRouter.get('/', async (req, res) => {
  const rows = await prisma.employeur.findMany({
    where: { organisationId: organisationIdOf(req) },
    include: { _count: { select: { intervenants: { where: { actif: true } } } } },
    orderBy: [{ actif: 'desc' }, { raisonSociale: 'asc' }],
  });
  res.json({ employeurs: rows.map(dto) });
});

employeursRouter.post('/', ecriture, async (req, res) => {
  const body = employeurCreateSchema.parse(req.body);
  const organisationId = organisationIdOf(req);
  const e = await prisma.$transaction(async (tx) => {
    const created = await tx.employeur.create({
      data: {
        organisationId,
        raisonSociale: body.raisonSociale,
        type: body.type,
        numeroBce: body.type === 'SOUS_TRAITANT_BE' ? body.numeroBce! : null,
        numeroTvaEtranger: body.type === 'SOUS_TRAITANT_ETRANGER' ? body.numeroTvaEtranger : null,
        pays: body.type === 'SOUS_TRAITANT_BE' ? 'BE' : body.pays!,
        emailContact: body.emailContact,
        langue: body.langue,
      },
    });
    await journaliser(tx, { organisationId, acteur: acteurAdmin(req), action: 'employeur.cree', cible: created.id });
    return created;
  });
  res.status(201).json(dto(e));
});

employeursRouter.patch('/:id', ecriture, async (req, res) => {
  const body = employeurUpdateSchema.parse(req.body);
  const organisationId = organisationIdOf(req);
  const e = await prisma.employeur.findFirst({ where: { id: String(req.params.id), organisationId } });
  if (!e) throw notFound('Employeur introuvable');
  const champs = Object.keys(body).filter((k) => body[k as keyof typeof body] !== undefined);
  if (origine(e.sourceExterne) || e.type === 'INTERNE') {
    const refuses = champs.filter((k) => !CHAMPS_POINTAGE.includes(k));
    if (refuses.length) throw new HttpError(409, 'CHAMP_OPENBTP', `Ces champs se modifient dans OpenBTP : ${refuses.join(', ')}`, { champs: refuses });
  }
  const data = { ...body, ...(body.numeroBce !== undefined && e.type !== 'SOUS_TRAITANT_BE' ? { numeroBce: undefined } : {}) };
  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.employeur.update({ where: { id: e.id }, data, include: { _count: { select: { intervenants: { where: { actif: true } } } } } });
    await journaliser(tx, { organisationId, acteur: acteurAdmin(req), action: 'employeur.modifie', cible: e.id, details: { champs } });
    return u;
  });
  res.json(dto(updated));
});
