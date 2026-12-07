import { LANGUES_MOBILE, messagesMobile, type LangueMobile } from '@pointage/shared';
import { getLocales } from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { ecrire, lire } from './stockage';

export const estLangue = (l: string | null | undefined): l is LangueMobile => !!l && (LANGUES_MOBILE as readonly string[]).includes(l);

/** Saved choice, else the phone language, else French. */
export async function initI18n() {
  const choisie = await lire('langue');
  const telephone = getLocales()[0]?.languageCode;
  const langue = estLangue(choisie) ? choisie : estLangue(telephone) ? telephone : 'fr';
  await i18n.use(initReactI18next).init({
    resources: Object.fromEntries(LANGUES_MOBILE.map((l) => [l, { translation: messagesMobile[l] }])),
    lng: langue,
    fallbackLng: 'fr',
    interpolation: { escapeValue: false },
    returnNull: false,
  });
  return langue;
}

export async function changerLangue(l: LangueMobile) {
  await ecrire('langue', l);
  await i18n.changeLanguage(l);
}

export { i18n };
