import * as Haptics from 'expo-haptics';
import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { alpha, useTheme } from '../lib/theme';
import { Icone, Verre, type NomIcone } from './ui';

const ICONES: Record<string, NomIcone> = { index: 'finger-print', historique: 'time', chantiers: 'business', reglages: 'settings' };

/** Floating glass tab bar (iOS 26+ style), the active tab in an accent capsule. */
export function BarreOnglets({ state, descriptors, navigateToTab }: BottomTabBarProps) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.position, { bottom: Math.max(insets.bottom, 12) }]} pointerEvents="box-none">
      <Verre liquide rayon={36} style={styles.barre}>
        {state.routes.map((route, i) => {
          const actif = state.index === i;
          const options = descriptors[route.key]!.options;
          const titre = typeof options.title === 'string' ? options.title : route.name;
          const icone = ICONES[route.name] ?? 'ellipse';
          const couleur = actif ? t.accent : t.texteDoux;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: actif }}
              accessibilityLabel={titre}
              onPress={() => {
                if (actif) return;
                if (Platform.OS !== 'web') void Haptics.selectionAsync();
                navigateToTab(route.key);
              }}
              style={[styles.onglet, actif && { backgroundColor: alpha(t.accent, t.sombre ? 0.24 : 0.13) }]}
            >
              <Icone nom={(actif ? icone : `${icone}-outline`) as NomIcone} taille={25} couleur={couleur} />
              <Text style={[styles.libelle, { color: couleur }]} numberOfLines={1}>
                {titre}
              </Text>
            </Pressable>
          );
        })}
      </Verre>
    </View>
  );
}

const styles = StyleSheet.create({
  position: { position: 'absolute', left: 16, right: 16 },
  barre: { flexDirection: 'row', padding: 6, gap: 4 },
  onglet: { flex: 1, minHeight: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', gap: 2 },
  libelle: { fontSize: 11.5, fontWeight: '700' },
});
