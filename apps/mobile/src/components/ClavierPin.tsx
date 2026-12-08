import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { alpha, useTheme } from '../lib/theme';
import { Icone, Verre } from './ui';

const TOUCHE = 80;

/** Lock-screen style 4-digit keypad (big round glass keys for gloves). Calls onComplet once 4 digits are typed. */
export function ClavierPin({ valeur, onChange, onComplet, desactive }: { valeur: string; onChange: (v: string) => void; onComplet: (v: string) => void; desactive?: boolean }) {
  const t = useTheme();
  const { t: tr } = useTranslation();
  const vibrer = () => Platform.OS !== 'web' && void Haptics.selectionAsync();
  const taper = (c: string) => {
    if (desactive || valeur.length >= 4) return;
    vibrer();
    const v = valeur + c;
    onChange(v);
    if (v.length === 4) onComplet(v);
  };
  const touches = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'effacer'];
  return (
    <View style={{ gap: 32, alignItems: 'center' }}>
      <View style={styles.points}>
        {[0, 1, 2, 3].map((i) => (
          <View
            key={i}
            style={[styles.point, i < valeur.length ? { backgroundColor: t.accent, borderColor: t.accent } : { borderColor: alpha(t.texteDoux, 0.6) }]}
          />
        ))}
      </View>
      <View style={styles.grille}>
        {touches.map((c, i) =>
          c === '' ? (
            <View key={i} style={styles.case} />
          ) : c === 'effacer' ? (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityLabel={tr('pin.effacer')}
              disabled={desactive || valeur.length === 0}
              onPress={() => {
                vibrer();
                onChange(valeur.slice(0, -1));
              }}
              style={({ pressed }) => [styles.case, { opacity: valeur.length === 0 ? 0.3 : pressed ? 0.5 : 1 }]}
            >
              <Icone nom="backspace-outline" taille={30} couleur={t.texte} />
            </Pressable>
          ) : (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityLabel={c}
              disabled={desactive}
              onPress={() => taper(c)}
              style={({ pressed }) => [styles.case, { opacity: desactive ? 0.35 : 1, transform: [{ scale: pressed ? 0.92 : 1 }] }]}
            >
              {({ pressed }) => (
                <Verre liquide rayon={TOUCHE / 2} ombre={false} teinte={pressed ? alpha(t.accent, 0.22) : undefined} style={styles.touche}>
                  <Text style={[styles.chiffre, { color: t.texte }]}>{c}</Text>
                </Verre>
              )}
            </Pressable>
          ),
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  points: { flexDirection: 'row', gap: 22 },
  point: { width: 16, height: 16, borderRadius: 8, borderWidth: 2 },
  grille: { flexDirection: 'row', flexWrap: 'wrap', width: TOUCHE * 3 + 28 * 2, columnGap: 28, rowGap: 16 },
  case: { width: TOUCHE, height: TOUCHE, alignItems: 'center', justifyContent: 'center' },
  touche: { width: TOUCHE, height: TOUCHE, alignItems: 'center', justifyContent: 'center' },
  chiffre: { fontSize: 34, fontWeight: '400' },
});
