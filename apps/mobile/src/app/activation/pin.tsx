import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ClavierPin } from '../../components/ClavierPin';
import { Bandeau, Ecran, Texte, Titre } from '../../components/ui';
import { biometrieDisponible, definirPin } from '../../lib/auth';
import { useTheme } from '../../lib/theme';
import { pinValide } from '../../logic/pin';

/** Step 4: choose the PIN, typed twice. */
export default function ChoixPin() {
  const { t } = useTranslation();
  const th = useTheme();
  const [premier, setPremier] = useState<string | null>(null);
  const [valeur, setValeur] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);

  const complet = async (v: string) => {
    if (!premier) {
      if (!pinValide(v)) {
        setErreur(t('activation.pinTropSimple'));
        setValeur('');
        return;
      }
      setErreur(null);
      setPremier(v);
      setValeur('');
      return;
    }
    if (v !== premier) {
      setErreur(t('activation.pinDifferent'));
      setPremier(null);
      setValeur('');
      return;
    }
    await definirPin(v);
    router.replace((await biometrieDisponible()) ? '/activation/biometrie' : '/activation/position');
  };

  return (
    <Ecran style={{ alignItems: 'center' }}>
      <Titre centre>{premier ? t('activation.pinConfirmer') : t('activation.pinTitre')}</Titre>
      <Texte doux centre>
        {t('activation.pinAide')}
      </Texte>
      {erreur && <Bandeau texte={erreur} couleur={th.probleme} />}
      <ClavierPin valeur={valeur} onChange={setValeur} onComplet={(v) => void complet(v)} />
    </Ecran>
  );
}
