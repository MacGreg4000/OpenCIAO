# Publier l'app mobile (lot 8)

**Objectif :** l'app s'installe à partir d'un lien, sur iPhone et sur Android.
- **iPhone :** distribution « non répertoriée » sur l'App Store (*Unlisted*). L'app n'apparaît pas dans les recherches, on l'installe par lien. Pendant le pilote, TestFlight.
- **Android :** Play Store. On commence par le test interne, puis la production.

Les builds passent par **EAS** (le service de build d'Expo). Il n'y a donc besoin ni de Xcode ni d'Android Studio pour publier.

## Ce qu'il faut de ton côté (comptes, une fois)

| Compte | Coût | À noter |
|---|---|---|
| Apple Developer Program, au nom de **Secotech SRL** | 99 $/an | Inscription en tant qu'organisation : il faut le numéro **D-U-N-S** de Secotech (gratuit, quelques jours). Noter le **Team ID**. |
| Google Play Console, compte **organisation** | 25 $ une fois | Vérification d'identité de l'entreprise ; quelques jours. |
| Compte Expo (expo.dev) | gratuit | Le plan gratuit suffit au pilote : 30 builds par mois. |

## 1. Relier le projet à EAS

```bash
cd apps/mobile
npm install -g eas-cli
eas login                       # ton compte Expo
eas init                        # crée le projet sur expo.dev et ajoute extra.eas.projectId à app.json
```

L'adresse du serveur est fixée dans `eas.json` : `https://pointage.secotech.synology.me` pour les profils `preview` et `production`. Si le domaine change, la modifier là. Le lien d'activation transporte de toute façon l'adresse du serveur et prend le dessus sur celle de `eas.json`.

## 2. Premiers builds

```bash
eas build --profile preview --platform android    # APK à installer directement, pour un premier essai
eas build --profile production --platform all     # builds pour les stores
```

- **iOS :** EAS propose de créer le certificat de distribution et le profil d'approvisionnement. Répondre oui et te connecter avec ton Apple ID ; la double authentification se fait sur ton iPhone.
- **Android :** EAS crée et garde la clé d'envoi (*upload key*). La clé de signature finale reste chez Google (Play App Signing).
- **Numéros de version :** `appVersionSource: remote` + `autoIncrement` font qu'EAS augmente seul le numéro de build. La version visible (`0.1.0`) se change dans `app.json`.

## 3. iPhone : TestFlight, puis App Store non répertorié

1. **Créer l'app :** App Store Connect › Apps › « + » ›
   - nom **Pointage chantier** (ou **Pointage Secotech** si le premier est pris) ;
   - langue principale **français** ;
   - bundle ID **be.secotech.pointage** ;
   - SKU : `pointage-secotech`.
2. **Envoyer le build :** `eas submit --platform ios --latest`.
3. **TestFlight :**
   - testeurs internes (toi et les chefs) : immédiat ;
   - testeurs externes, comme les ouvriers du pilote : il faut une courte revue Apple, puis on partage un lien public TestFlight.
4. **Après le pilote, passer en non répertorié :**
   - remplir la fiche (textes plus bas, captures d'écran) ;
   - demander *Unlisted App Distribution* sur developer.apple.com/support/unlisted-app-distribution ;
   - soumettre à la revue.
   Le lien App Store est ensuite celui à envoyer aux ouvriers.

### Pour la revue Apple
Apple doit pouvoir ouvrir l'app.
- **Juste avant d'envoyer en revue**, créer dans le back-office un intervenant « Démo Apple » et un code d'activation. Le code est valable 72 h : en refaire un si la revue traîne.
- **Notes pour l'examinateur** (en anglais) :
  > This app is used by construction workers of Secotech (Belgium) to register their presence on sites, as required by Belgian law (ONSS "Check in and out at work"). Activation code: XXXXXXXX (enter it with "Enter the code"). Clock-in is only accepted within the geofence of a Belgian construction site, so outside Belgium the app shows the distance to the nearest site and refuses the clock-in: this is expected. Location "Always" is optional and only used for on-device geofencing reminders (arrival / departure notifications); the position is sent to our server only at the moment of a clock-in or clock-out.
- **Confidentialité dans App Store Connect** :
  - Données liées à l'utilisateur : localisation précise, nom, identifiants (numéro national), identifiant d'appareil.
  - Usage : « Fonctionnalités de l'app ».
  - Aucune donnée utilisée pour suivre l'utilisateur, aucune publicité.
- **URL de confidentialité :** `https://pointage.secotech.synology.me/confidentialite.html`. Compléter d'abord l'adresse de contact dans cette page (`apps/admin/public/confidentialite.html`, 3 endroits).

## 4. Android : test interne, puis production

1. **Créer l'app :** Play Console › Créer une application › **Pointage chantier**, langue française, application gratuite.
2. **Premier envoi :**
   - la toute première fois, téléverser le fichier `.aab` à la main (le télécharger depuis expo.dev) ;
   - ensuite : `eas submit --platform android --latest`, avec une clé de compte de service Google. Le guide se trouve sur docs.expo.dev, page « Submit to Google Play ».
3. **Test interne :** jusqu'à 100 testeurs, par adresse Gmail. Le lien d'inscription est leur lien d'installation.
4. **Déclarations obligatoires avant la production** (Contenu de l'app) :
   - **Sécurité des données :**
     - données collectées : localisation précise, nom, identifiants personnels (numéro national), identifiants d'appareil ;
     - finalité : fonctionnalité de l'app ;
     - chiffrées en transit ;
     - pas de partage avec des tiers, sauf obligation légale (ONSS).
   - **Localisation en arrière-plan** : c'est **le point le plus délicat**. Google demande :
     - une justification : « Rappels de pointage : le téléphone prévient l'ouvrier quand il arrive sur un chantier ou le quitte sans avoir pointé. La position n'est jamais envoyée au serveur en dehors d'un pointage. » ;
     - une **vidéo** de 30 s environ (lien YouTube non répertorié) montrant l'écran d'explication de l'app, puis l'autorisation « Toujours », puis une notification de rappel à l'arrivée sur un chantier. À tourner pendant le test terrain du lot 6 ;
     - en cas de refus, publier d'abord sans les rappels. Il suffit de ne pas activer les rappels : le pointage marche avec la seule position « pendant l'utilisation ».
   - **Politique de confidentialité :** même URL que pour iOS.
5. **Production :** dès que les déclarations sont acceptées. L'app sera visible dans les recherches du Play Store, ce qui ne pose pas de problème : sans code d'activation, elle ne sert à rien.
   - **Pour la garder cachée**, il faut rester en **test fermé** au lieu de passer en production. Les testeurs sont gérés par un Google Groupe ouvert : l'ouvrier clique sur le lien du groupe, puis sur le lien d'installation. Il faut un compte Google sur le téléphone, ce qui est le cas sur presque tous les Android. Les mises à jour arrivent normalement par le Play Store.
   - Le « Google Play géré » (applis privées) ne convient pas : il ne marche que sur les téléphones inscrits dans une gestion de flotte d'entreprise, ce qui n'est pas le cas des téléphones des sous-traitants.

## 5. Brancher les liens d'activation

Une fois l'app créée dans les deux stores, compléter `docker/.env` sur le NAS (`docs/DEPLOIEMENT.md` §10) :
- `APPLE_TEAM_ID` : developer.apple.com › Membership ;
- `ANDROID_CERT_SHA256` : Play Console › Intégrité de l'app › Signature d'app › empreinte SHA-256 de la **clé de signature d'app** (pas de la clé d'envoi).

Les liens `https://pointage.secotech.synology.me/activer/CODE` ouvrent alors l'app directement. Il faut une version de l'app construite après cette étape **avec le bon domaine dans `eas.json`**.

## 6. Fiche store (textes prêts)

- **Nom :** Pointage chantier
- **Sous-titre iOS (30 caractères max) :** Présence sur chantier, ONSS
- **Description courte Android (80 caractères max) :** Pointez votre arrivée et votre départ sur chantier, comme l'exige l'ONSS.
- **Description :**
  > Pointage chantier permet aux ouvriers des chantiers Secotech d'enregistrer leur arrivée et leur départ, comme l'impose la loi belge (« Check in and out at work » de l'ONSS).
  >
  > - Un bouton IN, un bouton OUT : c'est tout.
  > - Fonctionne sans réseau : le pointage part dès que le réseau revient.
  > - En 10 langues : français, néerlandais, anglais, roumain, portugais, polonais, espagnol, italien, bulgare, turc.
  > - Rappel à l'arrivée et au départ du chantier (optionnel).
  > - Pas de suivi : la position n'est lue qu'au moment du pointage.
  >
  > L'application est réservée aux personnes qui ont reçu un code d'activation de Secotech.
- **Mots-clés iOS :** pointage,chantier,ONSS,présence,check in,construction,ouvrier,Limosa
- **Catégorie :** Business (iOS) / Business (Android)
- **Classification d'âge :** 4+ / Tout public. Pas de contenu sensible.
- **Captures d'écran :**
  - iPhone 6,9" (obligatoire) ;
  - Android : téléphone.
  À faire sur le simulateur avec des données de démonstration : écran Pointer, choix de la langue, historique, rappels.

## 7. Guide pour les ouvriers

- **Guide d'une page, en 10 langues :** `https://pointage.secotech.synology.me/guide.html`. Le bouton « Imprimer » produit une page A4 par langue.
- **Pour l'envoyer à un ouvrier :** `https://pointage.secotech.synology.me/guide.html#ro` (roumain), `#pl`, `#pt`, etc.
- **Le texte se modifie dans** `scripts/generer-guide.mts` ; ce script produit ensuite `apps/admin/public/guide.html`. Les traductions sont à faire relire : voir `packages/shared/src/i18n/A_RELIRE.md`.
