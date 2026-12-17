import { anomaliesQuerySchema, anomalieTexte, anomalieTraiterSchema } from '@pointage/shared';
import { Router } from 'express';
import { HttpError } from '../../lib/errors.js';
import { journaliser } from '../../lib/journal.js';
import { prisma } from '../../lib/prisma.js';
import { organisationIdOf } from '../../lib/tenant.js';
import { traduireRemarque } from '../../onss/remarques.js';
import { vueJournal } from '../../services/journalVue.js';
import { acteurAdmin, ecriture, iso } from './common.js';

/** Anomalies (SPEC §12.5): every journal alert, with explanation, advice and follow-up. */
export const anomaliesRouter = Router();

const LIMOSA_JOURS = 15;

anomaliesRouter.get('/', async (req, res) => {
  const organisationId = organisationIdOf(req);
  const q = anomaliesQuerySchema.parse(req.query);
  const depuis = new Date(Date.now() - q.jours * 86_400_000);
  const lignes = await prisma.journal.findMany({
    where: {
      organisationId,
      alerte: true,
      createdAt: { gte: depuis },
      ...(q.statut === 'A_TRAITER' ? { traiteLe: null } : q.statut === 'TRAITEES' ? { traiteLe: { not: null } } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: 500,
  });
  const [vues, aTraiter, limosa] = await Promise.all([
    vueJournal(organisationId, lignes),
    prisma.journal.count({ where: { organisationId, alerte: true, traiteLe: null, createdAt: { gte: depuis } } }),
    // Limosa expired or ending soon: a state of the worker, not an event (fixed in the worker's file).
    prisma.intervenant.findMany({
      where: { organisationId, actif: true, limosaFin: { not: null, lte: new Date(Date.now() + LIMOSA_JOURS * 86_400_000) } },
      select: { id: true, nom: true, prenom: true, limosaFin: true, employeur: { select: { raisonSociale: true } } },
      orderBy: { limosaFin: 'asc' },
    }),
  ]);
  // ONSS remark codes in plain French, with the official label as fallback.
  const codes = [...new Set(vues.flatMap((v) => ((v.details as { codes?: unknown } | null)?.codes as string[] | undefined) ?? []))];
  const libelles = new Map(
    (await prisma.remarqueOnss.findMany({ where: { code: { in: codes } } })).map((r) => [r.code, (r.labels as { fr?: string } | null)?.fr ?? null]),
  );
  res.json({
    aTraiter,
    anomalies: vues.map((v) => {
      const c = (v.details as { codes?: unknown } | null)?.codes;
      const remarques = Array.isArray(c) ? c.map((code: string) => traduireRemarque(code, libelles.get(code) ?? null)) : undefined;
      return { ...v, ...anomalieTexte(v.action), ...(remarques ? { remarques } : {}) };
    }),
    limosa: limosa.map((i) => ({
      id: i.id,
      nom: `${i.prenom ?? ''} ${i.nom}`.trim(),
      employeur: i.employeur.raisonSociale,
      limosaFin: iso(i.limosaFin),
      expiree: i.limosaFin! < new Date(),
    })),
  });
});

anomaliesRouter.post('/:id/traiter', ecriture, async (req, res) => {
  const organisationId = organisationIdOf(req);
  const { commentaire } = anomalieTraiterSchema.parse(req.body);
  const ligne = await prisma.journal.findFirst({ where: { id: String(req.params.id), organisationId, alerte: true } });
  if (!ligne) throw new HttpError(404, 'INTROUVABLE', 'Anomalie introuvable.');
  if (ligne.traiteLe) throw new HttpError(409, 'DEJA_TRAITEE', 'Cette anomalie est déjà marquée traitée.');
  await prisma.$transaction(async (tx) => {
    await tx.journal.update({ where: { id: ligne.id }, data: { traiteLe: new Date(), traitePar: acteurAdmin(req), commentaireTraitement: commentaire } });
    await journaliser(tx, { organisationId, acteur: acteurAdmin(req), action: 'anomalie.traitee', cible: ligne.id, details: { action: ligne.action } });
  });
  res.status(204).end();
});
