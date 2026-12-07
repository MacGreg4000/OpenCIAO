import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bouton, Ecran, Espace, Texte, Titre } from '../../components/ui';
import { biometrieDisponible, choisirBiometrie, verifierBiometrie, type TypeBiometrie } from '../../lib/auth';

/** Step 5: Face ID / fingerprint (optional, the PIN always works). */
export default function Biometrie() {
  const { t } = useTranslation();
  const [type, setType] = useState<TypeBiometrie | null>(null);
  useEffect(() => {
    void biometrieDisponible().then((b) => (b ? setType(b) : router.replace('/activation/position')));
  }, []);
  if (!type) return null;
  const nom = t(`biometrie.${type}`);
  return (
    <Ecran>
      <Titre>{t('activation.biometrieTitre', { type: nom })}</Titre>
      <Texte>{t('activation.biometrieTexte')}</Texte>
      <Espace />
      <Bouton
        titre={t('activation.biometrieOui', { type: nom })}
        onPress={async () => {
          // Checking once now also triggers the iOS Face ID permission prompt.
          const ok = await verifierBiometrie(t('pointage.confirmerIdentite'), t('commun.annuler'));
          await choisirBiometrie(ok);
          router.replace('/activation/position');
        }}
      />
      <Bouton
        variante="secondaire"
        titre={t('activation.biometrieNon')}
        onPress={async () => {
          await choisirBiometrie(false);
          router.replace('/activation/position');
        }}
      />
    </Ecran>
  );
}
