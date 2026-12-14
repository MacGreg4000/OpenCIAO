import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, View } from 'react-native';
import { Bandeau, Bouton, Ecran, Medaillon, Progression, Texte, Titre } from '../../components/ui';
import { permissionsRappels, rappelsDisponibles } from '../../lib/rappels';

/**
 * Step 7: clock-in / clock-out reminders. Needs notifications and the position "Always",
 * so that the phone notices the site's zone while the app is closed. Optional.
 */
export default function Rappels() {
  const { t } = useTranslation();
  const [incomplet, setIncomplet] = useState(false);
  if (!rappelsDisponibles) return <Redirect href="/activation/pret" />;
  return (
    <Ecran
      pied={
        <>
          <Bouton
            titre={t('rappels.activer')}
            icone="notifications"
            onPress={async () => {
              const p = await permissionsRappels(true);
              if (p.notifications && p.positionToujours) router.replace('/activation/pret');
              else setIncomplet(true);
            }}
          />
          {incomplet && <Bouton variante="secondaire" icone="settings" titre={t('activation.ouvrirReglages')} onPress={() => void Linking.openSettings()} />}
          <Bouton variante="discret" titre={t('rappels.plusTard')} onPress={() => router.replace('/activation/pret')} />
        </>
      }
    >
      <Progression etape={7} />
      <View style={{ flex: 1, justifyContent: 'center', gap: 18 }}>
        <Medaillon nom="notifications" />
        <Titre centre>{t('rappels.titre')}</Titre>
        <Texte centre doux>
          {t('rappels.explication')}
        </Texte>
        <Texte centre doux taille={15}>
          {t('rappels.viePrivee')}
        </Texte>
        {incomplet && <Bandeau texte={t('rappels.incomplet')} ton="attente" icone="notifications-off-outline" />}
      </View>
    </Ecran>
  );
}
