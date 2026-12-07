import { connecteurConfigSchema, SYNC_ALERTE_MS } from '@pointage/shared';
import { Router } from 'express';
import { z } from 'zod';
import { HttpError } from '../lib/errors.js';
import { journaliser } from '../lib/journal.js';
import { logger } from '../lib/logger.js';
import { prisma } from '../lib/prisma.js';
import { organisationIdOf } from '../lib/tenant.js';
import { requireAdminSession, requireRole } from '../middleware/adminAuth.js';
import { configurerConnecteur, TYPE_OPENBTP } from '../sync/connecteur.js';
import { resynchroniserTout } from '../sync/pull.js';
import { rejouerEntrant } from '../sync/reception.js';

/** "Synchronisation" screen (SPEC §7.2 / §10). */
export const adminSynchroRouter = Router();
adminSynchroRouter.use(requireAdminSession);

const JOURNAL_JOURS = 7;

async function connecteurDe(organisationId: string) {
  return prisma.connecteur.findUnique({ where: { organisationId_type: { organisationId, type: TYPE_OPENBTP } } });
}

adminSynchroRouter.get('/', async (req, res) => {
  const organisationId = organisationIdOf(req);
  const c = await connecteurDe(organisationId);
  if (!c) {
    res.json({ connecteur: null });
    return;
  }
  const compte = await prisma.synchroEvenement.groupBy({ by: ['sens', 'entite', 'statut'], where: { connecteurId: c.id }, _count: true });
  const parEntite: Record<string, Record<string, number>> = {};
  for (const g of compte) {
    const k = `${g.sens}:${g.entite}`;
    (parEntite[k] ??= {})[g.statut] = g._count;
  }
  const derniere = c.derniereSynchroReussie?.getTime() ?? 0;
  res.json({
    connecteur: {
      id: c.id,
      urlBase: c.urlBase,
      actif: c.actif,
      derniereSynchroReussie: c.derniereSynchroReussie?.toISOString() ?? null,
      derniereSynchroComplete: c.derniereSynchroComplete?.toISOString() ?? null,
      curseurs: c.curseurs,
    },
    alerte: c.actif && Date.now() - derniere > SYNC_ALERTE_MS,
    parEntite,
  });
});

adminSynchroRouter.put('/connecteur', requireRole('ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  const body = connecteurConfigSchema.parse(req.body);
  const organisationId = organisationIdOf(req);
  const existant = await connecteurDe(organisationId);
  if (!existant && (!body.cleApi || !body.secretWebhook)) {
    throw new HttpError(400, 'SECRETS_REQUIS', 'La clé API et le secret webhook sont requis pour créer le connecteur.');
  }
  const c = await configurerConnecteur(organisationId, body);
  await journaliser(prisma, {
    organisationId,
    acteur: `admin:${req.admin!.utilisateur.id}`,
    action: 'synchro.connecteur_configure',
    cible: c.id,
    // Never the secrets themselves.
    details: { urlBase: c.urlBase, actif: c.actif, cleApiChangee: !!body.cleApi, secretChange: !!body.secretWebhook },
  });
  res.json({ id: c.id, urlBase: c.urlBase, actif: c.actif });
});

const filtreSchema = z.object({
  statut: z.enum(['A_TRAITER', 'OK', 'ERREUR']).default('ERREUR'),
  sens: z.enum(['ENTRANT', 'SORTANT']).optional(),
});

adminSynchroRouter.get('/evenements', async (req, res) => {
  const { statut, sens } = filtreSchema.parse(req.query);
  const c = await connecteurDe(organisationIdOf(req));
  if (!c) {
    res.json({ evenements: [] });
    return;
  }
  const evenements = await prisma.synchroEvenement.findMany({
    where: { connecteurId: c.id, statut, ...(sens ? { sens } : {}) },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  res.json({ evenements });
});

adminSynchroRouter.post('/evenements/:id/relancer', requireRole('ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  const organisationId = organisationIdOf(req);
  const c = await connecteurDe(organisationId);
  const ev = c ? await prisma.synchroEvenement.findFirst({ where: { id: String(req.params.id), connecteurId: c.id } }) : null;
  if (!c || !ev) throw new HttpError(404, 'INTROUVABLE', 'Événement introuvable');
  if (ev.statut !== 'ERREUR') throw new HttpError(409, 'PAS_EN_ERREUR', "L'événement n'est pas en erreur.");
  let statut: string;
  if (ev.sens === 'SORTANT') {
    // Back in the queue; the 24 h limit restarts from now.
    await prisma.synchroEvenement.update({ where: { id: ev.id }, data: { statut: 'A_TRAITER', prochainEssai: null, tentatives: 0, createdAt: new Date() } });
    statut = 'A_TRAITER';
  } else {
    statut = await rejouerEntrant(c, ev.evenementId);
  }
  await journaliser(prisma, { organisationId, acteur: `admin:${req.admin!.utilisateur.id}`, action: 'synchro.relance', cible: ev.id, details: { sens: ev.sens, entite: ev.entite, statut } });
  res.json({ statut });
});

const resyncEnCours = new Set<string>();

/** "Tout resynchroniser": runs in the background, the result goes to the Journal. */
adminSynchroRouter.post('/resynchroniser', requireRole('ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  const organisationId = organisationIdOf(req);
  const c = await connecteurDe(organisationId);
  if (!c || !c.actif) throw new HttpError(409, 'CONNECTEUR_INACTIF', 'Aucun connecteur OpenBTP actif.');
  if (resyncEnCours.has(c.id)) throw new HttpError(409, 'DEJA_EN_COURS', 'Une resynchronisation est déjà en cours.');
  resyncEnCours.add(c.id);
  await journaliser(prisma, { organisationId, acteur: `admin:${req.admin!.utilisateur.id}`, action: 'synchro.resync_demandee', cible: c.id });
  resynchroniserTout(c)
    .catch(async (e) => {
      logger.error({ connecteurId: c.id, err: (e as Error).message }, 'Manual resync failed');
      await journaliser(prisma, { organisationId, acteur: 'systeme', action: 'synchro.resync_echec', cible: c.id, alerte: true, details: { erreur: (e as Error).message.slice(0, 300) } });
    })
    .finally(() => resyncEnCours.delete(c.id));
  res.status(202).json({ statut: 'EN_COURS' });
});

adminSynchroRouter.get('/journal', async (req, res) => {
  const depuis = new Date(Date.now() - JOURNAL_JOURS * 86_400_000);
  const entrees = await prisma.journal.findMany({
    where: { organisationId: organisationIdOf(req), action: { startsWith: 'synchro.' }, createdAt: { gte: depuis } },
    orderBy: { createdAt: 'desc' },
    take: 500,
  });
  res.json({ entrees });
});
