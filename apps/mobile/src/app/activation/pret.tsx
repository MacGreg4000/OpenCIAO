import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { Bouton, Ecran, Texte, Titre } from '../../components/ui';
import { useSession } from '../../lib/session';

/** Step 7: "All set". */
export default function Pret() {
  const { t } = useTranslation();
  const s = useSession();
  return (
    <Ecran style={{ justifyContent: 'center' }}>
      <View style={{ alignItems: 'center', gap: 16 }}>
        <Text style={{ fontSize: 80 }}>👷</Text>
        <Titre centre>{t('activation.pretTitre')}</Titre>
        <Texte centre>{t('activation.pretTexte')}</Texte>
      </View>
      <View style={{ height: 32 }} />
      <Bouton
        titre={t('activation.commencer')}
        onPress={() => {
          s.terminerActivation();
          router.replace('/');
        }}
      />
    </Ecran>
  );
}
