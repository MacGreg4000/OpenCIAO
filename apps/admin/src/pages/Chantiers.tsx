import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { peutEcrire } from '../components/Shell';
import { Badge, BadgeOpenbtp, Carte, Champ, Chargement, Erreur, messageErreur, Modale, Page, Tableau, useApi, Vide } from '../components/ui';
import { api, type Chantier, type Me } from '../lib/api';
import { STATUTS_CHANTIER } from '../lib/libelles';

export function Chantiers({ me }: { me: Me }) {
  const navigate = useNavigate();
  const [filtre, setFiltre] = useState<'actifs' | 'ciao' | 'tous'>('actifs');
  const [creer, setCreer] = useState(false);
  const { data, erreur } = useApi(() => api<{ chantiers: Chantier[] }>('/chantiers').then((r) => r.chantiers));
  const liste = data?.filter((c) => (filtre === 'tous' ? true : filtre === 'ciao' ? c.ciaoActif && c.actif : c.actif && c.statut !== 'TERMINE'));
  return (
    <Page
      titre="Chantiers"
      sousTitre="Synchronisés depuis OpenBTP. Règle ici l’obligation CIAO, la référence Catena et la zone."
      actions={peutEcrire(me) && <button className="ob-btn" onClick={() => setCreer(true)}>+ Chantier hors OpenBTP</button>}
    >
      <Carte>
        <div className="mb-4 flex gap-2">
          {(['actifs', 'ciao', 'tous'] as const).map((f) => (
            <button key={f} onClick={() => setFiltre(f)} className={`rounded-full px-3 py-1.5 text-[12px] font-semibold ${filtre === f ? 'bg-accent text-white' : 'bg-white/70 text-gray-600 dark:bg-gray-800 dark:text-gray-300'}`}>
              {f === 'actifs' ? 'En cours / en préparation' : f === 'ciao' ? 'Soumis au CIAO' : 'Tous'}
            </button>
          ))}
        </div>
        <Erreur>{erreur}</Erreur>
        {!liste ? (
          <Chargement />
        ) : liste.length === 0 ? (
          <Vide>Aucun chantier.</Vide>
        ) : (
          <Tableau entetes={['Chantier', 'Client', 'Statut', 'CIAO', 'Catena', 'Zone', '']}>
            {liste.map((c) => (
              <tr key={c.id} className="cursor-pointer hover:bg-white/60 dark:hover:bg-white/5" onClick={() => navigate(`/chantiers/${c.id}`)}>
                <td>
                  <Link to={`/chantiers/${c.id}`} className="font-semibold hover:underline" onClick={(e) => e.stopPropagation()}>{c.nom}</Link>
                  <p className="text-[11px] text-gray-500">{c.adresse}</p>
                </td>
                <td>{c.client ?? '—'}</td>
                <td>{STATUTS_CHANTIER[c.statut] ?? c.statut}</td>
                <td>{c.ciaoActif ? <Badge ton="accent">{c.envoiOnss ? 'Oui' : 'Interne'}</Badge> : <Badge>Non</Badge>}</td>
                <td className="font-mono text-[12px]">{c.referenceCatena ?? (c.ciaoActif ? <Badge ton="probleme">manquante</Badge> : '—')}</td>
                <td>{c.manques.includes('ZONE') ? <Badge ton="attente">à placer</Badge> : <Badge ton="ok">{c.geoRayonMetres} m</Badge>}</td>
                <td>{c.origine && <BadgeOpenbtp />}</td>
              </tr>
            ))}
          </Tableau>
        )}
      </Carte>
      {creer && (
        <Modale titre="Chantier hors OpenBTP" onFermer={() => setCreer(false)}>
          <FormNouveauChantier onCree={(c) => navigate(`/chantiers/${c.id}`)} />
        </Modale>
      )}
    </Page>
  );
}

function FormNouveauChantier({ onCree }: { onCree: (c: Chantier) => void }) {
  const [v, setV] = useState({ nom: '', client: '', adresse: '', statut: 'EN_COURS' });
  const [erreur, setErreur] = useState<string | null>(null);
  async function creer(e: FormEvent) {
    e.preventDefault();
    try {
      onCree(await api<Chantier>('/chantiers', { body: v }));
    } catch (err) {
      setErreur(messageErreur(err));
    }
  }
  return (
    <form onSubmit={creer} className="space-y-4">
      <p className="text-[13px] text-gray-500">Normalement les chantiers viennent d’OpenBTP. À utiliser seulement pour un chantier qui n’y est pas.</p>
      <Champ label="Nom"><input className="ob-input" required value={v.nom} onChange={(e) => setV({ ...v, nom: e.target.value })} /></Champ>
      <Champ label="Client"><input className="ob-input" value={v.client} onChange={(e) => setV({ ...v, client: e.target.value })} /></Champ>
      <Champ label="Adresse"><input className="ob-input" value={v.adresse} onChange={(e) => setV({ ...v, adresse: e.target.value })} /></Champ>
      <Champ label="Statut">
        <select className="ob-input" value={v.statut} onChange={(e) => setV({ ...v, statut: e.target.value })}>
          {Object.entries(STATUTS_CHANTIER).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </Champ>
      <Erreur>{erreur}</Erreur>
      <div className="flex justify-end"><button className="ob-btn-primary">Créer</button></div>
    </form>
  );
}
