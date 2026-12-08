import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Bouton, Ecran, Medaillon, Texte, Titre } from '../components/ui';
import { useSession } from '../lib/session';

/** Device revoked by an admin (server answered 401). */
export default function Revoque() {
  const { t } = useTranslation();
  const s = useSession();
  return (
    <Ecran
      pied={
        <Bouton
          titre={t('revoque.reactiver')}
          icone="qr-code"
          onPress={async () => {
            await s.deconnecter();
            router.replace('/activation');
          }}
        />
      }
    >
      <View style={{ flex: 1, justifyContent: 'center', gap: 18 }}>
        <Medaillon nom="lock-closed" ton="probleme" />
        <Titre centre>{t('revoque.titre')}</Titre>
        <Texte centre doux>
          {t('revoque.texte')}
        </Texte>
      </View>
    </Ecran>
  );
}
