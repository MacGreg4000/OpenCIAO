import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../lib/theme';

/** Big 4-digit keypad (gloves, sunlight). Calls onComplet once 4 digits are typed. */
export function ClavierPin({ valeur, onChange, onComplet, desactive }: { valeur: string; onChange: (v: string) => void; onComplet: (v: string) => void; desactive?: boolean }) {
  const t = useTheme();
  const { t: tr } = useTranslation();
  const taper = (c: string) => {
    if (desactive || valeur.length >= 4) return;
    const v = valeur + c;
    onChange(v);
    if (v.length === 4) onComplet(v);
  };
  const touches = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'];
  return (
    <View style={{ gap: 24, alignItems: 'center' }}>
      <View style={styles.points}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.point, { borderColor: t.texte, backgroundColor: i < valeur.length ? t.texte : 'transparent' }]} />
        ))}
      </View>
      <View style={styles.grille}>
        {touches.map((c, i) =>
          c === '' ? (
            <View key={i} style={styles.touche} />
          ) : (
            <Pressable
              key={i}
              accessibilityLabel={c === '⌫' ? tr('pin.effacer') : c}
              onPress={() => (c === '⌫' ? onChange(valeur.slice(0, -1)) : taper(c))}
              style={({ pressed }) => [styles.touche, { backgroundColor: pressed ? t.bordure : t.panneau, opacity: desactive ? 0.4 : 1 }]}
            >
              <Text style={[styles.chiffre, { color: t.texte }]}>{c}</Text>
            </Pressable>
          ),
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  points: { flexDirection: 'row', gap: 20 },
  point: { width: 20, height: 20, borderRadius: 10, borderWidth: 2 },
  grille: { flexDirection: 'row', flexWrap: 'wrap', width: 300, gap: 12, justifyContent: 'center' },
  touche: { width: 88, height: 72, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  chiffre: { fontSize: 30, fontWeight: '700' },
});
