import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Ecran, Medaillon, Puce, Texte, Titre } from '../components/ui';
import { versionApp } from '../lib/api';

/** Forced update (SPEC §8.5): the server's minimum version is above this build. */
export default function MiseAJour() {
  const { t } = useTranslation();
  return (
    <Ecran>
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 18 }}>
        <Medaillon nom="cloud-download" />
        <Titre centre>{t('miseAJour.titre')}</Titre>
        <Texte centre doux>
          {t('miseAJour.texte')}
        </Texte>
        <Puce centre ton="neutre" texte={t('reglages.version', { version: versionApp() })} />
      </View>
    </Ecran>
  );
}
