import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Avatar, Bandeau, Bouton, Ecran, Progression, Puce, Texte, Titre, Verre } from '../../components/ui';
import { useSession } from '../../lib/session';

/** Step 3: "Is it you?" — the device token is only kept after "yes". */
export default function Confirmer() {
  const { t } = useTranslation();
  const s = useSession();
  const [pasMoi, setPasMoi] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  // Local copy: confirmer() clears the draft before we navigate away.
  const [a] = useState(s.brouillon);
  if (!a) return <Redirect href="/activation/code" />;
  const nom = `${a.intervenant.prenom} ${a.intervenant.nom}`.trim();
  return (
    <Ecran
      pied={
        pasMoi ? (
          <Bouton
            variante="secondaire"
            icone="arrow-back"
            titre={t('commun.retour')}
            onPress={() => {
              s.setBrouillon(null);
              router.replace('/activation');
            }}
          />
        ) : (
          <>
            <Bouton
              titre={t('activation.cestMoi')}
              icone="checkmark"
              chargement={envoi}
              onPress={async () => {
                setEnvoi(true);
                await s.confirmer(a);
                router.replace('/activation/pin');
              }}
            />
            <Bouton variante="secondaire" titre={t('activation.pasMoi')} onPress={() => setPasMoi(true)} />
          </>
        )
      }
    >
      <Progression etape={3} />
      <View style={{ flex: 1, justifyContent: 'center', gap: 20 }}>
        <Titre centre>{t('activation.confirmerTitre')}</Titre>
        <Verre style={{ alignItems: 'center', gap: 12, padding: 28 }}>
          <Avatar nom={nom} taille={96} />
          <Titre centre taille={26}>
            {nom}
          </Titre>
          <Puce centre ton="accent" icone="business" texte={a.intervenant.employeur} />
        </Verre>
        {pasMoi ? <Bandeau texte={t('activation.pasMoiAide')} ton="attente" icone="warning" /> : <Texte centre doux>{t('activation.confirmerTexte', { nom, employeur: a.intervenant.employeur })}</Texte>}
      </View>
    </Ecran>
  );
}
