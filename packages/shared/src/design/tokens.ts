/**
 * Design tokens — single source for web (Tailwind) and mobile (React Native).
 * Extracted from OpenBTP's new style: OpenBTP/tailwind.config.ts and
 * OpenBTP/src/app/globals.css (refonte-design, merged in main 4874fa0).
 */

export const palette = {
  accent: '#1F6BFF',
  accentDoux: '#2F8BFF',
  accent2: '#21C4F3',
  marine: '#05122B',
  gray: {
    50: '#f4f8ff',
    100: '#eaf1fd',
    200: '#dbe6f8',
    300: '#c2d2ee',
    400: '#8fa4c9',
    500: '#5e7299',
    600: '#455779',
    700: '#263a66',
    800: '#13234a',
    900: '#0b1733',
    950: '#060e22',
  },
  blue: {
    50: '#eef6ff',
    100: '#d9eaff',
    200: '#bcdbff',
    300: '#8ec4ff',
    400: '#58a6ff',
    500: '#2F8BFF',
    600: '#1F6BFF',
    700: '#1857db',
    800: '#1948b0',
    900: '#1a3f8a',
    950: '#122753',
  },
  cyan: {
    50: '#ecfdff',
    100: '#cff8fe',
    200: '#a5effc',
    300: '#67e3f9',
    400: '#22ccee',
    500: '#06b0d4',
    600: '#088cb2',
    700: '#0e7090',
    800: '#155b75',
    900: '#164c63',
    950: '#083144',
  },
  ok: '#10b981',
  okFort: '#059669',
  attente: '#f59e0b',
  attenteFort: '#d97706',
  probleme: '#f43f5e',
  problemeFort: '#e11d48',
} as const;

export const themes = {
  light: {
    background: '#f4f8ff',
    foreground: '#0f1e3d',
    panel: '#ffffff',
    entete: '#eef4ff',
    pop: 'rgba(255,255,255,0.97)',
    card: 'rgba(255,255,255,0.72)',
    border: 'rgba(31,107,255,0.20)',
    textMuted: '#5e7299',
    inputBorder: '#c9d8f2',
    inputBg: '#ffffff',
    inputText: '#111827',
    inputPlaceholder: '#6b7280',
    label: '#374151',
    shadow: '0 12px 34px rgba(42,92,180,0.16)',
  },
  dark: {
    background: '#071027',
    foreground: '#f2f7ff',
    panel: '#0d1a3c',
    entete: '#14244f',
    pop: 'rgba(13,26,60,0.98)',
    card: 'rgba(36,66,134,0.30)',
    border: 'rgba(130,180,255,0.18)',
    textMuted: '#8fa4c9',
    inputBorder: '#2b4178',
    inputBg: '#0f1f45',
    inputText: '#f9fafb',
    inputPlaceholder: '#9ca3af',
    label: '#e5e7eb',
    shadow: '0 12px 34px rgba(0,6,28,0.45)',
  },
} as const;

/**
 * Constant state colours (SPEC §13): neutral = off site, accent = on site,
 * green = IN running, orange = waiting to send, red = problem.
 */
export const etats = {
  horsChantier: palette.gray[500],
  surChantier: palette.accent,
  inEnCours: palette.okFort,
  enAttente: palette.attenteFort,
  probleme: palette.problemeFort,
} as const;

export const gradientPrincipal = {
  angleDeg: 140,
  colors: [palette.accent, palette.accent2] as const,
  css: `linear-gradient(140deg, ${palette.accent}, ${palette.accent2})`,
};

export const radius = {
  card: 22,
  row: 14,
  icon: 13,
  input: 12,
  action: 8,
  pill: 999,
} as const;

export const typography = {
  fontFamily: ['Inter', 'SF Pro Display', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'Arial', 'sans-serif'],
  size: { secondary: 11, row: 13, button: 13, card: 15, title: 24, titleLarge: 28, heroTime: 56 },
  weight: { regular: '400', semibold: '600', bold: '700' },
} as const;

export const shadows = {
  primaryButton: '0 8px 20px rgba(31,107,255,0.34)',
  popover: '0 24px 60px rgba(10,30,80,0.28)',
  input: '0 1px 3px rgba(0,0,0,0.08)',
} as const;

/** Mobile ergonomics (SPEC §13): touch targets ≥ 56 px, main button ≥ 40 % of screen. */
export const mobile = {
  minTouchTarget: 56,
  mainButtonScreenRatio: 0.4,
} as const;
