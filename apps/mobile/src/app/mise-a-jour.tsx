import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { Ecran, Texte, Titre } from '../components/ui';
import { versionApp } from '../lib/api';

/** Forced update (SPEC §8.5): the server's minimum version is above this build. */
export default function MiseAJour() {
  const { t } = useTranslation();
  return (
    <Ecran style={{ justifyContent: 'center' }}>
      <View style={{ alignItems: 'center', gap: 16 }}>
        <Text style={{ fontSize: 72 }}>⬆️</Text>
        <Titre centre>{t('miseAJour.titre')}</Titre>
        <Texte centre>{t('miseAJour.texte')}</Texte>
        <Texte doux centre>
          {t('reglages.version', { version: versionApp() })}
        </Texte>
      </View>
    </Ecran>
  );
}
