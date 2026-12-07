import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { CarteZone, geocoder } from '../components/CarteZone';
import { peutEcrire } from '../components/Shell';
import { Badge, BadgeOpenbtp, Carte, Champ, Chargement, Erreur, messageErreur, Modale, Page, Tableau, useApi, Vide } from '../components/ui';
import { api, type Autorisation, type Chantier, type Employeur, type Intervenant, type Me } from '../lib/api';
import { date, depuisInputDate, svgDataUrl, versInputDate } from '../lib/format';
import { MANQUES, ORIGINES_AUTORISATION, STATUTS_CHANTIER } from '../lib/libelles';

const CATENA = /^[A-HJ-NP-Z0-9]{13}$/;

export function ChantierFiche({ me }: { me: Me }) {
  const { id } = useParams();
  const { data: c, erreur, setData } = useApi(() => api<Chantier>(`/chantiers/${id}`), [id]);
  const [qr, setQr] = useState<{ lien: string; qrSvg: string } | null>(null);
  const ecrire = peutEcrire(me);
  if (erreur) return <Erreur>{erreur}</Erreur>;
  if (!c) return <Chargement />;
  return (
    <Page
      titre={<span className="flex items-center gap-2">{c.nom} {c.origine && <BadgeOpenbtp />}</span>}
      sousTitre={<Link to="/chantiers" className="hover:underline">← Chantiers</Link>}
      actions={<button className="ob-btn" onClick={async () => setQr(await api(`/chantiers/${c.id}/qr`))}>QR du chantier</button>}
    >
      {c.manques.length > 0 && (
        <div className="space-y-1">
          {c.manques.map((m) => <p key={m} className="rounded-row bg-attente/15 px-4 py-2 text-[13px] font-semibold text-amber-800 dark:text-amber-200">⚠ {MANQUES[m] ?? m}</p>)}
        </div>
      )}
      <Carte titre="Informations" actions={c.origine && <span className="text-[12px] text-gray-500">Se modifient dans OpenBTP</span>}>
        <dl className="grid gap-x-6 gap-y-3 text-[13px] sm:grid-cols-4">
          <Info l="Client">{c.client ?? '—'}</Info>
          <Info l="Adresse">{c.adresse ?? '—'}</Info>
          <Info l="Statut">{STATUTS_CHANTIER[c.statut] ?? c.statut}</Info>
          <Info l="Montant HTVA">{c.montantHtva !== null ? `${c.montantHtva.toLocaleString('fr-BE')} €` : '—'}</Info>
        </dl>
      </Carte>
      <OngletPointage chantier={c} modifiable={ecrire} onEnregistre={setData} />
      <Autorisations chantier={c} modifiable={ecrire} />
      {qr && (
        <Modale titre="QR du chantier" onFermer={() => setQr(null)}>
          <div className="text-center">
            <p className="text-xl font-bold">{c.nom}</p>
            <p className="text-[13px] text-gray-500">{c.adresse}</p>
            <img src={svgDataUrl(qr.qrSvg)} alt="QR du chantier" className="mx-auto my-4 h-72 w-72 rounded-row bg-white p-2" />
            <p className="text-[15px] font-semibold">Pointage obligatoire : scanne ce code avec l’app Pointage chantier.</p>
            <p className="text-[12px] text-gray-500">À afficher à l’entrée du chantier.</p>
          </div>
          <div className="mt-4 flex justify-center print:hidden">
            <button className="ob-btn-primary" onClick={() => window.print()}>Imprimer</button>
          </div>
        </Modale>
      )}
    </Page>
  );
}

