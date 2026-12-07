import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { peutEcrire } from '../components/Shell';
import { Badge, BadgeOpenbtp, Carte, Chargement, Erreur, Modale, Page, Tableau, useApi, Vide } from '../components/ui';
import { api, type Employeur, type Intervenant, type Me } from '../lib/api';
import { date } from '../lib/format';
import { QUALITES } from '../lib/libelles';
import { FormIntervenant } from './FormIntervenant';
import { ImportIntervenants } from './ImportIntervenants';

export function Intervenants({ me }: { me: Me }) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [modale, setModale] = useState<'creer' | 'import' | null>(null);
  const filtres = Object.fromEntries(params.entries());
  const { data: employeurs } = useApi(() => api<{ employeurs: Employeur[] }>('/employeurs').then((r) => r.employeurs));
  const { data, erreur, recharger } = useApi(() => api<{ intervenants: Intervenant[] }>(`/intervenants?${params.toString()}`).then((r) => r.intervenants), [params.toString()]);

  const setFiltre = (k: string, v: string | null) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v);
    else p.delete(k);
    setParams(p, { replace: true });
  };

  return (
    <Page
      titre="Intervenants"
      sousTitre={data ? `${data.length} intervenant${data.length > 1 ? 's' : ''}` : undefined}
      actions={
        peutEcrire(me) && (
          <>
            <button className="ob-btn" onClick={() => setModale('import')}>Importer CSV / Excel</button>
            <button className="ob-btn-primary" onClick={() => setModale('creer')}>+ Nouvel intervenant</button>
          </>
        )
      }
    >
      <Carte>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <input className="ob-input max-w-xs" placeholder="Rechercher un nom…" defaultValue={filtres.q ?? ''} onChange={(e) => setFiltre('q', e.target.value.trim() || null)} />
          <select className="ob-input max-w-xs" value={filtres.employeurId ?? ''} onChange={(e) => setFiltre('employeurId', e.target.value || null)}>
            <option value="">Tous les employeurs</option>
            {employeurs?.map((e) => (
              <option key={e.id} value={e.id}>{e.raisonSociale}</option>
            ))}
          </select>
          <select className="ob-input max-w-[10rem]" value={filtres.actif ?? ''} onChange={(e) => setFiltre('actif', e.target.value || null)}>
            <option value="">Actifs et inactifs</option>
            <option value="true">Actifs</option>
            <option value="false">Inactifs</option>
          </select>
          <Filtre actif={filtres.limosaExpirant === 'true'} onClick={() => setFiltre('limosaExpirant', filtres.limosaExpirant ? null : 'true')}>Limosa &lt; 15 jours</Filtre>
          <Filtre actif={filtres.sansAppareil === 'true'} onClick={() => setFiltre('sansAppareil', filtres.sansAppareil ? null : 'true')}>Sans appareil</Filtre>
        </div>
        <Erreur>{erreur}</Erreur>
        {!data ? (
          <Chargement />
        ) : data.length === 0 ? (
          <Vide>Aucun intervenant.</Vide>
        ) : (
          <Tableau entetes={['Nom', 'Employeur', 'NISS', 'Qualité', 'Limosa', 'Appareil', '']}>
            {data.map((i) => (
              <tr key={i.id} className="cursor-pointer hover:bg-white/60 dark:hover:bg-white/5" onClick={() => navigate(`/intervenants/${i.id}`)}>
                <td>
                  <Link to={`/intervenants/${i.id}`} className="font-semibold hover:underline" onClick={(e) => e.stopPropagation()}>
                    {i.nom} {i.prenom}
                  </Link>
                  {!i.actif && <span className="ml-2"><Badge>inactif</Badge></span>}
                </td>
                <td>{i.employeur.raisonSociale}</td>
                <td className="font-mono text-[12px]">{i.nissMasque ?? <Badge ton="probleme">manquant</Badge>}</td>
                <td>{QUALITES[i.qualite] ?? i.qualite}</td>
                <td>{i.limosaFin ? <Badge ton={i.limosaAlerte ? 'probleme' : 'neutre'}>{date(i.limosaFin)}</Badge> : '—'}</td>
                <td>{i.nbAppareils ? <Badge ton="ok">✓</Badge> : <Badge ton="attente">aucun</Badge>}</td>
                <td>{i.origine && <BadgeOpenbtp />}</td>
              </tr>
            ))}
          </Tableau>
        )}
      </Carte>
      {modale === 'creer' && employeurs && (
        <Modale titre="Nouvel intervenant" onFermer={() => setModale(null)} large>
          <FormIntervenant employeurs={employeurs} onEnregistre={(i) => navigate(`/intervenants/${i.id}?activation=1`)} />
        </Modale>
      )}
      {modale === 'import' && (
        <Modale titre="Importer des intervenants" onFermer={() => setModale(null)} large>
          <ImportIntervenants onTermine={() => { setModale(null); void recharger(); }} />
        </Modale>
      )}
    </Page>
  );
}

function Filtre({ actif, onClick, children }: { actif: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={`rounded-full border px-3 py-1.5 text-[12px] font-semibold ${actif ? 'border-accent bg-accent text-white' : 'border-gray-200 bg-white/70 text-gray-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300'}`}>
      {children}
    </button>
  );
}
