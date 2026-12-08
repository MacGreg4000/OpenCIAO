import { LANGUES_MOBILE, messagesMobile } from '@pointage/shared';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { Ecran, Groupe, Icone, Ligne, Medaillon, Progression, Titre } from '../../components/ui';
import { changerLangue } from '../../lib/i18n';
import { useTheme } from '../../lib/theme';

/** Step 1: language (SPEC §8.1). Each name is shown in its own language. */
export default function ChoixLangue() {
  const { t, i18n } = useTranslation();
  const th = useTheme();
  return (
    <Ecran defiler>
      <Progression etape={1} />
      <View style={{ gap: 16, paddingVertical: 12 }}>
        <Medaillon nom="language" />
        <Titre centre>{t('activation.choisirLangue')}</Titre>
      </View>
      <Groupe>
        {LANGUES_MOBILE.map((l) => (
          <Ligne
            key={l}
            titre={messagesMobile[l].langue.nom}
            gauche={<Text style={{ fontSize: 28, width: 40, textAlign: 'center' }}>{messagesMobile[l].langue.drapeau}</Text>}
            droite={i18n.language === l ? <Icone nom="checkmark-circle" taille={24} couleur={th.accent} /> : undefined}
            chevron={i18n.language !== l}
            onPress={async () => {
              await changerLangue(l);
              router.push('/activation/code');
            }}
          />
        ))}
      </Groupe>
    </Ecran>
  );
}
