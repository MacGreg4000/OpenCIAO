import { exportQuerySchema } from '@pointage/shared';
import { Router } from 'express';
import { journaliser } from '../../lib/journal.js';
import { prisma } from '../../lib/prisma.js';
import { organisationIdOf } from '../../lib/tenant.js';
import { construireRegistre, registrePdf, registreXlsx } from '../../services/registre.js';
import { acteurAdmin } from './common.js';

/** Exports (SPEC §12.6): presence register per site or per employer, PDF or Excel. */
export const exportsRouter = Router();

const nomFichier = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'export';

exportsRouter.get('/registre', async (req, res) => {
  const organisationId = organisationIdOf(req);
  const q = exportQuerySchema.parse(req.query);
  const registre = await construireRegistre(organisationId, q);
  const parChantier = !!q.chantierId;
  const fichier = `registre-${nomFichier(registre.titre)}-${q.du}-${q.au}.${q.format}`;
  const contenu = q.format === 'pdf' ? await registrePdf(registre, parChantier) : await registreXlsx(registre, parChantier);
  await journaliser(prisma, {
    organisationId,
    acteur: acteurAdmin(req),
    action: 'export.registre',
    cible: q.chantierId ?? q.employeurId,
    details: { format: q.format, du: q.du, au: q.au, lignes: registre.lignes.length },
  });
  res
    .type(q.format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    .setHeader('Content-Disposition', `attachment; filename="${fichier}"`)
    .setHeader('Cache-Control', 'no-store')
    .send(contenu);
});
