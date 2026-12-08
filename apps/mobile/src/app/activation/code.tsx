import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, TextInput, View } from 'react-native';
import { Bandeau, Bouton, Ecran, Medaillon, Progression, Texte, Titre, Verre } from '../../components/ui';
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
      <Progression etape={2} />
      <View style={{ gap: 16, paddingVertical: 8 }}>
        {(manuel || !permission?.granted) && <Medaillon nom={manuel ? 'keypad' : 'qr-code'} />}
        <Titre centre>{manuel ? t('activation.codeTitre') : t('activation.scanTitre')}</Titre>
      </View>
      {erreur && <Bandeau texte={erreur} ton="probleme" />}
      {manuel ? (
        <>
          <Verre rayon={20}>
            <TextInput
              value={saisie}
              onChangeText={(v) => setSaisie(normaliserCode(v).slice(0, 8))}
              autoCapitalize="characters"
              autoCorrect={false}
              autoFocus
              placeholder="ABCD2345"
              placeholderTextColor={th.texteDoux}
              style={[styles.champ, { color: th.texte }]}
              onSubmitEditing={() => code.length === 8 && void valider({ serveur: null, code })}
            />
          </Verre>
          <Bouton titre={t('commun.continuer')} icone="arrow-forward" desactive={code.length !== 8} chargement={envoi} onPress={() => void valider({ serveur: null, code })} />
          {Platform.OS !== 'web' && <Bouton variante="discret" icone="qr-code" titre={t('activation.scanTitre')} onPress={() => setManuel(false)} />}
        </>
      ) : !permission ? null : !permission.granted ? (
        <>
          <Texte centre doux>
            {permission.canAskAgain ? t('activation.scanAide') : t('activation.cameraRefusee')}
          </Texte>
          {permission.canAskAgain && <Bouton titre={t('activation.autoriserCamera')} icone="camera" onPress={() => void demanderPermission()} />}
          <Bouton variante="secondaire" icone="keypad" titre={t('activation.saisirCode')} onPress={() => setManuel(true)} />
        </>
      ) : (
        <>
          <Texte doux centre>
            {t('activation.scanAide')}
          </Texte>
          <View style={styles.camera}>
            <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={envoi ? undefined : scanne} />
            <Viseur />
          </View>
          <Bouton variante="secondaire" icone="keypad" titre={t('activation.saisirCode')} chargement={envoi} onPress={() => setManuel(true)} />
        </>
      )}
    </Ecran>
  );
}

/** Four white corners framing the QR code. */
function Viseur() {
  const coin = { position: 'absolute' as const, width: 44, height: 44, borderColor: '#fff' };
  return (
    <View style={styles.viseur} pointerEvents="none">
      <View style={[coin, { top: 0, left: 0, borderTopWidth: 5, borderLeftWidth: 5, borderTopLeftRadius: 18 }]} />
      <View style={[coin, { top: 0, right: 0, borderTopWidth: 5, borderRightWidth: 5, borderTopRightRadius: 18 }]} />
      <View style={[coin, { bottom: 0, left: 0, borderBottomWidth: 5, borderLeftWidth: 5, borderBottomLeftRadius: 18 }]} />
      <View style={[coin, { bottom: 0, right: 0, borderBottomWidth: 5, borderRightWidth: 5, borderBottomRightRadius: 18 }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  champ: { minHeight: 72, fontSize: 32, letterSpacing: 8, textAlign: 'center', fontWeight: '700', fontVariant: ['tabular-nums'] },
  camera: { height: 340, borderRadius: 28, overflow: 'hidden', backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  viseur: { width: 220, height: 220 },
});
