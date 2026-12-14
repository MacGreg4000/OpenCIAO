# apps/mobile — app de pointage (Expo)

App iOS + Android des ouvriers (SPEC §8). Expo SDK 58, expo-router, TypeScript strict.
Elle utilise l'API `/api/mobile` du serveur et les schémas, textes et couleurs de `@pointage/shared`.

L'app est **hors des workspaces npm** (React 19 ici, React 18 dans le back-office) :
ses dépendances s'installent dans ce dossier, et `@pointage/shared` arrive par `file:../../packages/shared`.

## Installer et vérifier

```bash
npm run build -w @pointage/shared   # depuis la racine, après chaque changement de shared
cd apps/mobile && npm install
npm run typecheck
npm test                             # logique pure : zone, état IN/OUT, file d'envoi, PIN, versions
```

## Lancer

- **Expo Go** (le plus rapide sur un vrai téléphone) : tous les modules de l'app y sont, **sauf les rappels** (géorepérage en arrière-plan).
  `POINTAGE_SERVER_URL=http://<IP du Mac>:4000 npx expo start --go --lan`, puis scanner le QR avec l'iPhone (même Wi-Fi).
  Si Expo Go est connecté à un compte Expo, le Mac doit l'être aussi (`npx expo login`).
- **Build de développement** : nécessaire pour tester les rappels (lot 6).

- Simulateur iPhone : installer Xcode (App Store), puis `npx expo run:ios`.
- Android : Android Studio + un émulateur, puis `npx expo run:android`.
- Builds EAS : `eas build --profile development|preview|production` (voir `eas.json`).
- Aperçu web (développement uniquement) : `npx expo start --web`. Pas de caméra ni de biométrie ;
  la file d'envoi est gardée dans le navigateur (`src/lib/db.web.ts`) à la place de SQLite.

L'adresse du serveur vient de `POINTAGE_SERVER_URL` (profil EAS, lu par `app.config.js`).
Le QR / lien d'activation porte aussi l'adresse du serveur et la remplace.

## Organisation

| Dossier | Contenu |
|---|---|
| `src/app/` | écrans (expo-router) : `activation/*`, `(onglets)/*` (Pointer, Historique, Chantiers, Réglages), `succes`, `revoque`, `mise-a-jour`, `activer/[code]` (lien universel) |
| `src/lib/` | session, API, file hors ligne, base locale, position, identification (PIN + biométrie), langues, thème |
| `src/logic/` | règles pures testées sans téléphone (`test/logic.test.ts`) |
| `src/components/` | boutons, cartes, clavier PIN, fenêtre d'identification |

## Règles importantes

- Chaque pointage est d'abord écrit dans la file locale avec son heure réelle, puis envoyé (ordre conservé,
  relances 5 s → 15 s → 30 s → 60 s). Le serveur est idempotent sur `idLocal` : renvoyer est sans risque.
- Le téléphone vérifie la zone comme le serveur (rayon + précision + 50 m, précision ≤ 100 m), pour répondre
  tout de suite ; le serveur reste juge.
- Position lue uniquement au moment du pointage, jamais suivie. Position simulée refusée.
- Jeton d'appareil et PIN (salé + SHA-256) dans le trousseau, « cet appareil uniquement ».
- Textes : 10 langues dans `packages/shared/src/i18n/mobile/`. Traductions à faire relire : `A_RELIRE.md`.
