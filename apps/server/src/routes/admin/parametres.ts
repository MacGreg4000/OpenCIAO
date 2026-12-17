import { randomBytes } from 'node:crypto';
import { parametresUpdateSchema, utilisateurCreateSchema, utilisateurUpdateSchema } from '@pointage/shared';
import { Router } from 'express';
import { HttpError } from '../../lib/errors.js';
import { journaliser } from '../../lib/journal.js';
import { prisma } from '../../lib/prisma.js';
import { organisationIdOf, parametresOrganisation } from '../../lib/tenant.js';
import { hashPassword } from '../../services/adminAuth.js';
import { acteurAdmin, ecriture, iso } from './common.js';

/** Parameters (SPEC §12.8): organisation settings, users and roles. ONSS lives in /api/admin/onss. */
export const parametresRouter = Router();

parametresRouter.get('/', async (req, res) => {
  const organisationId = organisationIdOf(req);
  const [parametres, utilisateurs] = await Promise.all([
    parametresOrganisation(organisationId),
    prisma.utilisateurAdmin.findMany({ where: { organisationId }, orderBy: [{ actif: 'desc' }, { email: 'asc' }] }),
  ]);
  res.json({
    parametres,
    utilisateurs: utilisateurs.map((u) => ({
      id: u.id,
      email: u.email,
      nom: u.nom,
      role: u.role,
      actif: u.actif,
      totpActif: u.totpActif,
      derniereConnexion: iso(u.derniereConnexion),
      moi: u.id === req.admin!.utilisateur.id,
    })),
  });
});

parametresRouter.put('/', ecriture, async (req, res) => {
  const organisationId = organisationIdOf(req);
  const changes = parametresUpdateSchema.parse(req.body);
  const avant = await parametresOrganisation(organisationId);
  const apres = { ...avant, ...changes, contact: { ...avant.contact, ...(changes.contact ?? {}) } };
  await prisma.$transaction(async (tx) => {
    await tx.organisation.update({ where: { id: organisationId }, data: { parametres: apres } });
    await journaliser(tx, { organisationId, acteur: acteurAdmin(req), action: 'parametres.modifies', details: { champs: Object.keys(changes) } });
  });
  res.json({ parametres: apres });
});

/** A new back-office user gets a one-time password, shown once, to change at first login. */
parametresRouter.post('/utilisateurs', ecriture, async (req, res) => {
  const organisationId = organisationIdOf(req);
  const body = utilisateurCreateSchema.parse(req.body);
  if (body.role === 'SUPER_ADMIN' && req.admin!.utilisateur.role !== 'SUPER_ADMIN') {
    throw new HttpError(403, 'INTERDIT', 'Seul un super-admin peut créer un super-admin.');
  }
  if (await prisma.utilisateurAdmin.findUnique({ where: { email: body.email } })) {
    throw new HttpError(409, 'EMAIL_EXISTANT', 'Cette adresse a déjà un compte.');
  }
  const motDePasse = randomBytes(12).toString('base64url');
  const u = await prisma.$transaction(async (tx) => {
    const cree = await tx.utilisateurAdmin.create({
      data: { organisationId, email: body.email, nom: body.nom, role: body.role, motDePasseHash: await hashPassword(motDePasse) },
    });
    await journaliser(tx, { organisationId, acteur: acteurAdmin(req), action: 'utilisateur.cree', cible: cree.id, details: { role: body.role } });
    return cree;
  });
  res.status(201).json({ id: u.id, motDePasseTemporaire: motDePasse });
});

parametresRouter.patch('/utilisateurs/:id', ecriture, async (req, res) => {
  const organisationId = organisationIdOf(req);
  const body = utilisateurUpdateSchema.parse(req.body);
  const u = await prisma.utilisateurAdmin.findFirst({ where: { id: String(req.params.id), organisationId } });
  if (!u) throw new HttpError(404, 'INTROUVABLE', 'Utilisateur introuvable.');
  if (u.id === req.admin!.utilisateur.id) throw new HttpError(409, 'SOI_MEME', 'Tu ne peux pas changer ton propre rôle ni te désactiver.');
  const superAdminTouche = u.role === 'SUPER_ADMIN' || body.role === 'SUPER_ADMIN';
  if (superAdminTouche && req.admin!.utilisateur.role !== 'SUPER_ADMIN') {
    throw new HttpError(403, 'INTERDIT', 'Seul un super-admin peut modifier un super-admin.');
  }
  await prisma.$transaction(async (tx) => {
    await tx.utilisateurAdmin.update({ where: { id: u.id }, data: body });
    // Role or access changed: open sessions end now.
    await tx.session.deleteMany({ where: { utilisateurId: u.id } });
    await journaliser(tx, { organisationId, acteur: acteurAdmin(req), action: 'utilisateur.modifie', cible: u.id, details: body });
  });
  res.status(204).end();
});
