import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Bouton, Ecran, Medaillon, Texte, Titre } from '../../components/ui';
import { useSession } from '../../lib/session';

/** Step 7: "All set". */
export default function Pret() {
  const { t } = useTranslation();
  const s = useSession();
  return (
    <Ecran
      pied={
        <Bouton
          titre={t('activation.commencer')}
          icone="arrow-forward"
          onPress={() => {
            s.terminerActivation();
            router.replace('/');
          }}
        />
      }
    >
      <View style={{ flex: 1, justifyContent: 'center', gap: 18 }}>
        <Medaillon nom="checkmark-done" ton="ok" taille={110} />
        <Titre centre>{t('activation.pretTitre')}</Titre>
        <Texte centre doux>
          {t('activation.pretTexte')}
        </Texte>
      </View>
    </Ecran>
  );
}
