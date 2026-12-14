import { LANGUES_MOBILE, messagesMobile } from '@pointage/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, AppState, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar, Bandeau, Carte, Ecran, Groupe, Ligne, Pastille, Surtitre, Texte, Titre } from '../../components/ui';
import { versionApp } from '../../lib/api';
import { changerLangue } from '../../lib/i18n';
import { positionActuelle } from '../../lib/position';
import { notificationTest, permissionsRappels, rappelsDisponibles, surveiller, type PermissionsRappels } from '../../lib/rappels';
import { useSession } from '../../lib/session';
import { alpha, useTheme } from '../../lib/theme';

/** Settings (SPEC §8.4/8.5): language, position test, reminders, contact, version, disconnect. */
export default function Reglages() {
  const { t, i18n } = useTranslation();
  const th = useTheme();
  const s = useSession();
  const [test, setTest] = useState<{ texte: string; ok: boolean } | null>(null);
  const [enTest, setEnTest] = useState(false);
  const contact = s.parametres?.contact;
  const [rappels, setRappels] = useState<PermissionsRappels | null>(null);
  const [testNotif, setTestNotif] = useState<boolean | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!rappelsDisponibles) return;
      void permissionsRappels(false).then(setRappels);
      // Back from the phone's settings: show the new state.
      const sub = AppState.addEventListener('change', (e) => {
        if (e === 'active') void permissionsRappels(false).then(setRappels);
      });
      return () => sub.remove();
    }, []),
  );
  const rappelsActifs = !!rappels?.notifications && !!rappels.positionToujours;

  const activerRappels = async () => {
    const p = await permissionsRappels(true);
    setRappels(p);
    if (p.notifications && p.positionToujours) void surveiller(s.chantiers, true);
    // Refused for good: only the phone's settings can change it now.
    else if (!p.peutDemander) void Linking.openSettings();
  };

  const deconnecter = () => {
    const texte = s.file.nombre > 0 ? `${t('reglages.pointagesEnAttente', { n: s.file.nombre })}\n\n${t('reglages.deconnecterConfirmer')}` : t('reglages.deconnecterConfirmer');
    if (Platform.OS === 'web') {
      if (globalThis.confirm?.(texte)) void s.deconnecter();
      return;
    }
    Alert.alert(t('reglages.deconnecter'), texte, [
      { text: t('commun.annuler'), style: 'cancel' },
      { text: t('commun.oui'), style: 'destructive', onPress: () => void s.deconnecter() },
    ]);
  };

  const testerPosition = async () => {
    setEnTest(true);
    try {
      const p = await positionActuelle();
      setTest(p.simulee ? { texte: t('accueil.positionSimulee'), ok: false } : { texte: t('reglages.positionOk', { precision: p.precision }), ok: p.precision <= 100 });
    } catch {
      setTest({ texte: t('accueil.positionIndisponible'), ok: false });
    } finally {
      setEnTest(false);
    }
  };

  return (
    <Ecran defiler onglet>
      <Titre>{t('reglages.titre')}</Titre>

      {s.profil && (
        <Groupe>
          <Ligne titre={`${s.profil.prenom} ${s.profil.nom}`.trim()} sousTitre={s.profil.employeur} gauche={<Avatar nom={`${s.profil.prenom} ${s.profil.nom}`} />} />
        </Groupe>
      )}

      <View style={{ gap: 8 }}>
        <View style={{ paddingHorizontal: 6 }}>
          <Surtitre>{t('reglages.langue')}</Surtitre>
        </View>
        <Carte style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12 }}>
          {LANGUES_MOBILE.map((l) => {
            const actif = i18n.language === l;
            return (
              <Pressable
                key={l}
                accessibilityRole="button"
                accessibilityState={{ selected: actif }}
                accessibilityLabel={messagesMobile[l].langue.nom}
                onPress={() => void changerLangue(l)}
                style={[styles.langue, actif ? { backgroundColor: th.accent } : { backgroundColor: alpha(th.accent, th.sombre ? 0.16 : 0.08) }]}
              >
                <Text style={{ fontSize: 22 }}>{messagesMobile[l].langue.drapeau}</Text>
                <Text style={[styles.code, { color: actif ? '#fff' : th.texte }]}>{l.toUpperCase()}</Text>
              </Pressable>
            );
          })}
        </Carte>
      </View>

      <Groupe>
        <Ligne
          titre={t('reglages.testPosition')}
          gauche={<Pastille nom="locate" />}
          droite={enTest ? <ActivityIndicator color={th.accent} /> : undefined}
          chevron={!enTest}
          onPress={enTest ? undefined : () => void testerPosition()}
        />
      </Groupe>
      {test && <Bandeau texte={test.texte} ton={test.ok ? 'ok' : 'probleme'} icone={test.ok ? 'location' : 'alert-circle'} />}

      {rappelsDisponibles && rappels && (
        <Groupe titre={t('rappels.titre')}>
          <Ligne
            titre={t(rappelsActifs ? 'rappels.actifs' : 'rappels.inactifs')}
            sousTitre={rappelsActifs ? t('rappels.actifsAide') : t('rappels.inactifsAide')}
            gauche={<Pastille nom={rappelsActifs ? 'notifications' : 'notifications-off'} ton={rappelsActifs ? 'ok' : 'attente'} />}
            chevron={!rappelsActifs}
            onPress={rappelsActifs ? undefined : () => void activerRappels()}
          />
          <Ligne titre={t('rappels.tester')} gauche={<Pastille nom="notifications-outline" />} chevron onPress={() => void notificationTest().then(setTestNotif)} />
          {Platform.OS === 'android' && (
            <Ligne titre={t('rappels.batterie')} sousTitre={t('rappels.batterieAide')} gauche={<Pastille nom="battery-charging" ton="attente" />} chevron onPress={() => void Linking.openSettings()} />
          )}
        </Groupe>
      )}
      {testNotif === false && <Bandeau texte={t('rappels.incomplet')} ton="attente" icone="notifications-off-outline" />}

      {(contact?.telephone || contact?.whatsapp) && (
        <Groupe titre={t('reglages.contact')}>
          {contact.telephone && <Ligne titre={t('reglages.appeler')} sousTitre={contact.telephone} gauche={<Pastille nom="call" ton="ok" />} chevron onPress={() => void Linking.openURL(`tel:${contact.telephone}`)} />}
          {contact.whatsapp && (
            <Ligne
              titre={t('reglages.whatsapp')}
              gauche={<Pastille nom="logo-whatsapp" ton="ok" />}
              chevron
              onPress={() => void Linking.openURL(`https://wa.me/${contact.whatsapp!.replace(/\D/g, '')}`)}
            />
          )}
        </Groupe>
      )}

      <Groupe>
        <Ligne titre={t('reglages.deconnecter')} couleurTitre={th.probleme} gauche={<Pastille nom="log-out-outline" ton="probleme" />} onPress={deconnecter} />
      </Groupe>
      <Texte doux centre taille={14}>
        {t('reglages.version', { version: versionApp() })}
      </Texte>
    </Ecran>
  );
}

const styles = StyleSheet.create({
  langue: { width: 58, minHeight: 60, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 2 },
  code: { fontSize: 12, fontWeight: '800', letterSpacing: 0.5 },
});
