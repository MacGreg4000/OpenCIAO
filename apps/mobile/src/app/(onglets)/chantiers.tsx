import { useTranslation } from 'react-i18next';
import { Linking, RefreshControl, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useState } from 'react';
import { Bouton, Carte, Texte, Titre } from '../../components/ui';
import { useSession } from '../../lib/session';
import { useTheme } from '../../lib/theme';

/** Sites the worker may clock on (SPEC §8.4), with directions. */
export default function Chantiers() {
  const { t } = useTranslation();
  const th = useTheme();
  const s = useSession();
  const [charge, setCharge] = useState(false);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: th.fond }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: 20, gap: 10 }}
        refreshControl={
          <RefreshControl
            refreshing={charge}
            onRefresh={async () => {
              setCharge(true);
              await s.rafraichir();
              setCharge(false);
            }}
          />
        }
      >
        <Titre>{t('chantiers.titre')}</Titre>
        {s.chantiers.length === 0 && <Texte doux>{t('chantiers.vide')}</Texte>}
        {s.chantiers.map((c) => (
          <Carte key={c.id}>
            <Texte gras>{c.nom}</Texte>
            {c.adresse && <Texte doux>{c.adresse}</Texte>}
            <Bouton
              variante="secondaire"
              titre={`🧭 ${t('chantiers.itineraire')}`}
              onPress={() => void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lng}`)}
            />
          </Carte>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
