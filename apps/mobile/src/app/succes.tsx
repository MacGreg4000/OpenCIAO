import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icone, Verre } from '../components/ui';
import { useTheme } from '../lib/theme';

/** Full-screen confirmation with vibration (SPEC §8.3). Closes itself after 5 s. */
export default function Succes() {
  const { t } = useTranslation();
  const th = useTheme();
  const p = useLocalSearchParams<{ type: 'IN' | 'OUT'; chantier: string; heure: string; issue: 'envoye' | 'nonTransmis' | 'horsLigne' }>();
  const entree = useRef(new Animated.Value(0)).current;
  const fermer = () => (router.canGoBack() ? router.back() : router.replace('/'));
  useEffect(() => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    Animated.spring(entree, { toValue: 1, friction: 6, tension: 60, useNativeDriver: Platform.OS !== 'web' }).start();
    const id = setTimeout(fermer, 5_000);
    return () => clearTimeout(id);
  }, []);
  const horsLigne = p.issue === 'horsLigne';
  const statut = horsLigne ? t('pointage.succesHorsLigne') : p.issue === 'nonTransmis' ? t('statut.nonTransmis') : t('statut.envoye');
  return (
    <Pressable style={{ flex: 1 }} onPress={fermer} accessibilityRole="button">
      <LinearGradient colors={p.type === 'IN' ? th.degradeOk : th.degradeAccent} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={StyleSheet.absoluteFill} />
      {/* soft light halos, as on the other screens */}
      <View style={[styles.lueur, { top: -120, left: -100 }]} />
      <View style={[styles.lueur, { bottom: -160, right: -120 }]} />
      <SafeAreaView style={styles.fond}>
        <Animated.View style={{ transform: [{ scale: entree.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }], opacity: entree }}>
          <Verre liquide rayon={90} teinte="rgba(255,255,255,0.22)" ombre={false} style={styles.cercle}>
            <Icone nom="checkmark" taille={96} couleur="#fff" />
          </Verre>
        </Animated.View>
        <Text style={styles.titre}>{t(p.type === 'IN' ? 'pointage.succesIn' : 'pointage.succesOut')}</Text>
        <Text style={styles.heure}>{p.heure}</Text>
        <Text style={styles.texte}>{t('pointage.succesSurChantier', { chantier: p.chantier })}</Text>
        <Verre liquide rayon={999} ombre={false} teinte={horsLigne ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.2)'} style={styles.statut}>
          <Icone nom={horsLigne ? 'cloud-offline' : 'checkmark-done'} taille={22} couleur="#fff" />
          <Text style={styles.statutTexte}>{statut}</Text>
        </Verre>
      </SafeAreaView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fond: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  lueur: { position: 'absolute', width: 380, height: 380, borderRadius: 190, backgroundColor: 'rgba(255,255,255,0.14)' },
  cercle: { width: 180, height: 180, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  titre: { color: '#fff', fontSize: 34, fontWeight: '800', letterSpacing: -0.4 },
  heure: { color: '#fff', fontSize: 76, fontWeight: '700', letterSpacing: -2, fontVariant: ['tabular-nums'] },
  texte: { color: 'rgba(255,255,255,0.92)', fontSize: 21, fontWeight: '600', textAlign: 'center' },
  statut: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 18, marginTop: 18, maxWidth: '100%' },
  statutTexte: { color: '#fff', fontSize: 17, fontWeight: '700', textAlign: 'center', flexShrink: 1 },
});
