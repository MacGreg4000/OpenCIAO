import { intervenantCreateSchema, LANGUES, QUALITES_INTERVENANT, type IntervenantCreate } from '@pointage/shared';
import type { Employeur } from '@prisma/client';
import ExcelJS from 'exceljs';
import { encryptNiss, hashNiss } from '../lib/crypto.js';
import { journaliser } from '../lib/journal.js';
import { prisma } from '../lib/prisma.js';
import { emettre, intervenantSortant } from '../sync/outbox.js';

/**
 * Workers import (SPEC §12.2) from CSV (";" or "," separated, UTF-8) or Excel (.xlsx).
 * First row = headers. Columns: nom, prenom, niss, employeur (name, BCE or VAT number),
 * qualite, langue, telephone, email, limosa_reference, limosa_debut, limosa_fin.
 * Dry run first (report per line), then the same file is sent with `confirmer`.
 */
export const MAX_LIGNES = 2000;

export interface LigneRapport {
  ligne: number;
  nom: string;
  prenom: string;
  statut: 'A_CREER' | 'CREE' | 'DOUBLON' | 'ERREUR';
  erreurs: string[];
}

const ALIAS: Record<string, string> = {
  nom: 'nom', name: 'nom', 'nom de famille': 'nom',
  prenom: 'prenom', 'prénom': 'prenom', firstname: 'prenom',
  niss: 'niss', 'numero national': 'niss', 'numéro national': 'niss', 'registre national': 'niss', bis: 'niss', 'niss/bis': 'niss',
  employeur: 'employeur', 'sous-traitant': 'employeur', 'sous traitant': 'employeur', societe: 'employeur', 'société': 'employeur',
  qualite: 'qualite', 'qualité': 'qualite', statut: 'qualite',
  langue: 'langue', language: 'langue',
  telephone: 'telephone', 'téléphone': 'telephone', gsm: 'telephone',
  email: 'email', 'e-mail': 'email',
  limosa_reference: 'limosaReference', limosa: 'limosaReference', 'reference limosa': 'limosaReference', 'référence limosa': 'limosaReference',
  limosa_debut: 'limosaDebut', 'limosa debut': 'limosaDebut', 'limosa début': 'limosaDebut',
  limosa_fin: 'limosaFin', 'limosa fin': 'limosaFin',
};

const cle = (h: string) => ALIAS[h.trim().toLowerCase().replace(/\s+/g, ' ')] ?? null;

/** Minimal RFC 4180 parser (quotes, doubled quotes, CRLF), separator detected on the header line. */
export function lireCsv(texte: string): string[][] {
  const t = texte.replace(/^﻿/, '');
  const premiere = t.split(/\r?\n/, 1)[0] ?? '';
  const sep = (premiere.match(/;/g)?.length ?? 0) >= (premiere.match(/,/g)?.length ?? 0) ? ';' : ',';
  const lignes: string[][] = [];
  let ligne: string[] = [];
  let champ = '';
  let guillemets = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]!;
    if (guillemets) {
      if (ch === '"' && t[i + 1] === '"') {
        champ += '"';
        i++;
      } else if (ch === '"') guillemets = false;
      else champ += ch;
    } else if (ch === '"') guillemets = true;
    else if (ch === sep) {
      ligne.push(champ);
      champ = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      ligne.push(champ);
      lignes.push(ligne);
      ligne = [];
      champ = '';
    } else champ += ch;
  }
  if (champ || ligne.length) {
    ligne.push(champ);
    lignes.push(ligne);
  }
  return lignes.filter((l) => l.some((c) => c.trim()));
}

async function lireXlsx(buffer: Buffer): Promise<string[][]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const lignes: string[][] = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const vals: string[] = [];
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      const v = cell.value;
      vals[col - 1] =
        v instanceof Date ? v.toISOString().slice(0, 10)
        : v && typeof v === 'object' && 'text' in v ? String((v as { text: unknown }).text)
        : v && typeof v === 'object' && 'result' in v ? String((v as { result: unknown }).result ?? '')
        : v === null || v === undefined ? '' : String(v);
    });
    lignes.push(Array.from(vals, (x) => x ?? ''));
  });
  return lignes;
}

export const estXlsx = (buffer: Buffer) => buffer.subarray(0, 2).toString('latin1') === 'PK';

/** "31/12/2026", "2026-12-31" -> ISO date at noon UTC (no time-zone day shift). */
function dateIso(v: string): string | null {
  const s = v.trim();
  if (!s) return null;
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}T12:00:00Z`;
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}T12:00:00Z`;
  return 'invalide';
}

function trouverEmployeur(employeurs: Employeur[], v: string): Employeur | null {
  const s = v.trim().toLowerCase();
  if (!s) return null;
  const chiffres = s.replace(/\D/g, '');
  return (
    employeurs.find((e) => e.raisonSociale.toLowerCase() === s) ??
    (chiffres.length >= 9 ? employeurs.find((e) => e.numeroBce && e.numeroBce.endsWith(chiffres.slice(-9))) : undefined) ??
    employeurs.find((e) => e.numeroTvaEtranger && e.numeroTvaEtranger.toLowerCase().replace(/\s/g, '') === s.replace(/\s/g, '')) ??
    null
  );
}

