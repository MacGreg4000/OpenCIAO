import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal } from 'react-native';
import { attentePin, biometrieActive, identificationNecessaire, marquerIdentifie, verifierBiometrie, verifierPin, type TypeBiometrie } from '../lib/auth';
import type { ParametresApp } from '../lib/api';
import { useTheme } from '../lib/theme';
import { ClavierPin } from './ClavierPin';
import { Bandeau, Bouton, Ecran, Icone, Titre } from './ui';

/**
 * "Confirm it's you" before clocking: biometrics first, PIN as fallback.
 * Usage: const { identifier, fenetre } = useIdentification(); … {fenetre}
 */
export function useIdentification(parametres: ParametresApp | null) {
  const { t } = useTranslation();
  const th = useTheme();
  const [visible, setVisible] = useState(false);
  const [valeur, setValeur] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [attente, setAttente] = useState(0);
  const [bio, setBio] = useState<TypeBiometrie | null>(null);
  const resoudre = useRef<((ok: boolean) => void) | null>(null);

  const finir = useCallback((ok: boolean) => {
    setVisible(false);
    resoudre.current?.(ok);
    resoudre.current = null;
  }, []);

  // Countdown after too many wrong PINs.
  useEffect(() => {
    if (attente <= 0) return;
    const id = setTimeout(() => setAttente((a) => Math.max(0, a - 1000)), 1000);
    return () => clearTimeout(id);
  }, [attente]);

  const essayerBio = useCallback(async () => {
    const b = await biometrieActive();
    return !!b && (await verifierBiometrie(t('pointage.confirmerIdentite'), t('pin.titre')));
  }, [t]);

  const identifier = useCallback(async (): Promise<boolean> => {
    if (!(await identificationNecessaire(parametres))) return true;
    if (await essayerBio()) {
      await marquerIdentifie();
      return true;
    }
    setBio(await biometrieActive());
    setValeur('');
    setErreur(null);
    setAttente(await attentePin());
    setVisible(true);
    const ok = await new Promise<boolean>((r) => (resoudre.current = r));
    if (ok) await marquerIdentifie();
    return ok;
  }, [parametres, essayerBio]);

  const complet = async (pin: string) => {
    const r = await verifierPin(pin);
    if (r.ok) return finir(true);
    setValeur('');
    setErreur(t('pin.incorrect'));
    setAttente(r.attenteMs);
  };

  const fenetre = (
    <Modal visible={visible} animationType="slide" onRequestClose={() => finir(false)}>
      <Ecran
        style={{ alignItems: 'center', justifyContent: 'center', gap: 20 }}
        pied={
          <>
            {bio && (
              <Bouton
                variante="secondaire"
                icone={bio === 'faceId' ? 'scan' : 'finger-print'}
                titre={t('pin.utiliserBiometrie', { type: t(`biometrie.${bio}`) })}
                onPress={async () => {
                  if (await essayerBio()) finir(true);
                }}
              />
            )}
            <Bouton variante="discret" titre={t('commun.annuler')} onPress={() => finir(false)} />
          </>
        }
      >
        <Icone nom="lock-closed" taille={30} couleur={th.accent} />
        <Titre centre taille={26}>
          {t('pointage.confirmerIdentite')}
        </Titre>
        {attente > 0 ? (
          <Bandeau texte={t('pin.attendre', { secondes: Math.ceil(attente / 1000) })} ton="probleme" icone="hourglass" />
        ) : (
          erreur && <Bandeau texte={erreur} ton="probleme" />
        )}
        <ClavierPin valeur={valeur} onChange={setValeur} onComplet={(v) => void complet(v)} desactive={attente > 0} />
      </Ecran>
    </Modal>
  );

  return { identifier, fenetre };
}
