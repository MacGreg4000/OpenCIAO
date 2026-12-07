import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { peutEcrire } from '../components/Shell';
import { Badge, BadgeOpenbtp, Carte, Champ, Chargement, Erreur, messageErreur, Modale, Page, Tableau, useApi, Vide } from '../components/ui';
import { api, type Employeur, type Me } from '../lib/api';
import { LANGUES, TYPES_EMPLOYEUR } from '../lib/libelles';

export function Employeurs({ me }: { me: Me }) {
  const { data, erreur, recharger } = useApi(() => api<{ employeurs: Employeur[] }>('/employeurs').then((r) => r.employeurs));
  const [edition, setEdition] = useState<Employeur | 'nouveau' | null>(null);
  const ecrire = peutEcrire(me);
  return (
    <Page
      titre="Employeurs"
      sousTitre="Les sous-traitants viennent d’OpenBTP. Tu peux en créer à la main si besoin."
      actions={ecrire && <button className="ob-btn-primary" onClick={() => setEdition('nouveau')}>+ Nouvel employeur</button>}
    >
      <Carte>
        <Erreur>{erreur}</Erreur>
        {!data ? (
          <Chargement />
        ) : data.length === 0 ? (
          <Vide>Aucun employeur.</Vide>
        ) : (
          <Tableau entetes={['Raison sociale', 'Type', 'BCE / TVA', 'Langue', 'Intervenants', '']}>
            {data.map((e) => (
              <tr key={e.id}>
                <td className="font-semibold">
                  {e.raisonSociale} {!e.actif && <Badge>inactif</Badge>}
                </td>
                <td>{TYPES_EMPLOYEUR[e.type] ?? e.type}</td>
                <td className="font-mono text-[12px]">{e.numeroBce ?? (e.numeroTvaEtranger ? `${e.numeroTvaEtranger} (${e.pays ?? '?'})` : <Badge ton="attente">manquant</Badge>)}</td>
                <td>{LANGUES[e.langue] ?? e.langue}</td>
                <td><Link className="hover:underline" to={`/intervenants?employeurId=${e.id}`}>{e.nbIntervenants}</Link></td>
                <td className="text-right">
                  {e.origine && <BadgeOpenbtp />} {ecrire && <button className="ob-btn ml-2 min-h-[30px] px-3 text-[12px]" onClick={() => setEdition(e)}>Modifier</button>}
                </td>
              </tr>
            ))}
          </Tableau>
        )}
      </Carte>
      {edition && (
        <Modale titre={edition === 'nouveau' ? 'Nouvel employeur' : edition.raisonSociale} onFermer={() => setEdition(null)}>
          <FormEmployeur employeur={edition === 'nouveau' ? null : edition} onEnregistre={() => { setEdition(null); void recharger(); }} />
        </Modale>
      )}
    </Page>
  );
}

function FormEmployeur({ employeur, onEnregistre }: { employeur: Employeur | null; onEnregistre: () => void }) {
  const verrouille = !!employeur && (employeur.origine !== null || employeur.type === 'INTERNE');
  const [v, setV] = useState({
    raisonSociale: employeur?.raisonSociale ?? '',
    type: employeur?.type ?? 'SOUS_TRAITANT_BE',
    numeroBce: employeur?.numeroBce ?? '',
    numeroTvaEtranger: employeur?.numeroTvaEtranger ?? '',
    pays: employeur?.pays ?? '',
    emailContact: employeur?.emailContact ?? '',
    langue: employeur?.langue ?? 'fr',
    actif: employeur?.actif ?? true,
  });
  const [erreur, setErreur] = useState<string | null>(null);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  const be = v.type === 'SOUS_TRAITANT_BE';

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    setErreur(null);
    try {
      if (!employeur) {
        await api('/employeurs', { body: { ...v, numeroBce: be ? v.numeroBce : null, numeroTvaEtranger: be ? null : v.numeroTvaEtranger, pays: be ? null : v.pays } });
      } else if (verrouille) {
        await api(`/employeurs/${employeur.id}`, { method: 'PATCH', body: { langue: v.langue } });
      } else {
        await api(`/employeurs/${employeur.id}`, {
          method: 'PATCH',
          body: { raisonSociale: v.raisonSociale, emailContact: v.emailContact, langue: v.langue, actif: v.actif, ...(be ? { numeroBce: v.numeroBce } : { numeroTvaEtranger: v.numeroTvaEtranger, pays: v.pays }) },
        });
      }
      onEnregistre();
    } catch (err) {
      setErreur(messageErreur(err));
    }
  }

  return (
    <form onSubmit={enregistrer} className="space-y-4">
      {verrouille && <p className="text-[13px] text-gray-500">{employeur?.type === 'INTERNE' ? 'Employeur interne (ton organisation).' : 'Synchronisé depuis OpenBTP : seule la langue par défaut se règle ici.'}</p>}
      <Champ label="Raison sociale" verrou={verrouille}>
        <input className="ob-input" required disabled={verrouille} value={v.raisonSociale} onChange={set('raisonSociale')} />
      </Champ>
      {!employeur && (
        <Champ label="Type">
          <select className="ob-input" value={v.type} onChange={set('type')}>
            <option value="SOUS_TRAITANT_BE">Sous-traitant belge</option>
            <option value="SOUS_TRAITANT_ETRANGER">Sous-traitant étranger</option>
          </select>
        </Champ>
      )}
      {be ? (
        <Champ label="Numéro BCE" verrou={verrouille} aide="10 chiffres, envoyé à l’ONSS comme employeur.">
          <input className="ob-input font-mono" required={!verrouille} disabled={verrouille} value={v.numeroBce} onChange={set('numeroBce')} placeholder="0123.456.789" />
        </Champ>
      ) : (
        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <Champ label="N° TVA étranger" verrou={verrouille}>
              <input className="ob-input font-mono" required={!verrouille} disabled={verrouille} value={v.numeroTvaEtranger} onChange={set('numeroTvaEtranger')} />
            </Champ>
          </div>
          <Champ label="Pays" verrou={verrouille}>
            <input className="ob-input uppercase" maxLength={2} required={!verrouille} disabled={verrouille} value={v.pays} onChange={set('pays')} placeholder="RO" />
          </Champ>
        </div>
      )}
      <Champ label="Email de contact" verrou={verrouille}>
        <input className="ob-input" type="email" disabled={verrouille} value={v.emailContact} onChange={set('emailContact')} />
      </Champ>
      <Champ label="Langue par défaut de ses ouvriers">
        <select className="ob-input" value={v.langue} onChange={set('langue')}>
          {Object.entries(LANGUES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </Champ>
      {employeur && !verrouille && (
        <label className="flex items-center gap-2 text-[13px] font-semibold">
          <input type="checkbox" checked={v.actif} onChange={(e) => setV({ ...v, actif: e.target.checked })} /> Actif
        </label>
      )}
      <Erreur>{erreur}</Erreur>
      <div className="flex justify-end">
        <button className="ob-btn-primary">Enregistrer</button>
      </div>
    </form>
  );
}
