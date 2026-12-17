import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { peutEcrire } from '../components/Shell';
import { Badge, BadgeOpenbtp, Carte, Chargement, Erreur, messageErreur, Modale, Page, Tableau, useApi, Vide } from '../components/ui';
import { api, type Employeur, type IntervenantDetail, type Me, type QrActivation } from '../lib/api';
import { date, dateHeure, svgDataUrl } from '../lib/format';
import { LANGUES, QUALITES, STATUTS_POINTAGE } from '../lib/libelles';
import { FormIntervenant } from './FormIntervenant';

export function IntervenantFiche({ me }: { me: Me }) {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const { data: i, erreur, recharger } = useApi(() => api<IntervenantDetail>(`/intervenants/${id}`), [id]);
  const { data: employeurs } = useApi(() => api<{ employeurs: Employeur[] }>('/employeurs').then((r) => r.employeurs));
  const [edition, setEdition] = useState(false);
  const [qr, setQr] = useState<QrActivation | null>(null);
  const [action, setAction] = useState<string | null>(null);
  const ecrire = peutEcrire(me);

  async function genererQr() {
    setAction(null);
    try {
      setQr(await api<QrActivation>(`/intervenants/${id}/activation`, { method: 'POST' }));
    } catch (e) {
      setAction(messageErreur(e));
    }
  }

  // Right after creation: open the activation QR directly.
  useEffect(() => {
    if (params.get('activation') === '1' && i && ecrire && !qr) {
      setParams({}, { replace: true });
      void genererQr();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i]);

  async function revoquer(appareilId: string) {
    if (!confirm('Révoquer cet appareil ? Il ne pourra plus pointer et devra être réactivé avec un nouveau QR.')) return;
    try {
      await api(`/intervenants/${id}/appareils/${appareilId}/revoquer`, { method: 'POST' });
      await recharger();
    } catch (e) {
      setAction(messageErreur(e));
    }
  }

  if (erreur) return <Erreur>{erreur}</Erreur>;
  if (!i) return <Chargement />;

  return (
    <Page
      titre={
        <span className="flex items-center gap-2">
          {i.prenom} {i.nom} {i.origine && <BadgeOpenbtp />} {!i.actif && <Badge>inactif</Badge>}
        </span>
      }
      sousTitre={<Link to="/intervenants" className="hover:underline">← Intervenants</Link>}
      actions={
        ecrire && (
          <>
            <button className="ob-btn" onClick={() => setEdition(true)}>Modifier</button>
            <button className="ob-btn-primary" onClick={genererQr} disabled={!i.actif}>QR d’activation</button>
          </>
        )
      }
    >
      <Erreur>{action}</Erreur>
      <div className="grid gap-4 lg:grid-cols-3">
        <Carte titre="Identité" className="lg:col-span-2">
          <dl className="grid gap-x-6 gap-y-3 text-[13px] sm:grid-cols-2">
            <Info l="Employeur"><Link to={`/intervenants?employeurId=${i.employeur.id}`} className="hover:underline">{i.employeur.raisonSociale}</Link></Info>
            <Info l="NISS / BIS"><span className="font-mono">{i.nissMasque ?? <Badge ton="probleme">manquant : pas d’envoi ONSS</Badge>}</span></Info>
            <Info l="Qualité">{QUALITES[i.qualite] ?? i.qualite}</Info>
            <Info l="Langue de l’app">
              {LANGUES[i.langue] ?? i.langue}
              <a className="ml-2 text-accent hover:underline" target="_blank" rel="noreferrer" href={lienGuide(i.langue)}>guide à imprimer</a>
            </Info>
            <Info l="Téléphone">{i.telephone ?? '—'}</Info>
            <Info l="Email">{i.email ?? '—'}</Info>
            <Info l="Limosa">
              {i.limosaReference ?? '—'}
              {i.limosaFin && (
                <span className="ml-2"><Badge ton={i.limosaAlerte ? 'probleme' : 'neutre'}>{date(i.limosaDebut)} → {date(i.limosaFin)}</Badge></span>
              )}
            </Info>
          </dl>
        </Carte>
        <Carte titre="Appareils">
          {i.appareils.length === 0 ? (
            <Vide>Aucun appareil activé.{i.codesActifs.length > 0 && ` Un code est en attente jusqu’au ${dateHeure(i.codesActifs[0]!.expireLe)}.`}</Vide>
          ) : (
            <ul className="space-y-2 text-[13px]">
              {i.appareils.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2 rounded-row bg-white/50 p-2 dark:bg-white/5">
                  <div>
                    <p className="font-semibold">{a.plateforme === 'ios' ? 'iPhone' : 'Android'} {a.modele ?? ''}</p>
                    <p className="text-[11px] text-gray-500">Activé le {date(a.createdAt)} · vu {dateHeure(a.dernierContact)}{a.versionApp ? ` · v${a.versionApp}` : ''}</p>
                  </div>
                  {a.revoque ? <Badge ton="probleme">révoqué</Badge> : ecrire && <button className="ob-btn min-h-[32px] px-3 text-[12px]" onClick={() => revoquer(a.id)}>Révoquer</button>}
                </li>
              ))}
            </ul>
          )}
        </Carte>
      </div>
      <Carte titre="Derniers pointages">
        {i.pointages.length === 0 ? (
          <Vide>Aucun pointage.</Vide>
        ) : (
          <Tableau entetes={['Date', 'Type', 'Chantier', 'Statut', 'Validité ONSS']}>
            {i.pointages.map((p) => (
              <tr key={p.id}>
                <td className="tabular-nums">{dateHeure(p.horodatage)}</td>
                <td><Badge ton={p.type === 'IN' ? 'ok' : 'neutre'}>{p.type}</Badge></td>
                <td><Link to={`/chantiers/${p.chantier.id}`} className="hover:underline">{p.chantier.nom}</Link></td>
                <td><Badge ton={STATUTS_POINTAGE[p.statut]?.ton}>{STATUTS_POINTAGE[p.statut]?.libelle ?? p.statut}</Badge></td>
                <td>{p.onssValidite ? <Badge ton={p.onssValidite === 'VALIDATED' ? 'ok' : p.onssValidite === 'FAILED' ? 'probleme' : 'attente'}>{p.onssValidite}</Badge> : '—'}</td>
              </tr>
            ))}
          </Tableau>
        )}
      </Carte>
      {edition && employeurs && (
        <Modale titre="Modifier l’intervenant" onFermer={() => setEdition(false)} large>
          {i.origine && i.champsVerrouilles.length > 0 && (
            <p className="mb-3 text-[13px] text-gray-500">Ouvrier interne synchronisé depuis OpenBTP : nom, prénom, contact et statut se modifient dans OpenBTP.</p>
          )}
          <FormIntervenant employeurs={employeurs} intervenant={i} onEnregistre={() => { setEdition(false); void recharger(); }} />
        </Modale>
      )}
      {qr && <ModaleQr qr={qr} nom={`${i.prenom} ${i.nom}`} langue={i.langue} onFermer={() => { setQr(null); void recharger(); }} />}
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

/** Printable activation sheet + sharing (copy, WhatsApp, email). */
/** One-page worker guide, opened in the worker's language (apps/admin/public/guide.html). */
const lienGuide = (langue: string) => `${window.location.origin}/guide.html#${encodeURIComponent(langue)}`;

function ModaleQr({ qr, nom, langue, onFermer }: { qr: QrActivation; nom: string; langue: string; onFermer: () => void }) {
  const [copie, setCopie] = useState(false);
  const message = `Bonjour ${nom}, voici ton lien pour activer l’app Pointage chantier : ${qr.lien} (code ${qr.code}, valable jusqu’au ${dateHeure(qr.expireLe)}). Mode d’emploi : ${lienGuide(langue)}`;
  return (
    <Modale titre="QR d’activation" onFermer={onFermer}>
      <div className="text-center">
        <p className="hidden text-xl font-bold print:block">Pointage chantier</p>
        <p className="text-[15px] font-semibold">{nom}</p>
        <img src={svgDataUrl(qr.qrSvg)} alt={`QR d’activation de ${nom}`} className="mx-auto my-4 h-64 w-64 rounded-row bg-white p-2" />
        <p className="text-[13px] text-gray-500">ou saisir le code dans l’app</p>
        <p className="my-1 font-mono text-3xl font-bold tracking-[0.3em]">{qr.code}</p>
        <p className="text-[12px] text-gray-500">Usage unique · valable jusqu’au {dateHeure(qr.expireLe)}</p>
      </div>
      <div className="mt-5 flex flex-wrap justify-center gap-2 print:hidden">
        <button className="ob-btn" onClick={() => window.print()}>Imprimer</button>
        <button
          className="ob-btn"
          onClick={async () => {
            await navigator.clipboard.writeText(qr.lien);
            setCopie(true);
          }}
        >
          {copie ? 'Lien copié ✓' : 'Copier le lien'}
        </button>
        <a className="ob-btn" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(message)}`}>WhatsApp</a>
        <a className="ob-btn" target="_blank" rel="noreferrer" href={lienGuide(langue)}>Guide ({LANGUES[langue] ?? langue})</a>
        <a className="ob-btn" href={`mailto:?subject=${encodeURIComponent('Activation Pointage chantier')}&body=${encodeURIComponent(message)}`}>Email</a>
      </div>
    </Modale>
  );
}
