import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { Bandeau, Ecran, Groupe, Ligne, Pastille, Puce, Titre, type NomIcone } from '../../components/ui';
import { appel, type PointageServeur } from '../../lib/api';
import { ecrireCache, lireCache } from '../../lib/db';
import { lignes } from '../../lib/file';
import { useTheme, type Ton } from '../../lib/theme';

interface Entree {
  id: string;
  type: 'IN' | 'OUT';
  horodatage: string;
  chantier: string;
  statut: { texte: string; ton: Ton; icone: NomIcone };
}

const JOURS = 30;

function statutServeur(p: PointageServeur, t: (k: string) => string): Entree['statut'] {
  if (p.onssValidite === 'VALIDATED') return { texte: t('historique.onssValide'), ton: 'ok', icone: 'shield-checkmark' };
  if (p.onssValidite === 'FAILED' || p.statut === 'ERREUR_DEFINITIVE') return { texte: t('historique.onssRefuse'), ton: 'probleme', icone: 'alert-circle' };
  if (p.statut === 'NON_TRANSMIS') return { texte: t('statut.nonTransmis'), ton: 'ok', icone: 'checkmark' };
  if (p.statut === 'ENVOYE') return { texte: t('historique.onssEnCours'), ton: 'attente', icone: 'hourglass' };
  return { texte: t('statut.envoye'), ton: 'ok', icone: 'checkmark' };
}

/** Last 30 days (SPEC §8.4): server history + events still waiting on the phone. */
export default function Historique() {
  const { t } = useTranslation();
  const th = useTheme();
  const [liste, setListe] = useState<Entree[] | null>(null);
  const [charge, setCharge] = useState(false);

  const charger = useCallback(async () => {
    setCharge(true);
    let serveur = (await lireCache<PointageServeur[]>('historique')) ?? [];
    try {
      const depuis = new Date(Date.now() - JOURS * 86_400_000).toISOString();
      serveur = (await appel<{ pointages: PointageServeur[] }>(`/pointages?depuis=${encodeURIComponent(depuis)}`)).pointages;
      await ecrireCache('historique', serveur);
    } catch {
      // offline: cached history
    }
    const connus = new Set(serveur.map((p) => p.idLocal));
    const locaux: Entree[] = (await lignes(100))
      .filter((l) => l.etat !== 'ENVOYE' && !connus.has(l.id_local))
      .map((l) => ({
        id: l.id_local,
        type: l.type,
        horodatage: l.horodatage,
        chantier: l.chantier_nom,
        statut:
          l.etat === 'REFUSE'
            ? { texte: `${t('statut.probleme')} ${t(`pointage.erreurs.${l.erreur}`, { defaultValue: '' })}`.trim(), ton: 'probleme', icone: 'alert-circle' }
            : { texte: t('statut.enAttente'), ton: 'attente', icone: 'cloud-upload' },
      }));
    const distants: Entree[] = serveur.map((p) => ({
      id: p.id,
      type: p.type,
      horodatage: p.horodatage,
      chantier: p.chantierNom ?? '',
      statut: statutServeur(p, t),
    }));
    setListe([...locaux, ...distants].sort((a, b) => b.horodatage.localeCompare(a.horodatage)));
    setCharge(false);
  }, [t]);

  useFocusEffect(
    useCallback(() => {
      void charger();
    }, [charger]),
  );

  const jour = (iso: string) => new Date(iso).toLocaleDateString('fr-BE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Brussels' });
  const heure = (iso: string) => new Date(iso).toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' });

  // One group per day, most recent first.
  const jours: { jour: string; lignes: Entree[] }[] = [];
  for (const l of liste ?? []) {
    const j = jour(l.horodatage);
    if (jours.at(-1)?.jour === j) jours.at(-1)!.lignes.push(l);
    else jours.push({ jour: j, lignes: [l] });
  }

  return (
    <Ecran defiler onglet rafraichir={{ actif: charge, lancer: () => void charger() }}>
      <Titre>{t('historique.titre')}</Titre>
      {liste?.length === 0 && <Bandeau texte={t('historique.vide')} ton="neutre" icone="time-outline" />}
      {jours.map((j) => (
        <Groupe key={j.jour} titre={j.jour}>
          {j.lignes.map((l) => (
            <Ligne
              key={l.id}
              titre={l.chantier}
              sousTitre={null}
              gauche={
                <View style={{ alignItems: 'center', gap: 4, width: 44 }}>
                  <Pastille nom={l.type === 'IN' ? 'log-in-outline' : 'log-out-outline'} ton={l.type === 'IN' ? 'ok' : 'accent'} />
                  <Text style={{ fontSize: 12, fontWeight: '800', color: l.type === 'IN' ? th.ok : th.accent }}>{l.type}</Text>
                </View>
              }
              droite={
                <View style={{ alignItems: 'flex-end', gap: 6, maxWidth: '44%' }}>
                  <Text style={{ fontSize: 22, fontWeight: '700', color: th.texte, fontVariant: ['tabular-nums'] }}>{heure(l.horodatage)}</Text>
                  <Puce texte={l.statut.texte} ton={l.statut.ton} icone={l.statut.icone} />
                </View>
              }
            />
          ))}
        </Groupe>
      ))}
    </Ecran>
  );
}
