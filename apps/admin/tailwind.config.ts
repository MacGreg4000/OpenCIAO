import type { Config } from 'tailwindcss';
import { palette, radius, themes, typography } from '@pointage/shared/design';

// Colours, radii and font come from packages/shared/src/design/tokens.ts (OpenBTP new style).
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'media',
  theme: {
    extend: {
      colors: {
        gray: palette.gray,
        blue: palette.blue,
        cyan: palette.cyan,
        accent: { DEFAULT: palette.accent, doux: palette.accentDoux, 2: palette.accent2 },
        marine: palette.marine,
        ok: palette.ok,
        attente: palette.attente,
        probleme: palette.probleme,
        fond: { DEFAULT: themes.light.background, dark: themes.dark.background },
        panel: { DEFAULT: themes.light.panel, dark: themes.dark.panel },
        texte: { DEFAULT: themes.light.foreground, dark: themes.dark.foreground },
      },
      borderRadius: { card: `${radius.card}px`, row: `${radius.row}px`, input: `${radius.input}px` },
      fontFamily: { sans: [...typography.fontFamily] },
    },
  },
} satisfies Config;