function Info({ l, children }: { l: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{l}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}

function OngletPointage({ chantier: c, modifiable, onEnregistre }: { chantier: Chantier; modifiable: boolean; onEnregistre: (c: Chantier) => void }) {
  const initial = () => ({
    ciaoActif: c.ciaoActif,
    envoiOnss: c.envoiOnss,
    referenceCatena: c.referenceCatena ?? '',
    geoLatitude: c.geoLatitude,
    geoLongitude: c.geoLongitude,
    geoRayonMetres: c.geoRayonMetres,
    ciaoDebut: versInputDate(c.ciaoDebut),
    ciaoFin: versInputDate(c.ciaoFin),
  });
  const [v, setV] = useState(initial);
  const [erreur, setErreur] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => setV(initial()), [c]); // eslint-disable-line react-hooks/exhaustive-deps
  const catena = v.referenceCatena.trim().toUpperCase();
  const catenaInvalide = catena !== '' && !CATENA.test(catena);

  async function enregistrer() {
    setEnvoi(true);
    setErreur(null);
    setOk(false);
    try {
      const r = await api<Chantier>(`/chantiers/${c.id}`, {
        method: 'PATCH',
        body: { ...v, referenceCatena: catena || null, ciaoDebut: depuisInputDate(v.ciaoDebut), ciaoFin: depuisInputDate(v.ciaoFin) },
      });
      onEnregistre(r);
      setOk(true);
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setEnvoi(false);
    }
  }

  async function centrerSurAdresse() {
    if (!c.adresse) return;
    setErreur(null);
    const r = await geocoder(c.adresse).catch(() => null);
    if (r) setV({ ...v, geoLatitude: r.lat, geoLongitude: r.lng });
    else setErreur('Adresse introuvable sur la carte : clique sur la carte pour placer le chantier.');
  }

  return (
    <Carte titre="Pointage" actions={modifiable && <button className="ob-btn-primary" onClick={enregistrer} disabled={envoi || catenaInvalide}>Enregistrer</button>}>
      <fieldset disabled={!modifiable} className="grid gap-5 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-2">
          <label className="flex items-start gap-2 text-[13px]">
            <input type="checkbox" className="mt-0.5" checked={v.ciaoActif} onChange={(e) => setV({ ...v, ciaoActif: e.target.checked })} />
            <span><b>Soumis à l’obligation CIAO</b><br /><span className="text-gray-500">Les ouvriers voient ce chantier et y pointent.</span></span>
          </label>
          <label className="flex items-start gap-2 text-[13px]">
            <input type="checkbox" className="mt-0.5" checked={v.envoiOnss} onChange={(e) => setV({ ...v, envoiOnss: e.target.checked })} />
            <span><b>Envoyer les pointages à l’ONSS</b><br /><span className="text-gray-500">Décoché : pointage interne seulement (chantier sous le seuil).</span></span>
          </label>
          <Champ label="Référence Catena" aide={catenaInvalide ? <span className="text-probleme">13 caractères : chiffres et lettres, sans I ni O.</span> : 'Fournie à la déclaration du chantier (13 caractères).'}>
            <input className="ob-input font-mono uppercase" maxLength={13} value={v.referenceCatena} onChange={(e) => setV({ ...v, referenceCatena: e.target.value })} />
          </Champ>
          <div className="grid grid-cols-2 gap-3">
            <Champ label="Début des travaux"><input className="ob-input" type="date" value={v.ciaoDebut} onChange={(e) => setV({ ...v, ciaoDebut: e.target.value })} /></Champ>
            <Champ label="Réception provisoire"><input className="ob-input" type="date" value={v.ciaoFin} onChange={(e) => setV({ ...v, ciaoFin: e.target.value })} /></Champ>
          </div>
          <Champ label={`Rayon de la zone : ${v.geoRayonMetres} m`} aide="Un pointage est accepté jusqu’à rayon + précision GPS + 50 m.">
            <input type="range" min={20} max={1000} step={10} className="w-full accent-accent" value={v.geoRayonMetres} onChange={(e) => setV({ ...v, geoRayonMetres: Number(e.target.value) })} />
          </Champ>
          <p className="text-[12px] text-gray-500">
            Centre : {v.geoLatitude !== null && v.geoLongitude !== null ? <span className="font-mono">{v.geoLatitude}, {v.geoLongitude}</span> : 'non placé'}
            {modifiable && c.adresse && <button type="button" className="ml-2 font-semibold text-accent hover:underline" onClick={centrerSurAdresse}>Centrer sur l’adresse</button>}
          </p>
          <Erreur>{erreur}</Erreur>
          {ok && <p className="rounded-row bg-ok/15 px-3 py-2 text-[13px] font-semibold text-emerald-700 dark:text-emerald-300">Enregistré ✓</p>}
        </div>
        <div className="lg:col-span-3">
          <CarteZone lat={v.geoLatitude} lng={v.geoLongitude} rayon={v.geoRayonMetres} modifiable={modifiable} onChange={(lat, lng) => setV({ ...v, geoLatitude: lat, geoLongitude: lng })} />
          {modifiable && <p className="mt-1 text-[12px] text-gray-500">Clique sur la carte pour placer le centre du chantier.</p>}
        </div>
      </fieldset>
    </Carte>
  );
}

