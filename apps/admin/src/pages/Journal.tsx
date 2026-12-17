import { useEffect, useState } from 'react';
import { Badge, Carte, Chargement, Erreur, messageErreur, Page, Tableau, Vide } from '../components/ui';
import { api } from '../lib/api';
import { dateHeure } from '../lib/format';

interface Ligne {
  id: string;
  date: string;
  action: string;
  acteur: string;
  alerte: boolean;
  intervenant: { nom: string } | null;
  chantier: { nom: string } | null;
  details: unknown;
}

const FAMILLES = [
  ['', 'Tout'],
  ['pointage.', 'Pointages'],
  ['onss.', 'ONSS'],
  ['synchro.', 'OpenBTP'],
  ['admin.', 'Connexions'],
  ['intervenant.', 'Intervenants'],
  ['chantier.', 'Chantiers'],
  ['parametres.', 'Paramètres'],
  ['export.', 'Exports'],
] as const;

/** Who did what, when (SPEC §12). Read-only. */
export function Journal() {
  const [action, setAction] = useState('');
  const [alertes, setAlertes] = useState(false);
  const [lignes, setLignes] = useState<Ligne[] | null>(null);
  const [suivant, setSuivant] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const charger = async (avant: string | null) => {
    try {
      const q = new URLSearchParams({ limite: '50', ...(action ? { action } : {}), ...(alertes ? { alertes: 'oui' } : {}), ...(avant ? { avant } : {}) });
      const r = await api<{ lignes: Ligne[]; suivant: string | null }>(`/journal?${q}`);
      setLignes((l) => (avant && l ? [...l, ...r.lignes] : r.lignes));
      setSuivant(r.suivant);
      setErreur(null);
    } catch (e) {
      setErreur(messageErreur(e));
    }
  };
  useEffect(() => {
    setLignes(null);
    void charger(null);
  }, [action, alertes]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Page titre="Journal" sousTitre="Toutes les actions enregistrées : pointages, envois ONSS, connexions, modifications.">
      <div className="flex flex-wrap items-center gap-2">
        {FAMILLES.map(([v, l]) => (
          <button key={v} className={action === v ? 'ob-btn-primary' : 'ob-btn'} onClick={() => setAction(v)}>
            {l}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-2 text-[13px] font-semibold">
          <input type="checkbox" checked={alertes} onChange={(e) => setAlertes(e.target.checked)} /> Alertes seulement
        </label>
      </div>
      <Carte>
        <Erreur>{erreur}</Erreur>
        {!lignes ? (
          <Chargement />
        ) : lignes.length === 0 ? (
          <Vide>Aucune entrée.</Vide>
        ) : (
          <>
            <Tableau entetes={['Date', 'Action', 'Par', 'Concerne', 'Détail']}>
              {lignes.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap">{dateHeure(l.date)}</td>
                  <td className="whitespace-nowrap font-mono text-[12px]">
                    {l.action} {l.alerte && <Badge ton="attente">alerte</Badge>}
                  </td>
                  <td>{l.acteur}</td>
                  <td>{[l.intervenant?.nom, l.chantier?.nom].filter(Boolean).join(' · ') || '—'}</td>
                  <td className="max-w-[320px] truncate font-mono text-[11px] text-gray-500" title={l.details ? JSON.stringify(l.details) : ''}>
                    {l.details ? JSON.stringify(l.details) : ''}
                  </td>
                </tr>
              ))}
            </Tableau>
            {suivant && (
              <div className="mt-4 text-center">
                <button className="ob-btn" onClick={() => charger(suivant)}>
                  Plus ancien
                </button>
              </div>
            )}
          </>
        )}
      </Carte>
    </Page>
  );
}
