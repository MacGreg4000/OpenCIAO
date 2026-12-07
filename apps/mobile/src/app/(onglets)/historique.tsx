import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Carte, Texte, Titre } from '../../components/ui';
import { appel, type PointageServeur } from '../../lib/api';
import { ecrireCache, lireCache } from '../../lib/db';
import { lignes } from '../../lib/file';
import { useTheme, type Theme } from '../../lib/theme';

interface Ligne {
  id: string;
  type: 'IN' | 'OUT';
  horodatage: string;
  chantier: string;
  statut: { texte: string; couleur: string };
}

const JOURS = 30;

function statutServeur(p: PointageServeur, t: (k: string) => string, th: Theme) {
  if (p.onssValidite === 'VALIDATED') return { texte: t('historique.onssValide'), couleur: th.ok };
  if (p.onssValidite === 'FAILED' || p.statut === 'ERREUR_DEFINITIVE') return { texte: t('historique.onssRefuse'), couleur: th.probleme };
  if (p.statut === 'NON_TRANSMIS') return { texte: t('statut.nonTransmis'), couleur: th.ok };
  if (p.statut === 'ENVOYE') return { texte: t('historique.onssEnCours'), couleur: th.attente };
  return { texte: t('statut.envoye'), couleur: th.ok };
}

/** Last 30 days (SPEC §8.4): server history + events still waiting on the phone. */
export default function Historique() {
  const { t } = useTranslation();
  const th = useTheme();
  const [liste, setListe] = useState<Ligne[] | null>(null);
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
    const locaux: Ligne[] = (await lignes(100))
      .filter((l) => l.etat !== 'ENVOYE' && !connus.has(l.id_local))
      .map((l) => ({
        id: l.id_local,
        type: l.type,
        horodatage: l.horodatage,
        chantier: l.chantier_nom,
        statut:
          l.etat === 'REFUSE'
            ? { texte: `${t('statut.probleme')} ${t(`pointage.erreurs.${l.erreur}`, { defaultValue: '' })}`, couleur: th.probleme }
            : { texte: t('statut.enAttente'), couleur: th.attente },
      }));
    const distants: Ligne[] = serveur.map((p) => ({
      id: p.id,
      type: p.type,
      horodatage: p.horodatage,
      chantier: p.chantierNom ?? '',
      statut: statutServeur(p, t, th),
    }));
    setListe([...locaux, ...distants].sort((a, b) => b.horodatage.localeCompare(a.horodatage)));
    setCharge(false);
  }, [t, th]);

  useFocusEffect(
    useCallback(() => {
      void charger();
    }, [charger]),
  );

  const jour = (iso: string) => new Date(iso).toLocaleDateString('fr-BE', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'Europe/Brussels' });
  const heure = (iso: string) => new Date(iso).toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' });

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: th.fond }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 10 }} refreshControl={<RefreshControl refreshing={charge} onRefresh={() => void charger()} />}>
        <Titre>{t('historique.titre')}</Titre>
        {liste?.length === 0 && <Texte doux>{t('historique.vide')}</Texte>}
        {liste?.map((l) => (
          <Carte key={l.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View style={{ width: 56, height: 56, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: l.type === 'IN' ? th.ok : th.accent }}>
              <Texte gras couleur="#fff">
                {l.type}
              </Texte>
            </View>
            <View style={{ flex: 1 }}>
              <Texte gras>
                {heure(l.horodatage)} · {jour(l.horodatage)}
              </Texte>
              <Texte doux>{l.chantier}</Texte>
              <Texte couleur={l.statut.couleur}>{l.statut.texte}</Texte>
            </View>
          </Carte>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
