import { gradientOk, gradientPrincipal, palette, themes, verre } from '@pointage/shared/design';
import { useColorScheme } from 'react-native';

/** SPEC §13: state colours are constant; high contrast for sunlight. Glass look from OpenBTP. */
export function useTheme() {
  const sombre = useColorScheme() === 'dark';
  const t = sombre ? themes.dark : themes.light;
  const v = sombre ? verre.dark : verre.light;
  return {
    sombre,
    fond: t.background,
    texte: t.foreground,
    texteDoux: t.textMuted,
    panneau: t.panel,
    bordure: t.border,
    accent: sombre ? palette.accentDoux : palette.accent,
    accent2: palette.accent2,
    marine: palette.marine,
    ok: sombre ? palette.ok : palette.okFort,
    attente: sombre ? palette.attente : palette.attenteFort,
    probleme: sombre ? palette.probleme : palette.problemeFort,
    neutre: sombre ? palette.gray[400] : palette.gray[600],
    verre: v,
    degradeAccent: gradientPrincipal.colors,
    degradeOk: gradientOk.colors,
  };
}
export type Theme = ReturnType<typeof useTheme>;
export type Ton = 'ok' | 'attente' | 'probleme' | 'accent' | 'neutre';

export const TAILLE_TACTILE = 56;
/** Room left under tab screens for the floating tab bar. */
export const MARGE_ONGLETS = 112;

/** `#rrggbb` + alpha → rgba() string. */
export function alpha(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