export async function importerIntervenants(
  organisationId: string,
  fichier: Buffer,
  opts: { confirmer: boolean; acteur: string },
): Promise<{ lignes: LigneRapport[]; resume: Record<LigneRapport['statut'], number> }> {
  const brut = estXlsx(fichier) ? await lireXlsx(fichier) : lireCsv(fichier.toString('utf8'));
  const [entete, ...donnees] = brut;
  if (!entete) throw new ImportInvalide('Fichier vide');
  const colonnes = entete.map(cle);
  for (const requise of ['nom', 'prenom', 'niss', 'employeur']) {
    if (!colonnes.includes(requise)) throw new ImportInvalide(`Colonne manquante : ${requise}`);
  }
  if (donnees.length > MAX_LIGNES) throw new ImportInvalide(`Au maximum ${MAX_LIGNES} lignes par import`);

  const employeurs = await prisma.employeur.findMany({ where: { organisationId, actif: true } });
  const existants = new Set(
    (await prisma.intervenant.findMany({ where: { organisationId, nissHash: { not: null } }, select: { nissHash: true } })).map((i) => i.nissHash!),
  );
  const dansFichier = new Set<string>();
  const lignes: LigneRapport[] = [];
  const aCreer: { rapport: LigneRapport; data: IntervenantCreate }[] = [];

  donnees.forEach((cells, idx) => {
    const v: Record<string, string> = {};
    colonnes.forEach((c, i) => {
      if (c) v[c] = (cells[i] ?? '').trim();
    });
    const rapport: LigneRapport = { ligne: idx + 2, nom: v.nom ?? '', prenom: v.prenom ?? '', statut: 'ERREUR', erreurs: [] };
    lignes.push(rapport);
    const employeur = trouverEmployeur(employeurs, v.employeur ?? '');
    if (!employeur) rapport.erreurs.push(`Employeur introuvable : « ${v.employeur ?? ''} »`);
    const qualite = (v.qualite ?? '').toUpperCase().replace(/É/g, 'E') || 'SALARIE';
    const langue = (v.langue ?? '').toLowerCase() || employeur?.langue || 'fr';
    const dates = { limosaDebut: dateIso(v.limosaDebut ?? ''), limosaFin: dateIso(v.limosaFin ?? '') };
    for (const [k, d] of Object.entries(dates)) if (d === 'invalide') rapport.erreurs.push(`Date invalide (${k === 'limosaDebut' ? 'limosa_debut' : 'limosa_fin'}) : utiliser JJ/MM/AAAA`);
    if (!(QUALITES_INTERVENANT as readonly string[]).includes(qualite)) rapport.erreurs.push(`Qualité inconnue : ${v.qualite} (${QUALITES_INTERVENANT.join(', ')})`);
    if (!(LANGUES as readonly string[]).includes(langue)) rapport.erreurs.push(`Langue inconnue : ${v.langue}`);
    const parsed = intervenantCreateSchema.safeParse({
      employeurId: employeur?.id ?? 'x',
      nom: v.nom,
      prenom: v.prenom,
      niss: v.niss ?? '',
      qualite,
      langue,
      telephone: v.telephone,
      email: v.email,
      limosaReference: v.limosaReference,
      limosaDebut: dates.limosaDebut === 'invalide' ? null : dates.limosaDebut,
      limosaFin: dates.limosaFin === 'invalide' ? null : dates.limosaFin,
    });
    // Never echo the NISS itself in the report.
    if (!parsed.success) for (const i of parsed.error.issues) if (!['qualite', 'langue', 'employeurId'].includes(String(i.path[0]))) rapport.erreurs.push(`${String(i.path[0])} : ${i.message}`);
    if (rapport.erreurs.length || !parsed.success) return;
    const h = hashNiss(parsed.data.niss);
    if (existants.has(h) || dansFichier.has(h)) {
      rapport.statut = 'DOUBLON';
      rapport.erreurs.push(existants.has(h) ? 'NISS déjà présent dans Pointage' : 'NISS en double dans le fichier');
      return;
    }
    dansFichier.add(h);
    rapport.statut = 'A_CREER';
    aCreer.push({ rapport, data: parsed.data });
  });

  if (opts.confirmer && aCreer.length) {
    await prisma.$transaction(
      async (tx) => {
        for (const { rapport, data } of aCreer) {
          const { niss, ...rest } = data;
          const i = await tx.intervenant.create({ data: { ...rest, organisationId, nissChiffre: encryptNiss(niss), nissHash: hashNiss(niss) }, include: { employeur: true } });
          await emettre(tx, organisationId, 'intervenant', i.id, intervenantSortant(i));
          rapport.statut = 'CREE';
        }
        await journaliser(tx, { organisationId, acteur: opts.acteur, action: 'intervenant.import', details: { crees: aCreer.length, lignes: lignes.length } });
      },
      { timeout: 60_000 },
    );
  }
  const resume = { A_CREER: 0, CREE: 0, DOUBLON: 0, ERREUR: 0 };
  for (const l of lignes) resume[l.statut]++;
  return { lignes, resume };
}

export class ImportInvalide extends Error {}
