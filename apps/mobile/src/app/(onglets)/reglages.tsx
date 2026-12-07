import { LANGUES_MOBILE, messagesMobile } from '@pointage/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Bandeau, Bouton, Carte, Texte, Titre } from '../../components/ui';
import { versionApp } from '../../lib/api';
import { changerLangue } from '../../lib/i18n';
import { positionActuelle } from '../../lib/position';
import { useSession } from '../../lib/session';
import { useTheme } from '../../lib/theme';

/** Settings (SPEC §8.4): language, position test, contact, version, disconnect. */
export default function Reglages() {
  const { t, i18n } = useTranslation();
  const th = useTheme();
  const s = useSession();
  const [test, setTest] = useState<{ texte: string; ok: boolean } | null>(null);
  const [enTest, setEnTest] = useState(false);
  const contact = s.parametres?.contact;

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

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: th.fond }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 12 }}>
        <Titre>{t('reglages.titre')}</Titre>

        <Carte>
          <Texte gras>{t('reglages.langue')}</Texte>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {LANGUES_MOBILE.map((l) => (
              <Pressable
                key={l}
                accessibilityRole="button"
                accessibilityLabel={messagesMobile[l].langue.nom}
                onPress={() => void changerLangue(l)}
                style={{ paddingVertical: 6, width: 58, alignItems: 'center', borderRadius: 12, borderWidth: 2, borderColor: i18n.language === l ? th.accent : th.bordure }}
              >
                <Text style={{ fontSize: 26 }}>{messagesMobile[l].langue.drapeau}</Text>
                <Text style={{ fontSize: 12, fontWeight: '700', color: th.texteDoux }}>{l.toUpperCase()}</Text>
              </Pressable>
            ))}
          </View>
        </Carte>

        <Carte>
          <Bouton
            variante="secondaire"
            titre={`📍 ${t('reglages.testPosition')}`}
            chargement={enTest}
            onPress={async () => {
              setEnTest(true);
              try {
                const p = await positionActuelle();
                setTest(
                  p.simulee
                    ? { texte: t('accueil.positionSimulee'), ok: false }
                    : { texte: t('reglages.positionOk', { precision: p.precision }), ok: p.precision <= 100 },
                );
              } catch {
                setTest({ texte: t('accueil.positionIndisponible'), ok: false });
              } finally {
                setEnTest(false);
              }
            }}
          />
          {test && <Bandeau texte={test.texte} couleur={test.ok ? th.ok : th.probleme} />}
        </Carte>

        {(contact?.telephone || contact?.whatsapp) && (
          <Carte>
            <Texte gras>{t('reglages.contact')}</Texte>
            {contact.telephone && <Bouton variante="secondaire" titre={`📞 ${t('reglages.appeler')}`} onPress={() => void Linking.openURL(`tel:${contact.telephone}`)} />}
            {contact.whatsapp && (
              <Bouton variante="secondaire" titre={`💬 ${t('reglages.whatsapp')}`} onPress={() => void Linking.openURL(`https://wa.me/${contact.whatsapp!.replace(/\D/g, '')}`)} />
            )}
          </Carte>
        )}

        <Bouton variante="danger" titre={t('reglages.deconnecter')} onPress={deconnecter} />
        <Texte doux centre>
          {t('reglages.version', { version: versionApp() })}
          {s.profil ? ` · ${s.profil.prenom} ${s.profil.nom} · ${s.profil.employeur}` : ''}
        </Texte>
      </ScrollView>
    </SafeAreaView>
  );
}
