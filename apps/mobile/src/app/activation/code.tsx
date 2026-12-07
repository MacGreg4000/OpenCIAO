import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, TextInput, View } from 'react-native';
import { Bandeau, Bouton, Ecran, Texte, Titre } from '../../components/ui';
import { ErreurApi } from '../../lib/api';
import { useSession } from '../../lib/session';
import { useTheme } from '../../lib/theme';
import { lireActivation, normaliserCode, type CibleActivation } from '../../logic/activation';

/** Step 2: scan the activation QR, or type the 8-character code. */
export default function Code() {
  const { t } = useTranslation();
  const th = useTheme();
  const s = useSession();
  const [permission, demanderPermission] = useCameraPermissions();
  const [manuel, setManuel] = useState(Platform.OS === 'web');
  const [saisie, setSaisie] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const occupe = useRef(false);

  const valider = async (cible: CibleActivation) => {
    if (occupe.current) return;
    occupe.current = true;
    setEnvoi(true);
    setErreur(null);
    try {
      s.setBrouillon(await s.activer(cible));
      router.push('/activation/confirmer');
    } catch (e) {
      setErreur(e instanceof ErreurApi && e.status !== null ? t('activation.codeInvalide') : t('activation.erreurServeur'));
    } finally {
      occupe.current = false;
      setEnvoi(false);
    }
  };

  // Code received through a link: go straight on.
  useEffect(() => {
    if (s.codeRecu) void valider(s.codeRecu);
  }, [s.codeRecu]);

  const scanne = ({ data }: { data: string }) => {
    if (occupe.current) return;
    const cible = lireActivation(data);
    if (cible) void valider(cible);
    else setErreur(t('activation.qrInvalide'));
  };

  const code = normaliserCode(saisie);

  return (
    <Ecran defiler>
      <Titre>{manuel ? t('activation.codeTitre') : t('activation.scanTitre')}</Titre>
      {erreur && <Bandeau texte={erreur} couleur={th.probleme} />}
      {manuel ? (
        <>
          <TextInput
            value={saisie}
            onChangeText={(v) => setSaisie(normaliserCode(v).slice(0, 8))}
            autoCapitalize="characters"
            autoCorrect={false}
            autoFocus
            placeholder="ABCD2345"
            placeholderTextColor={th.texteDoux}
            style={[styles.champ, { color: th.texte, borderColor: th.bordure, backgroundColor: th.panneau }]}
            onSubmitEditing={() => code.length === 8 && void valider({ serveur: null, code })}
          />
          <Bouton titre={t('commun.continuer')} desactive={code.length !== 8} chargement={envoi} onPress={() => void valider({ serveur: null, code })} />
          {Platform.OS !== 'web' && <Bouton variante="discret" titre={t('activation.scanTitre')} onPress={() => setManuel(false)} />}
        </>
      ) : !permission ? null : !permission.granted ? (
        <>
          <Texte>{permission.canAskAgain ? t('activation.scanAide') : t('activation.cameraRefusee')}</Texte>
          {permission.canAskAgain && <Bouton titre={t('activation.autoriserCamera')} onPress={() => void demanderPermission()} />}
          <Bouton variante="secondaire" titre={t('activation.saisirCode')} onPress={() => setManuel(true)} />
        </>
      ) : (
        <>
          <Texte doux>{t('activation.scanAide')}</Texte>
          <View style={styles.camera}>
            <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={envoi ? undefined : scanne} />
          </View>
          <Bouton variante="secondaire" titre={t('activation.saisirCode')} chargement={envoi} onPress={() => setManuel(true)} />
        </>
      )}
    </Ecran>
  );
}

const styles = StyleSheet.create({
  champ: { minHeight: 64, borderRadius: 14, borderWidth: 2, fontSize: 30, letterSpacing: 6, textAlign: 'center', fontWeight: '700' },
  camera: { height: 320, borderRadius: 22, overflow: 'hidden', backgroundColor: '#000' },
});
