import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TAILLE_TACTILE, useTheme } from '../lib/theme';

/** Shared building blocks: big targets, high contrast, short texts (SPEC §13). */
export function Ecran({ children, defiler, style }: { children: ReactNode; defiler?: boolean; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  const contenu = defiler ? (
    <ScrollView contentContainerStyle={[styles.contenu, style]} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.contenu, { flex: 1 }, style]}>{children}</View>
  );
  return <SafeAreaView style={{ flex: 1, backgroundColor: t.fond }}>{contenu}</SafeAreaView>;
}

export function Titre({ children, centre }: { children: ReactNode; centre?: boolean }) {
  const t = useTheme();
  return <Text style={[styles.titre, { color: t.texte }, centre && { textAlign: 'center' }]}>{children}</Text>;
}

export function Texte({ children, doux, centre, couleur, gras }: { children: ReactNode; doux?: boolean; centre?: boolean; couleur?: string; gras?: boolean }) {
  const t = useTheme();
  return (
    <Text style={[styles.texte, { color: couleur ?? (doux ? t.texteDoux : t.texte) }, centre && { textAlign: 'center' }, gras && { fontWeight: '700' }]}>
      {children}
    </Text>
  );
}

type Variante = 'principal' | 'secondaire' | 'danger' | 'discret';

export function Bouton({
  titre,
  onPress,
  variante = 'principal',
  chargement,
  desactive,
}: {
  titre: string;
  onPress: () => void;
  variante?: Variante;
  chargement?: boolean;
  desactive?: boolean;
}) {
  const t = useTheme();
  const fond = { principal: t.accent, secondaire: t.panneau, danger: t.probleme, discret: 'transparent' }[variante];
  const texte = variante === 'principal' || variante === 'danger' ? '#fff' : variante === 'discret' ? t.accent : t.texte;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={desactive || chargement}
      onPress={onPress}
      style={({ pressed }) => [
        styles.bouton,
        { backgroundColor: fond, opacity: desactive ? 0.4 : pressed ? 0.8 : 1 },
        variante === 'secondaire' && { borderWidth: 1, borderColor: t.bordure },
      ]}
    >
      {chargement ? <ActivityIndicator color={texte} /> : <Text style={[styles.boutonTexte, { color: texte }]}>{titre}</Text>}
    </Pressable>
  );
}

export function Carte({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return <View style={[styles.carte, { backgroundColor: t.panneau, borderColor: t.bordure }, style]}>{children}</View>;
}

export function Bandeau({ texte, couleur }: { texte: string; couleur: string }) {
  return (
    <View style={[styles.bandeau, { backgroundColor: couleur }]}>
      <Text style={styles.bandeauTexte}>{texte}</Text>
    </View>
  );
}

export const Espace = ({ h = 16 }: { h?: number }) => <View style={{ height: h }} />;

export const styles = StyleSheet.create({
  contenu: { padding: 20, gap: 12 },
  titre: { fontSize: 26, fontWeight: '800' },
  texte: { fontSize: 17, lineHeight: 24 },
  bouton: { minHeight: TAILLE_TACTILE, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  boutonTexte: { fontSize: 18, fontWeight: '700' },
  carte: { borderRadius: 22, borderWidth: 1, padding: 16, gap: 6 },
  bandeau: { borderRadius: 14, padding: 12 },
  bandeauTexte: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
