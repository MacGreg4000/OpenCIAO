import { LANGUES_MOBILE, messagesMobile } from '@pointage/shared';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import { Ecran, Titre } from '../../components/ui';
import { changerLangue } from '../../lib/i18n';
import { TAILLE_TACTILE, useTheme } from '../../lib/theme';

/** Step 1: language (SPEC §8.1). Each name is shown in its own language. */
export default function ChoixLangue() {
  const { t, i18n } = useTranslation();
  const th = useTheme();
  return (
    <Ecran defiler>
      <Titre>{t('activation.choisirLangue')}</Titre>
      <View style={{ gap: 10 }}>
        {LANGUES_MOBILE.map((l) => {
          const actif = i18n.language === l;
          return (
            <Pressable
              key={l}
              accessibilityRole="button"
              onPress={async () => {
                await changerLangue(l);
                router.push('/activation/code');
              }}
              style={{
                minHeight: TAILLE_TACTILE,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 14,
                paddingHorizontal: 16,
                borderRadius: 14,
                borderWidth: 2,
                borderColor: actif ? th.accent : th.bordure,
                backgroundColor: th.panneau,
              }}
            >
              <Text style={{ fontSize: 28 }}>{messagesMobile[l].langue.drapeau}</Text>
              <Text style={{ fontSize: 19, fontWeight: '600', color: th.texte }}>{messagesMobile[l].langue.nom}</Text>
            </Pressable>
          );
        })}
      </View>
    </Ecran>
  );
}
