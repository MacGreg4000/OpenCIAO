import { useState } from 'react';
import { Badge, Erreur, messageErreur, Tableau } from '../components/ui';
import { apiFichier } from '../lib/api';

interface Rapport {
  lignes: { ligne: number; nom: string; prenom: string; statut: 'A_CREER' | 'CREE' | 'DOUBLON' | 'ERREUR'; erreurs: string[] }[];
  resume: Record<'A_CREER' | 'CREE' | 'DOUBLON' | 'ERREUR', number>;
}

const STATUTS = { A_CREER: { l: 'À créer', t: 'accent' }, CREE: { l: 'Créé', t: 'ok' }, DOUBLON: { l: 'Déjà présent', t: 'neutre' }, ERREUR: { l: 'Erreur', t: 'probleme' } } as const;

/** Two steps: check the file (dry run), then create the valid lines. */
export function ImportIntervenants({ onTermine }: { onTermine: () => void }) {
  const [fichier, setFichier] = useState<File | null>(null);
  const [rapport, setRapport] = useState<Rapport | null>(null);
  const [confirme, setConfirme] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  async function envoyer(confirmer: boolean) {
    if (!fichier) return;
    setEnvoi(true);
    setErreur(null);
    try {
      setRapport(await apiFichier<Rapport>(`/intervenants/import${confirmer ? '?confirmer=1' : ''}`, fichier));
      setConfirme(confirmer);
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-row bg-accent/5 p-3 text-[13px] text-gray-600 dark:text-gray-300">
        <p className="font-semibold">Fichier CSV (séparateur ; ou ,) ou Excel (.xlsx), première ligne = titres des colonnes.</p>
        <p className="mt-1">
          Obligatoires : <b>nom, prenom, niss, employeur</b> (nom exact, numéro BCE ou TVA). Facultatives : qualite, langue, telephone, email, limosa_reference, limosa_debut, limosa_fin (JJ/MM/AAAA).
        </p>
        <a
          className="mt-2 inline-block font-semibold text-accent hover:underline"
          download="modele-intervenants.csv"
          href={`data:text/csv;charset=utf-8,${encodeURIComponent('﻿nom;prenom;niss;employeur;qualite;langue;telephone;email;limosa_reference;limosa_debut;limosa_fin\n')}`}
        >
          Télécharger le modèle CSV
        </a>
      </div>
      <input
        type="file"
        accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={(e) => {
          setFichier(e.target.files?.[0] ?? null);
          setRapport(null);
          setConfirme(false);
        }}
        className="block text-[13px]"
      />
      <Erreur>{erreur}</Erreur>
      {rapport && (
        <>
          <div className="flex flex-wrap gap-2 text-[13px]">
            {(Object.keys(STATUTS) as (keyof typeof STATUTS)[]).filter((k) => rapport.resume[k]).map((k) => (
              <Badge key={k} ton={STATUTS[k].t}>{STATUTS[k].l} : {rapport.resume[k]}</Badge>
            ))}
          </div>
          <div className="max-h-80 overflow-y-auto">
            <Tableau entetes={['Ligne', 'Nom', 'Statut', 'Détail']}>
              {rapport.lignes.map((l) => (
                <tr key={l.ligne}>
                  <td className="tabular-nums">{l.ligne}</td>
                  <td>{l.nom} {l.prenom}</td>
                  <td><Badge ton={STATUTS[l.statut].t}>{STATUTS[l.statut].l}</Badge></td>
                  <td className="text-gray-500">{l.erreurs.join(' · ')}</td>
                </tr>
              ))}
            </Tableau>
          </div>
        </>
      )}
      <div className="flex justify-end gap-2">
        {confirme ? (
          <button className="ob-btn-primary" onClick={onTermine}>Terminé</button>
        ) : (
          <>
            <button className="ob-btn" disabled={!fichier || envoi} onClick={() => envoyer(false)}>Vérifier le fichier</button>
            <button className="ob-btn-primary" disabled={!rapport || !rapport.resume.A_CREER || envoi} onClick={() => envoyer(true)}>
              Créer {rapport?.resume.A_CREER ?? 0} intervenant{(rapport?.resume.A_CREER ?? 0) > 1 ? 's' : ''}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
