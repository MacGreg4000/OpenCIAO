import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, View } from 'react-native';
import { Bandeau, Bouton, Carte, Ecran, Pastille, Texte, Titre } from '../../components/ui';
import { useSession } from '../../lib/session';

/** Sites the worker may clock on (SPEC §8.4), with directions. */
export default function Chantiers() {
  const { t } = useTranslation();
  const s = useSession();
  const [charge, setCharge] = useState(false);
  return (
    <Ecran
      defiler
      onglet
      rafraichir={{
        actif: charge,
        lancer: async () => {
          setCharge(true);
          await s.rafraichir();
          setCharge(false);
        },
      }}
    >
      <Titre>{t('chantiers.titre')}</Titre>
      {s.chantiers.length === 0 && <Bandeau texte={t('chantiers.vide')} ton="neutre" icone="business-outline" />}
      {s.chantiers.map((c) => (
        <Carte key={c.id} style={{ gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Pastille nom="business" taille={48} />
            <View style={{ flex: 1 }}>
              <Texte gras taille={18}>
                {c.nom}
              </Texte>
              {c.adresse && <Texte doux taille={15}>{c.adresse}</Texte>}
            </View>
          </View>
          <Bouton
            variante="secondaire"
            icone="navigate"
            titre={t('chantiers.itineraire')}
            onPress={() => void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lng}`)}
          />
        </Carte>
      ))}
    </Ecran>
  );
}