function Autorisations({ chantier, modifiable }: { chantier: Chantier; modifiable: boolean }) {
  const { data, erreur, recharger } = useApi(() => api<{ autorisations: Autorisation[] }>(`/chantiers/${chantier.id}/autorisations`).then((r) => r.autorisations), [chantier.id]);
  const [ajout, setAjout] = useState(false);
  const [action, setAction] = useState<string | null>(null);
  async function desactiver(a: Autorisation) {
    try {
      await api(`/chantiers/${chantier.id}/autorisations/${a.id}/desactiver`, { method: 'POST' });
      await recharger();
    } catch (e) {
      setAction(messageErreur(e));
    }
  }
  return (
    <Carte
      titre="Autorisations"
      actions={modifiable && <button className="ob-btn" onClick={() => setAjout(true)}>+ Autoriser</button>}
    >
      <p className="mb-3 text-[12px] text-gray-500">
        Qui voit ce chantier dans l’app quand « tous les chantiers visibles » est désactivé. Le planning et les commandes d’OpenBTP créent les autorisations automatiquement.
      </p>
      <Erreur>{erreur ?? action}</Erreur>
      {!data ? (
        <Chargement />
      ) : data.length === 0 ? (
        <Vide>Aucune autorisation.</Vide>
      ) : (
        <Tableau entetes={['Pour', 'Origine', 'Période', 'État', '']}>
          {data.map((a) => (
            <tr key={a.id} className={a.actif ? '' : 'opacity-50'}>
              <td className="font-semibold">
                {a.intervenant ? <Link to={`/intervenants/${a.intervenant.id}`} className="hover:underline">{a.intervenant.prenom} {a.intervenant.nom}</Link> : <>Équipe {a.employeur?.raisonSociale}</>}
              </td>
              <td>{ORIGINES_AUTORISATION[a.origine] ?? a.origine}</td>
              <td>{a.debut || a.fin ? `${date(a.debut)} → ${date(a.fin)}` : 'Toujours'}</td>
              <td>{a.actif ? <Badge ton="ok">active</Badge> : <Badge>désactivée</Badge>}</td>
              <td className="text-right">{modifiable && a.actif && a.origine === 'MANUELLE' && <button className="ob-btn min-h-[30px] px-3 text-[12px]" onClick={() => desactiver(a)}>Désactiver</button>}</td>
            </tr>
          ))}
        </Tableau>
      )}
      {ajout && (
        <Modale titre="Nouvelle autorisation" onFermer={() => setAjout(false)}>
          <FormAutorisation chantierId={chantier.id} onCree={() => { setAjout(false); void recharger(); }} />
        </Modale>
      )}
    </Carte>
  );
}

function FormAutorisation({ chantierId, onCree }: { chantierId: string; onCree: () => void }) {
  const { data: employeurs } = useApi(() => api<{ employeurs: Employeur[] }>('/employeurs').then((r) => r.employeurs.filter((e) => e.actif)));
  const { data: intervenants } = useApi(() => api<{ intervenants: Intervenant[] }>('/intervenants?actif=true').then((r) => r.intervenants));
  const [cible, setCible] = useState<'employeur' | 'intervenant'>('employeur');
  const [v, setV] = useState({ id: '', debut: '', fin: '' });
  const [erreur, setErreur] = useState<string | null>(null);
  async function creer(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api(`/chantiers/${chantierId}/autorisations`, {
        body: { ...(cible === 'employeur' ? { employeurId: v.id } : { intervenantId: v.id }), debut: depuisInputDate(v.debut), fin: depuisInputDate(v.fin) },
      });
      onCree();
    } catch (err) {
      setErreur(messageErreur(err));
    }
  }
  return (
    <form onSubmit={creer} className="space-y-4">
      <div className="flex gap-2">
        {(['employeur', 'intervenant'] as const).map((k) => (
          <button type="button" key={k} onClick={() => { setCible(k); setV({ ...v, id: '' }); }} className={`rounded-full px-3 py-1.5 text-[12px] font-semibold ${cible === k ? 'bg-accent text-white' : 'bg-white/70 text-gray-600 dark:bg-gray-800'}`}>
            {k === 'employeur' ? 'Toute une équipe' : 'Un intervenant'}
          </button>
        ))}
      </div>
      <Champ label={cible === 'employeur' ? 'Employeur' : 'Intervenant'}>
        <select className="ob-input" required value={v.id} onChange={(e) => setV({ ...v, id: e.target.value })}>
          <option value="">Choisir…</option>
          {cible === 'employeur'
            ? employeurs?.map((e) => <option key={e.id} value={e.id}>{e.raisonSociale}</option>)
            : intervenants?.map((i) => <option key={i.id} value={i.id}>{i.nom} {i.prenom} ({i.employeur.raisonSociale})</option>)}
        </select>
      </Champ>
      <div className="grid grid-cols-2 gap-3">
        <Champ label="Du (facultatif)"><input className="ob-input" type="date" value={v.debut} onChange={(e) => setV({ ...v, debut: e.target.value })} /></Champ>
        <Champ label="Au (facultatif)"><input className="ob-input" type="date" value={v.fin} onChange={(e) => setV({ ...v, fin: e.target.value })} /></Champ>
      </div>
      <Erreur>{erreur}</Erreur>
      <div className="flex justify-end"><button className="ob-btn-primary">Autoriser</button></div>
    </form>
  );
}
