import * as Haptics from 'expo-haptics';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Animated, Easing, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useIdentification } from '../../components/Identification';
import { Avatar, Bandeau, Bouton, Carte, Ecran, Groupe, Icone, Ligne, Pastille, Puce, Surtitre, Texte, Titre, Verre } from '../../components/ui';
import { evenementLocal, evenementServeur, pointer } from '../../lib/pointer';
import { PositionIndisponible, positionActuelle } from '../../lib/position';
import { apresPointageRappels } from '../../lib/rappels';
import { useSession } from '../../lib/session';
import { alpha, useTheme } from '../../lib/theme';
import { attenteTropLongue } from '../../logic/envoi';
import { etatCourant, formatDistance, verdictPointage, type EvenementConnu } from '../../logic/etat';

type Choix = { id: string; nom: string };
const heure = (iso: string) => new Date(iso).toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' });

/** Main screen (SPEC §8.2): status, one giant IN/OUT button. */
export default function Pointer() {
  const { t, i18n } = useTranslation();
  const th = useTheme();
  const s = useSession();
  const { identifier, fenetre } = useIdentification(s.parametres);
  const [local, setLocal] = useState<EvenementConnu | null>(null);
  const [etape, setEtape] = useState<'repos' | 'position' | 'envoi'>('repos');
  const [message, setMessage] = useState<{ texte: string; detail?: string } | null>(null);
  const [choix, setChoix] = useState<{ liste: Choix[]; resoudre: (c: Choix | null) => void } | null>(null);
  const [maintenant, setMaintenant] = useState(Date.now());

  useEffect(() => {
    void evenementLocal().then(setLocal);
  }, [s.file]);
  useFocusEffect(
    useCallback(() => {
      void s.rafraichir();
      setMaintenant(Date.now());
    }, [s.rafraichir]),
  );
  useEffect(() => {
    const id = setInterval(() => setMaintenant(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);

  const etat = useMemo(() => etatCourant([evenementServeur(s.etatServeur), local], maintenant), [s.etatServeur, local, maintenant]);
  const type = etat.pointeIn ? 'OUT' : 'IN';

  // A reminder was tapped: open the confirmation right away (it never clocks on its own).
  const { rappel, n } = useLocalSearchParams<{ rappel?: string; n?: string }>();
  const rappelTraite = useRef<string | null>(null);
  useEffect(() => {
    const cle = `${rappel}:${n}`;
    if (!rappel || rappelTraite.current === cle || etape !== 'repos') return;
    rappelTraite.current = cle;
    router.setParams({ rappel: undefined });
    // Already done meanwhile (e.g. clocked from the app): nothing to confirm.
    if (rappel === type) void lancer('NOTIFICATION');
  }, [rappel, n]); // eslint-disable-line react-hooks/exhaustive-deps

  const lancer = async (source: 'MANUEL' | 'NOTIFICATION' = 'MANUEL') => {
    setMessage(null);
    if (!(await identifier())) return;
    setEtape('position');
    try {
      let position;
      try {
        position = await positionActuelle();
      } catch (e) {
        return setMessage({ texte: t(e instanceof PositionIndisponible && e.message === 'DELAI' ? 'accueil.positionImprecise' : 'accueil.positionIndisponible') });
      }
      const horodatage = new Date();
      const v = verdictPointage(etat, s.chantiers, position);
      if (!v.ok) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        if (v.raison === 'HORS_ZONE')
          return setMessage({ texte: t('accueil.doitEtreSurChantier'), detail: t('accueil.distance', { chantier: v.plusProche.nom, distance: formatDistance(v.distance) }) });
        return setMessage({
          texte: t({ POSITION_SIMULEE: 'accueil.positionSimulee', PRECISION_INSUFFISANTE: 'accueil.positionImprecise', AUCUN_CHANTIER: 'accueil.aucunChantier' }[v.raison]),
        });
      }
      const chantier = v.candidats.length === 1 ? v.candidats[0]! : await new Promise<Choix | null>((r) => setChoix({ liste: v.candidats, resoudre: r }));
      setChoix(null);
      if (!chantier) return;
      setEtape('envoi');
      const { issue } = await pointer(type, chantier, position, horodatage, source);
      if (issue.etat !== 'REFUSE') void apresPointageRappels(s.parametres?.heureRappelOut).catch(() => undefined);
      if (issue.etat === 'REFUSE') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        const cle = `pointage.erreurs.${issue.code}`;
        return setMessage({ texte: t(cle, { defaultValue: t('pointage.erreurs.INCONNUE') }) });
      }
      router.push({
        pathname: '/succes',
        params: {
          type,
          chantier: chantier.nom,
          heure: heure(horodatage.toISOString()),
          issue: issue.etat === 'EN_ATTENTE' ? 'horsLigne' : issue.statut === 'NON_TRANSMIS' ? 'nonTransmis' : 'envoye',
        },
      });
      void s.rafraichir();
    } finally {
      setEtape('repos');
    }
  };

  const nom = s.profil ? `${s.profil.prenom} ${s.profil.nom}`.trim() : '';
  const occupe = etape !== 'repos';
  const couleur = type === 'IN' ? th.ok : th.accent;
  const aujourdhui = new Date(maintenant).toLocaleDateString(i18n.language === 'fr' || i18n.language === 'nl' ? `${i18n.language}-BE` : i18n.language, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Europe/Brussels',
  });

  return (
    <Ecran defiler onglet>
      <View style={styles.entete}>
        <View style={{ flex: 1, gap: 2 }}>
          <Surtitre>{aujourdhui}</Surtitre>
          <Titre taille={28}>{nom}</Titre>
          {s.profil?.employeur ? <Texte doux>{s.profil.employeur}</Texte> : null}
        </View>
        {nom ? <Avatar nom={nom} taille={52} /> : null}
      </View>

      <Carte teinte={etat.pointeIn ? alpha(th.ok, th.sombre ? 0.16 : 0.1) : undefined}>
        <Puce ton={etat.pointeIn ? 'ok' : 'neutre'} texte={etat.pointeIn ? t('accueil.pointeDepuis', { heure: heure(etat.depuis) }) : t('accueil.horsChantier')} />
        {etat.pointeIn ? (
          <>
            <Titre taille={24}>{etat.chantierNom ?? ''}</Titre>
            <View style={styles.duree}>
              <Icone nom="timer-outline" taille={30} couleur={th.ok} />
              <Text style={[styles.dureeTexte, { color: th.texte }]}>{duree(etat.depuis, maintenant)}</Text>
            </View>
          </>
        ) : (
          <Text style={[styles.dureeTexte, { color: th.texte }]}>{heure(new Date(maintenant).toISOString())}</Text>
        )}
      </Carte>

      {attenteTropLongue(s.file.plusAncien, maintenant) ? (
        <Bandeau texte={t('statut.attenteLongue')} ton="probleme" icone="cloud-offline" />
      ) : (
        (s.file.nombre > 0 || !s.enLigne) && <Bandeau texte={t('statut.horsLigne')} ton="attente" />
      )}
      {s.chantiers.length === 0 && <Bandeau texte={t('accueil.aucunChantier')} ton="neutre" icone="business-outline" />}

      <View style={styles.zoneBouton}>
        <Halo couleur={couleur} actif={!occupe} />
        <Verre liquide rayon={150} style={styles.anneau}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(type === 'IN' ? 'accueil.pointerIn' : 'accueil.pointerOut')}
            disabled={occupe}
            onPress={() => void lancer()}
            style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.95 : 1 }], opacity: occupe ? 0.85 : 1 })}
          >
            <LinearGradient
              colors={type === 'IN' ? th.degradeOk : th.degradeAccent}
              start={{ x: 0.18, y: 0.12 }}
              end={{ x: 0.82, y: 0.88 }}
              style={[styles.gros, { boxShadow: `0 18px 44px ${alpha(couleur, 0.45)}` }]}
            >
              {occupe ? (
                <>
                  <ActivityIndicator color="#fff" size="large" />
                  <Text style={styles.grosAide}>{etape === 'position' ? t('accueil.recherchePosition') : t('statut.enAttente')}</Text>
                </>
              ) : (
                <>
                  <Icone nom={type === 'IN' ? 'log-in-outline' : 'log-out-outline'} taille={52} couleur="#fff" />
                  <Text style={styles.grosTexte}>{t(type === 'IN' ? 'accueil.pointerIn' : 'accueil.pointerOut')}</Text>
                </>
              )}
            </LinearGradient>
          </Pressable>
        </Verre>
      </View>

      {message && <Bandeau ton="probleme" icone={message.detail ? 'location' : 'alert-circle'} texte={message.texte} detail={message.detail} />}

      <Modal visible={!!choix} transparent animationType="fade" onRequestClose={() => choix?.resoudre(null)}>
        <BlurView intensity={30} tint={th.sombre ? 'dark' : 'light'} style={styles.voile}>
          <View style={{ gap: 12 }}>
            <Titre taille={24}>{t('accueil.choisirChantier')}</Titre>
            <Groupe>
              {choix?.liste.map((c) => (
                <Ligne key={c.id} titre={c.nom} gauche={<Pastille nom="business" />} chevron onPress={() => choix.resoudre(c)} />
              ))}
            </Groupe>
            <Bouton variante="secondaire" titre={t('commun.annuler')} onPress={() => choix?.resoudre(null)} />
          </View>
        </BlurView>
      </Modal>
      {fenetre}
    </Ecran>
  );
}

