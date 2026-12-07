import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { Bouton, Ecran, Texte, Titre } from '../components/ui';
import { useSession } from '../lib/session';

/** Device revoked by an admin (server answered 401). */
export default function Revoque() {
  const { t } = useTranslation();
  const s = useSession();
  return (
    <Ecran style={{ justifyContent: 'center' }}>
      <View style={{ alignItems: 'center', gap: 16 }}>
        <Text style={{ fontSize: 72 }}>🔒</Text>
        <Titre centre>{t('revoque.titre')}</Titre>
        <Texte centre>{t('revoque.texte')}</Texte>
      </View>
      <View style={{ height: 24 }} />
      <Bouton
        titre={t('revoque.reactiver')}
        onPress={async () => {
          await s.deconnecter();
          router.replace('/activation');
        }}
      />
    </Ecran>
  );
}
