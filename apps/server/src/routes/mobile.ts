import {
  activationRequestSchema,
  historiqueQuerySchema,
  pointageRequestSchema,
  pushTokenRequestSchema,
} from '@pointage/shared';
import { Router, type Request } from 'express';
import { prisma } from '../lib/prisma.js';
import { parametresOrganisation } from '../lib/tenant.js';
import { requireDevice } from '../middleware/deviceAuth.js';
import { activationLimiter, pointageLimiter } from '../middleware/rateLimit.js';
import { activerAppareil, parametresPublics, profilIntervenant } from '../services/activation.js';
import { listChantiersAutorises, type WorkerContext } from '../services/chantiers.js';
import { enregistrerPointage, etatCourant, historique, pointageDto } from '../services/pointages.js';

export const mobileRouter = Router();

const HISTORIQUE_JOURS = 30;

function worker(req: Request): WorkerContext {
  const i = req.device!.intervenant;
  return { organisationId: i.organisationId, intervenantId: i.id, employeurId: i.employeurId };
}

mobileRouter.post('/activation', activationLimiter, async (req, res) => {
  const input = activationRequestSchema.parse(req.body);
  res.status(201).json(await activerAppareil(input));
});

mobileRouter.use(requireDevice);

mobileRouter.get('/moi', async (req, res) => {
  const w = worker(req);
  const parametres = await parametresOrganisation(w.organisationId);
  res.json({
    intervenant: profilIntervenant(req.device!.intervenant),
    etat: await etatCourant(w),
    parametres: parametresPublics(parametres),
    versionMinimale: parametres.versionMinimale,
  });
});

mobileRouter.get('/chantiers', async (req, res) => {
  res.json({ chantiers: await listChantiersAutorises(worker(req)) });
});

mobileRouter.post('/pointages', pointageLimiter, async (req, res) => {
  const input = pointageRequestSchema.parse(req.body);
  const { appareil, intervenant } = req.device!;
  const { pointage, cree } = await enregistrerPointage(
    { ...worker(req), appareilId: appareil.id, limosaFin: intervenant.limosaFin },
    input,
  );
  res.status(cree ? 201 : 200).json({ pointage: pointageDto(pointage) });
});

mobileRouter.get('/pointages', async (req, res) => {
  const { depuis } = historiqueQuerySchema.parse(req.query);
  const min = new Date(Date.now() - HISTORIQUE_JOURS * 86_400_000);
  const from = depuis && new Date(depuis) > min ? new Date(depuis) : min;
  res.json({ pointages: await historique(worker(req), from) });
});

mobileRouter.put('/push-token', async (req, res) => {
  const { pushToken } = pushTokenRequestSchema.parse(req.body);
  await prisma.appareil.update({ where: { id: req.device!.appareil.id }, data: { pushToken } });
  res.status(204).end();
});