/** Elapsed time since an ISO date, "2 h 05". */
function duree(depuis: string, maintenant: number) {
  const min = Math.max(0, Math.floor((maintenant - new Date(depuis).getTime()) / 60_000));
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
}

/** Slow pulse behind the main button: it is the one thing to press. */
function Halo({ couleur, actif }: { couleur: string; actif: boolean }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!actif) return;
    const boucle = Animated.loop(Animated.timing(v, { toValue: 1, duration: 2400, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }));
    boucle.start();
    return () => {
      boucle.stop();
      v.setValue(0);
    };
  }, [actif, v]);
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.halo,
        {
          backgroundColor: alpha(couleur, 0.28),
          opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0] }),
          transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.22] }) }],
        },
      ]}
    />
  );
}

const GROS = 244;
const styles = StyleSheet.create({
  entete: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 4 },
  duree: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dureeTexte: { fontSize: 46, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  zoneBouton: { alignItems: 'center', justifyContent: 'center', paddingVertical: 28 },
  halo: { position: 'absolute', width: GROS + 36, height: GROS + 36, borderRadius: (GROS + 36) / 2 },
  anneau: { padding: 18, borderRadius: (GROS + 36) / 2 },
  gros: { width: GROS, height: GROS, borderRadius: GROS / 2, alignItems: 'center', justifyContent: 'center', gap: 8 },
  grosTexte: { color: '#fff', fontSize: 27, fontWeight: '800', letterSpacing: 0.6, textAlign: 'center' },
  grosAide: { color: '#fff', fontSize: 16, fontWeight: '600', textAlign: 'center', paddingHorizontal: 24 },
  voile: { flex: 1, justifyContent: 'center', padding: 20 },
});
