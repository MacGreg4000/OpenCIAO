import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, View } from 'react-native';
import { Bandeau, Bouton, Ecran, Medaillon, Progression, Texte, Titre } from '../../components/ui';
import { permissionPosition } from '../../lib/position';

/** Step 6: why the position is needed, then the system prompt ("while using the app" only). */
export default function Position() {
  const { t } = useTranslation();
  const [refusee, setRefusee] = useState(false);
  return (
    <Ecran
      pied={
        <>
          <Bouton
            titre={t('activation.positionAutoriser')}
            icone="location"
            onPress={async () => {
              if (await permissionPosition(true)) router.replace('/activation/rappels');
              else setRefusee(true);
            }}
          />
          {refusee && (
            <>
              <Bouton variante="secondaire" icone="settings" titre={t('activation.ouvrirReglages')} onPress={() => void Linking.openSettings()} />
              <Bouton variante="discret" titre={t('commun.continuer')} onPress={() => router.replace('/activation/rappels')} />
            </>
          )}
        </>
      }
    >
      <Progression etape={6} />
      <View style={{ flex: 1, justifyContent: 'center', gap: 18 }}>
        <Medaillon nom="location" />
        <Titre centre>{t('activation.positionTitre')}</Titre>
        <Texte centre doux>
          {t('activation.positionTexte')}
        </Texte>
        {refusee && <Bandeau texte={t('activation.positionRefusee')} ton="attente" icone="location-outline" />}
      </View>
    </Ecran>
  );
}
