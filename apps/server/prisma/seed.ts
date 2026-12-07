/**
 * Development seed: Secotech organisation, internal employer, a foreign
 * subcontractor, two workers, a geolocated CIAO site, and a fresh activation code.
 * Uses fictitious test NISS numbers (valid checksum, not real people).
 */
import { PARAMETRES_PAR_DEFAUT } from '@pointage/shared';
import { encryptNiss, hashNiss } from '../src/lib/crypto.js';
import { prisma } from '../src/lib/prisma.js';
import { creerCodeActivation } from '../src/services/activation.js';

async function main() {
  const org =
    (await prisma.organisation.findFirst({ where: { numeroBce: '0537822042' } })) ??
    (await prisma.organisation.create({
      data: { nom: 'Secotech SRL', numeroBce: '0537822042', parametres: PARAMETRES_PAR_DEFAUT },
    }));

  const interne =
    (await prisma.employeur.findFirst({ where: { organisationId: org.id, type: 'INTERNE' } })) ??
    (await prisma.employeur.create({
      data: { organisationId: org.id, raisonSociale: 'Secotech SRL', type: 'INTERNE', numeroBce: '0537822042', pays: 'BE' },
    }));

  const etranger =
    (await prisma.employeur.findFirst({ where: { organisationId: org.id, raisonSociale: 'Constructii Demo SRL' } })) ??
    (await prisma.employeur.create({
      data: {
        organisationId: org.id,
        raisonSociale: 'Constructii Demo SRL',
        type: 'SOUS_TRAITANT_ETRANGER',
        numeroTvaEtranger: 'RO12345678',
        pays: 'RO',
        langue: 'ro',
      },
    }));

  async function upsertIntervenant(data: {
    niss: string;
    nom: string;
    prenom: string;
    employeurId: string;
    qualite: string;
    langue: string;
    limosaFin?: Date;
  }) {
    const nissHash = hashNiss(data.niss);
    return prisma.intervenant.upsert({
      where: { organisationId_nissHash: { organisationId: org.id, nissHash } },
      update: {},
      create: {
        organisationId: org.id,
        employeurId: data.employeurId,
        nom: data.nom,
        prenom: data.prenom,
        nissChiffre: encryptNiss(data.niss),
        nissHash,
        qualite: data.qualite,
        langue: data.langue,
        ...(data.limosaFin ? { limosaReference: 'LIMOSA-DEMO-001', limosaDebut: new Date(), limosaFin: data.limosaFin } : {}),
      },
    });
  }

  const ion = await upsertIntervenant({
    niss: '05441234528', // BIS number, test value
    nom: 'Popescu',
    prenom: 'Ion',
    employeurId: etranger.id,
    qualite: 'INDEPENDANT',
    langue: 'ro',
    limosaFin: new Date(Date.now() + 180 * 86_400_000),
  });
  await upsertIntervenant({
    niss: '85073000358', // test value
    nom: 'Dupont',
    prenom: 'Marc',
    employeurId: interne.id,
    qualite: 'SALARIE',
    langue: 'fr',
  });

  const chantier =
    (await prisma.chantier.findFirst({ where: { organisationId: org.id, nom: 'Chantier démo — Résidence Atrium' } })) ??
    (await prisma.chantier.create({
      data: {
        organisationId: org.id,
        nom: 'Chantier démo — Résidence Atrium',
        client: 'Client démo',
        adresse: 'Grand-Place 1, 1000 Bruxelles',
        statut: 'EN_COURS',
        montantHtva: 750_000,
        ciaoActif: true,
        envoiOnss: true,
        referenceCatena: 'TESTCATENA001',
        geoLatitude: 50.8467,
        geoLongitude: 4.3525,
        geoRayonMetres: 150,
        ciaoDebut: new Date(Date.now() - 30 * 86_400_000),
      },
    }));

  const { code, expireLe } = await creerCodeActivation(prisma, ion.id);

  console.log('Seed OK');
  console.log(`  Organisation : ${org.nom} (${org.id})`);
  console.log(`  Chantier     : ${chantier.nom} (${chantier.id}) @ ${chantier.geoLatitude},${chantier.geoLongitude}`);
  console.log(`  Intervenant  : ${ion.prenom} ${ion.nom}`);
  console.log(`  Code d'activation : ${code} (expire ${expireLe.toISOString()})`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
