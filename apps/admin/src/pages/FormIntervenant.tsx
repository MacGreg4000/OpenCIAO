import { useState, type FormEvent } from 'react';
import { Champ, Erreur, messageErreur } from '../components/ui';
import { api, type Employeur, type Intervenant } from '../lib/api';
import { depuisInputDate, versInputDate } from '../lib/format';
import { LANGUES, QUALITES } from '../lib/libelles';

/** Create (no `intervenant`) or edit a worker. Fields owned by OpenBTP are read-only. */
export function FormIntervenant({ employeurs, intervenant, onEnregistre }: { employeurs: Employeur[]; intervenant?: Intervenant; onEnregistre: (i: Intervenant) => void }) {
  const [v, setV] = useState({
    employeurId: intervenant?.employeur.id ?? employeurs.find((e) => e.actif)?.id ?? '',
    nom: intervenant?.nom ?? '',
    prenom: intervenant?.prenom ?? '',
    niss: '',
    qualite: intervenant?.qualite ?? 'SALARIE',
    langue: intervenant?.langue ?? 'fr',
    telephone: intervenant?.telephone ?? '',
    email: intervenant?.email ?? '',
    limosaReference: intervenant?.limosaReference ?? '',
    limosaDebut: versInputDate(intervenant?.limosaDebut ?? null),
    limosaFin: versInputDate(intervenant?.limosaFin ?? null),
    actif: intervenant?.actif ?? true,
  });
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const verrou = (k: string) => intervenant?.champsVerrouilles.includes(k) ?? false;
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    setEnvoi(true);
    setErreur(null);
    const corps: Record<string, unknown> = {
      employeurId: v.employeurId,
      nom: v.nom,
      prenom: v.prenom,
      qualite: v.qualite,
      langue: v.langue,
      telephone: v.telephone,
      email: v.email,
      limosaReference: v.limosaReference,
      limosaDebut: depuisInputDate(v.limosaDebut),
      limosaFin: depuisInputDate(v.limosaFin),
      ...(intervenant ? { actif: v.actif } : {}),
      ...(v.niss || !intervenant ? { niss: v.niss } : {}),
    };
    for (const k of intervenant?.champsVerrouilles ?? []) delete corps[k];
    try {
      const r = intervenant
        ? await api<Intervenant>(`/intervenants/${intervenant.id}`, { method: 'PATCH', body: corps })
        : await api<Intervenant>('/intervenants', { body: corps });
      onEnregistre(r);
    } catch (err) {
      setErreur(messageErreur(err));
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <form onSubmit={enregistrer} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ label="Nom" verrou={verrou('nom')}>
          <input className="ob-input" required disabled={verrou('nom')} value={v.nom} onChange={set('nom')} />
        </Champ>
        <Champ label="Prénom" verrou={verrou('prenom')}>
          <input className="ob-input" required disabled={verrou('prenom')} value={v.prenom} onChange={set('prenom')} />
        </Champ>
        <Champ label="Employeur" verrou={verrou('employeurId')}>
          <select className="ob-input" required disabled={verrou('employeurId')} value={v.employeurId} onChange={set('employeurId')}>
            {employeurs.map((e) => (
              <option key={e.id} value={e.id} disabled={!e.actif}>{e.raisonSociale}</option>
            ))}
          </select>
        </Champ>
        <Champ
          label="NISS ou numéro BIS"
          aide={intervenant ? (intervenant.nissMasque ? `Actuel : ${intervenant.nissMasque}. Laisser vide pour ne pas changer.` : 'Manquant : nécessaire pour l’envoi à l’ONSS.') : '11 chiffres, contrôlés.'}
        >
          <input className="ob-input font-mono" inputMode="numeric" autoComplete="off" required={!intervenant} value={v.niss} onChange={set('niss')} placeholder="85.07.30-123.45" />
        </Champ>
        <Champ label="Qualité">
          <select className="ob-input" value={v.qualite} onChange={set('qualite')}>
            {Object.entries(QUALITES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Champ>
        <Champ label="Langue de l’app">
          <select className="ob-input" value={v.langue} onChange={set('langue')}>
            {Object.entries(LANGUES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Champ>
        <Champ label="Téléphone" verrou={verrou('telephone')}>
          <input className="ob-input" type="tel" disabled={verrou('telephone')} value={v.telephone} onChange={set('telephone')} />
        </Champ>
        <Champ label="Email" verrou={verrou('email')}>
          <input className="ob-input" type="email" disabled={verrou('email')} value={v.email} onChange={set('email')} />
        </Champ>
      </div>
      <fieldset className="grid gap-4 rounded-row border border-gray-200 p-4 dark:border-gray-700 sm:grid-cols-3">
        <legend className="px-1 text-[12px] font-semibold uppercase tracking-wide text-gray-500">Limosa (travailleur détaché)</legend>
        <Champ label="Référence">
          <input className="ob-input" value={v.limosaReference} onChange={set('limosaReference')} />
        </Champ>
        <Champ label="Début">
          <input className="ob-input" type="date" value={v.limosaDebut} onChange={set('limosaDebut')} />
        </Champ>
        <Champ label="Fin">
          <input className="ob-input" type="date" value={v.limosaFin} onChange={set('limosaFin')} />
        </Champ>
      </fieldset>
      {intervenant && !verrou('actif') && (
        <label className="flex items-center gap-2 text-[13px] font-semibold">
          <input type="checkbox" checked={v.actif} onChange={(e) => setV({ ...v, actif: e.target.checked })} /> Actif (un intervenant inactif ne peut plus pointer)
        </label>
      )}
      <Erreur>{erreur}</Erreur>
      <div className="flex justify-end">
        <button className="ob-btn-primary" disabled={envoi}>{intervenant ? 'Enregistrer' : 'Créer et générer le QR'}</button>
      </div>
    </form>
  );
}
