import * as Haptics from 'expo-haptics';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useIdentification } from '../../components/Identification';
import { Bandeau, Bouton, Carte, Ecran, Texte, Titre } from '../../components/ui';
import { evenementLocal, evenementServeur, pointer } from '../../lib/pointer';
import { PositionIndisponible, positionActuelle } from '../../lib/position';
import { useSession } from '../../lib/session';
import { useTheme } from '../../lib/theme';
import { attenteTropLongue } from '../../logic/envoi';
import { etatCourant, formatDistance, verdictPointage, type EvenementConnu } from '../../logic/etat';

type Choix = { id: string; nom: string };
const heure = (iso: string) => new Date(iso).toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' });

/** Main screen (SPEC §8.2): status, one giant IN/OUT button. */
export default function Pointer() {
  const { t } = useTranslation();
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
    const id = setInterval(() => setMaintenant(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const etat = useMemo(() => etatCourant([evenementServeur(s.etatServeur), local], maintenant), [s.etatServeur, local, maintenant]);
  const type = etat.pointeIn ? 'OUT' : 'IN';

  const lancer = async () => {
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
      const { issue } = await pointer(type, chantier, position, horodatage);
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

  return (
    <Ecran defiler>
      <Texte doux>{nom}</Texte>
      <Carte style={{ borderColor: etat.pointeIn ? th.ok : th.bordure, borderWidth: 2 }}>
        <Titre>{etat.pointeIn ? `🟢 ${etat.chantierNom ?? ''}` : `⚪ ${t('accueil.horsChantier')}`}</Titre>
        {etat.pointeIn && <Texte doux>{t('accueil.pointeDepuis', { heure: heure(etat.depuis) })}</Texte>}
      </Carte>

      {attenteTropLongue(s.file.plusAncien, maintenant) ? (
        <Bandeau texte={t('statut.attenteLongue')} couleur={th.probleme} />
      ) : (
        (s.file.nombre > 0 || !s.enLigne) && <Bandeau texte={t('statut.horsLigne')} couleur={th.attente} />
      )}
      {s.chantiers.length === 0 && <Texte doux>{t('accueil.aucunChantier')}</Texte>}

      <View style={styles.zoneBouton}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(type === 'IN' ? 'accueil.pointerIn' : 'accueil.pointerOut')}
          disabled={occupe}
          onPress={() => void lancer()}
          style={({ pressed }) => [styles.gros, { backgroundColor: couleur, transform: [{ scale: pressed ? 0.96 : 1 }], opacity: occupe ? 0.7 : 1 }]}
        >
          {occupe ? (
            <>
              <ActivityIndicator color="#fff" size="large" />
              <Text style={styles.grosAide}>{etape === 'position' ? t('accueil.recherchePosition') : t('statut.enAttente')}</Text>
            </>
          ) : (
            <Text style={styles.grosTexte}>{t(type === 'IN' ? 'accueil.pointerIn' : 'accueil.pointerOut')}</Text>
          )}
        </Pressable>
      </View>

      {message && (
        <Carte style={{ borderColor: th.probleme, borderWidth: 2 }}>
          <Texte gras couleur={th.probleme}>
            {message.texte}
          </Texte>
          {message.detail && <Texte>{message.detail}</Texte>}
        </Carte>
      )}

      <Modal visible={!!choix} transparent animationType="fade" onRequestClose={() => choix?.resoudre(null)}>
        <View style={styles.voile}>
          <Carte style={{ gap: 10 }}>
            <Titre>{t('accueil.choisirChantier')}</Titre>
            {choix?.liste.map((c) => <Bouton key={c.id} variante="secondaire" titre={c.nom} onPress={() => choix.resoudre(c)} />)}
            <Bouton variante="discret" titre={t('commun.annuler')} onPress={() => choix?.resoudre(null)} />
          </Carte>
        </View>
      </Modal>
      {fenetre}
    </Ecran>
  );
}

const styles = StyleSheet.create({
  zoneBouton: { alignItems: 'center', paddingVertical: 24 },
  gros: { width: 260, height: 260, borderRadius: 130, alignItems: 'center', justifyContent: 'center', gap: 12, elevation: 6, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
  grosTexte: { color: '#fff', fontSize: 34, fontWeight: '900', textAlign: 'center' },
  grosAide: { color: '#fff', fontSize: 16, fontWeight: '600', textAlign: 'center', paddingHorizontal: 20 },
  voile: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
});
