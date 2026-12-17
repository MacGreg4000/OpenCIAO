import { journalQuerySchema } from '@pointage/shared';
import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import { organisationIdOf } from '../../lib/tenant.js';
import { vueJournal } from '../../services/journalVue.js';

/** Audit log (SPEC §12): newest first, paged with `avant` (date of the last line shown). */
export const journalRouter = Router();

journalRouter.get('/', async (req, res) => {
  const organisationId = organisationIdOf(req);
  const q = journalQuerySchema.parse(req.query);
  const lignes = await prisma.journal.findMany({
    where: {
      organisationId,
      ...(q.action ? { action: { startsWith: q.action } } : {}),
      ...(q.alertes ? { alerte: q.alertes === 'oui' } : {}),
      ...(q.avant ? { createdAt: { lt: new Date(q.avant) } } : {}),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: q.limite + 1,
  });
  const suite = lignes.length > q.limite;
  const page = lignes.slice(0, q.limite);
  res.json({ lignes: await vueJournal(organisationId, page), suivant: suite ? page.at(-1)!.createdAt.toISOString() : null });
});
