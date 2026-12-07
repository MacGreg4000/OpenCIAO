import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bandeau, Bouton, Carte, Ecran, Espace, Texte, Titre } from '../../components/ui';
import { useSession } from '../../lib/session';
import { useTheme } from '../../lib/theme';

/** Step 3: "Is it you?" — the device token is only kept after "yes". */
export default function Confirmer() {
  const { t } = useTranslation();
  const th = useTheme();
  const s = useSession();
  const [pasMoi, setPasMoi] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  // Local copy: confirmer() clears the draft before we navigate away.
  const [a] = useState(s.brouillon);
  if (!a) return <Redirect href="/activation/code" />;
  const nom = `${a.intervenant.prenom} ${a.intervenant.nom}`.trim();
  return (
    <Ecran>
      <Titre>{t('activation.confirmerTitre')}</Titre>
      <Carte>
        <Texte gras>{nom}</Texte>
        <Texte doux>{a.intervenant.employeur}</Texte>
      </Carte>
      <Texte>{t('activation.confirmerTexte', { nom, employeur: a.intervenant.employeur })}</Texte>
      <Espace />
      {pasMoi ? (
        <>
          <Bandeau texte={t('activation.pasMoiAide')} couleur={th.attente} />
          <Bouton
            variante="secondaire"
            titre={t('commun.retour')}
            onPress={() => {
              s.setBrouillon(null);
              router.replace('/activation');
            }}
          />
        </>
      ) : (
        <>
          <Bouton
            titre={t('activation.cestMoi')}
            chargement={envoi}
            onPress={async () => {
              setEnvoi(true);
              await s.confirmer(a);
              router.replace('/activation/pin');
            }}
          />
          <Bouton variante="secondaire" titre={t('activation.pasMoi')} onPress={() => setPasMoi(true)} />
        </>
      )}
    </Ecran>
  );
}
