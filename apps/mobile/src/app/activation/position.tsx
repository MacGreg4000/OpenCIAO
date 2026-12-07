import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking } from 'react-native';
import { Bandeau, Bouton, Ecran, Espace, Texte, Titre } from '../../components/ui';
import { permissionPosition } from '../../lib/position';
import { useTheme } from '../../lib/theme';

/** Step 6: why the position is needed, then the system prompt ("while using the app" only). */
export default function Position() {
  const { t } = useTranslation();
  const th = useTheme();
  const [refusee, setRefusee] = useState(false);
  return (
    <Ecran>
      <Titre>📍 {t('activation.positionTitre')}</Titre>
      <Texte>{t('activation.positionTexte')}</Texte>
      <Espace />
      {refusee && <Bandeau texte={t('activation.positionRefusee')} couleur={th.attente} />}
      <Bouton
        titre={t('activation.positionAutoriser')}
        onPress={async () => {
          if (await permissionPosition(true)) router.replace('/activation/pret');
          else setRefusee(true);
        }}
      />
      {refusee && (
        <>
          <Bouton variante="secondaire" titre={t('activation.ouvrirReglages')} onPress={() => void Linking.openSettings()} />
          <Bouton variante="discret" titre={t('commun.continuer')} onPress={() => router.replace('/activation/pret')} />
        </>
      )}
    </Ecran>
  );
}
