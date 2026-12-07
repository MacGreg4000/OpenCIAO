import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../lib/theme';

/** Full-screen confirmation with vibration (SPEC §8.3). Closes itself after 5 s. */
export default function Succes() {
  const { t } = useTranslation();
  const th = useTheme();
  const p = useLocalSearchParams<{ type: 'IN' | 'OUT'; chantier: string; heure: string; issue: 'envoye' | 'nonTransmis' | 'horsLigne' }>();
  const fermer = () => (router.canGoBack() ? router.back() : router.replace('/'));
  useEffect(() => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const id = setTimeout(fermer, 5_000);
    return () => clearTimeout(id);
  }, []);
  const fond = p.type === 'IN' ? th.ok : th.accent;
  const statut = p.issue === 'horsLigne' ? t('pointage.succesHorsLigne') : p.issue === 'nonTransmis' ? t('statut.nonTransmis') : t('statut.envoye');
  return (
    <Pressable style={{ flex: 1 }} onPress={fermer} accessibilityRole="button">
      <SafeAreaView style={[styles.fond, { backgroundColor: fond }]}>
        <Text style={styles.coche}>✓</Text>
        <Text style={styles.titre}>{t(p.type === 'IN' ? 'pointage.succesIn' : 'pointage.succesOut')}</Text>
        <Text style={styles.heure}>{p.heure}</Text>
        <Text style={styles.texte}>{t('pointage.succesSurChantier', { chantier: p.chantier })}</Text>
        <Text style={[styles.statut, p.issue === 'horsLigne' && { backgroundColor: 'rgba(0,0,0,0.25)' }]}>{statut}</Text>
      </SafeAreaView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fond: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  coche: { color: '#fff', fontSize: 140, fontWeight: '900', lineHeight: 150 },
  titre: { color: '#fff', fontSize: 40, fontWeight: '900' },
  heure: { color: '#fff', fontSize: 64, fontWeight: '800' },
  texte: { color: '#fff', fontSize: 22, fontWeight: '600', textAlign: 'center' },
  statut: { color: '#fff', fontSize: 18, fontWeight: '700', textAlign: 'center', padding: 12, borderRadius: 14, overflow: 'hidden', marginTop: 12 },
});
