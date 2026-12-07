import { palette, themes } from '@pointage/shared/design';
import { useColorScheme } from 'react-native';

/** SPEC §13: state colours are constant; high contrast for sunlight. */
export function useTheme() {
  const sombre = useColorScheme() === 'dark';
  const t = sombre ? themes.dark : themes.light;
  return {
    sombre,
    fond: t.background,
    texte: t.foreground,
    texteDoux: t.textMuted,
    panneau: t.panel,
    bordure: t.border,
    accent: palette.accent,
    accent2: palette.accent2,
    marine: palette.marine,
    ok: sombre ? palette.ok : palette.okFort,
    attente: sombre ? palette.attente : palette.attenteFort,
    probleme: sombre ? palette.probleme : palette.problemeFort,
    neutre: sombre ? palette.gray[400] : palette.gray[600],
  };
}
export type Theme = ReturnType<typeof useTheme>;

export const TAILLE_TACTILE = 56;
