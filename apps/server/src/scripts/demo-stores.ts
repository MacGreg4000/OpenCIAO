/**
 * Demo data for the App Store / Play Store screenshots, in a SEPARATE organisation
 * (id "demo-stores"), so the real development data is never touched.
 *
 *   npm run demo:stores -w @pointage/server -- preparer    # (re)create org, sites, worker; prints an activation code
 *   npm run demo:stores -w @pointage/server -- historique  # after activating the phone: 2 weeks of past clock-ins
 *   npm run demo:stores -w @pointage/server -- supprimer   # remove everything
 *
 * Fictitious people and test NISS (valid checksum, not real). ONSS sending is off on these sites.
 */
import { PARAMETRES_PAR_DEFAUT } from '@pointage/shared';
import { encryptNiss, hashNiss } from '../lib/crypto.js';
import { prisma } from '../lib/prisma.js';
import { creerCodeActivation } from '../services/activation.js';

const ORG = 'demo-stores';
const JOUR = 86_400_000;

const CHANTIERS = [
  { id: 'demo-tilleuls', nom: 'Résidence Les Tilleuls', client: 'Immo Brugmann', adresse: 'Avenue Brugmann 250, 1180 Uccle', lat: 50.8105, lon: 4.351 },
  { id: 'demo-royale', nom: 'Bureaux Royale 120', client: 'Royale Office SA', adresse: 'Rue Royale 120, 1000 Bruxelles', lat: 50.852, lon: 4.365 },
  { id: 'demo-bailli', nom: 'École du Bailli : rénovation', client: 'Commune d’Ixelles', adresse: 'Rue du Bailli 40, 1050 Ixelles', lat: 50.827, lon: 4.361 },
];

async function supprimer() {
  const intervenants = (await prisma.intervenant.findMany({ where: { organisationId: ORG }, select: { id: true } })).map((i) => i.id);
  await prisma.pointage.deleteMany({ where: { organisationId: ORG } });
  await prisma.journal.deleteMany({ where: { organisationId: ORG } });
  await prisma.codeActivation.deleteMany({ where: { intervenantId: { in: intervenants } } });
  await prisma.appareil.deleteMany({ where: { intervenantId: { in: intervenants } } });
  await prisma.autorisation.deleteMany({ where: { OR: [{ intervenantId: { in: intervenants } }, { chantier: { organisationId: ORG } }] } });
  await prisma.intervenant.deleteMany({ where: { organisationId: ORG } });
  await prisma.chantier.deleteMany({ where: { organisationId: ORG } });
  await prisma.employeur.deleteMany({ where: { organisationId: ORG } });
  await prisma.organisation.deleteMany({ where: { id: ORG } });
}

async function preparer() {
  await supprimer();
  await prisma.organisation.create({
    data: {
      id: ORG,
      nom: 'Secotech SRL',
      numeroBce: '0537822042',
      parametres: { ...PARAMETRES_PAR_DEFAUT, contact: { telephone: '+32 2 123 45 67', whatsapp: '+32 470 12 34 56', email: null } },
    },
  });
  const employeur = await prisma.employeur.create({
    data: { organisationId: ORG, raisonSociale: 'Secotech SRL', type: 'INTERNE', numeroBce: '0537822042', pays: 'BE' },
  });
  for (const c of CHANTIERS) {
    await prisma.chantier.create({
      data: {
        id: c.id,
        organisationId: ORG,
        nom: c.nom,
        client: c.client,
        adresse: c.adresse,
        statut: 'EN_COURS',
        ciaoActif: true,
        envoiOnss: false,
        referenceCatena: 'DEMO',
        geoLatitude: c.lat,
        geoLongitude: c.lon,
        geoRayonMetres: 150,
        ciaoDebut: new Date(Date.now() - 60 * JOUR),
      },
    });
  }
  const niss = '85073000358';
  const marc = await prisma.intervenant.create({
    data: {
      organisationId: ORG,
      employeurId: employeur.id,
      nom: 'Dupont',
      prenom: 'Marc',
      nissChiffre: encryptNiss(niss),
      nissHash: hashNiss(niss),
      qualite: 'SALARIE',
      langue: 'fr',
    },
  });
  const { code } = await creerCodeActivation(prisma, marc.id);
  console.log(`Organisation de démo prête. Position du simulateur : ${CHANTIERS[0]!.lat},${CHANTIERS[0]!.lon}`);
  console.log(`Code d'activation : ${code}`);
}

/** Past clock-ins on the last 10 working days (ONSS-validated look), on the activated device. */
async function historique() {
  const marc = await prisma.intervenant.findFirstOrThrow({ where: { organisationId: ORG } });
  const appareil = await prisma.appareil.findFirst({ where: { intervenantId: marc.id, revoque: false }, orderBy: { createdAt: 'desc' } });
  if (!appareil) throw new Error('Activer d’abord le téléphone avec le code de « preparer ».');
  await prisma.pointage.deleteMany({ where: { organisationId: ORG, idLocal: { startsWith: 'demo-' } } });
  const jours: Date[] = [];
  for (let d = 1; jours.length < 10; d++) {
    const j = new Date(Date.now() - d * JOUR);
    if (j.getDay() !== 0 && j.getDay() !== 6) jours.push(j);
  }
  let n = 0;
  // Today: on site since 07:42 (the simulator cannot clock in itself: its position is flagged as simulated).
  const t = new Date();
  t.setUTCHours(6, 42, 0, 0);
  if (t.getTime() < Date.now()) {
    const c = CHANTIERS[0]!;
    await prisma.pointage.create({
      data: {
        organisationId: ORG, idLocal: 'demo-today-IN', intervenantId: marc.id, chantierId: c.id, appareilId: appareil.id,
        type: 'IN', horodatage: t, horodatageTelephone: t, recuServeurLe: t, latitude: c.lat, longitude: c.lon,
        precisionMetres: 8, distanceCentreMetres: 20, source: 'MANUEL', statut: 'ENVOYE', onssEnv: 'SIMULATION', onssEnvoyeLe: t, onssValidite: 'VALIDATED',
      },
    });
    n++;
  }
  for (const [k, j] of jours.entries()) {
    const c = CHANTIERS[k < 4 ? 0 : k < 7 ? 1 : 2]!;
    const heure = (h: number, m: number) => {
      const t = new Date(j);
      t.setUTCHours(h - 1, m, 0, 0); // Brussels winter time = UTC+1
      return t;
    };
    for (const [type, t] of [['IN', heure(7, 25 + (k % 4) * 6)], ['OUT', heure(16, 2 + (k % 5) * 7)]] as const) {
      await prisma.pointage.create({
        data: {
          organisationId: ORG,
          idLocal: `demo-${k}-${type}`,
          intervenantId: marc.id,
          chantierId: c.id,
          appareilId: appareil.id,
          type,
          horodatage: t,
          horodatageTelephone: t,
          recuServeurLe: t,
          latitude: c.lat,
          longitude: c.lon,
          precisionMetres: 8,
          distanceCentreMetres: 20,
          source: 'MANUEL',
          statut: 'ENVOYE',
          onssEnv: 'SIMULATION',
          onssEnvoyeLe: t,
          onssValidite: 'VALIDATED',
        },
      });
      n++;
    }
  }
  console.log(`${n} pointages passés ajoutés.`);
}

const action = process.argv[2];
const actions: Record<string, () => Promise<void>> = { preparer, historique, supprimer: async () => { await supprimer(); console.log('Démo supprimée.'); } };
if (!actions[action ?? '']) {
  console.error('Usage : demo-stores preparer | historique | supprimer');
  process.exit(1);
}
actions[action!]!()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
