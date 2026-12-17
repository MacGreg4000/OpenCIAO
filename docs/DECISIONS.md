# Décisions et écarts par rapport à la spécification

Date : 7 décembre 2026 (lots 1 à 4).

## D1 — Stack : Express + Vite (et non Next.js)
La spec dit « même stack qu'OpenBTP » mais OpenBTP est une app Next.js 15 unique. Pour Pointage on garde ce que la spec décrit : API **Express 5** séparée (API mobile, workers ONSS, webhooks) et back-office **React + Vite**.
On partage avec OpenBTP : TypeScript 5.8, Prisma 6, MariaDB 10.11 (provider `mysql`), zod 3, Tailwind 3.4, React 18.3, le thème visuel. Différence : `strict: true` (OpenBTP est en `strict: false`).

## D2 — Nommage
Modèles et champs Prisma **en français**, exactement comme la spec (§6). Fonctions, variables, fichiers et commentaires techniques en anglais. Interface en français.

## D3 — Hébergement : NAS Synology
Pointage tourne sur le NAS, à côté d'OpenBTP (Docker Compose, reverse proxy DSM), avec sa **propre base MariaDB**. Les téléphones ont besoin d'un accès HTTPS public (sous-domaine type `pointage.secotech.synology.me`) : à régler avant le lot 5.

## D4 — Outillage
npm workspaces, Node 22. Tests Vitest + supertest sur une vraie base MariaDB (`pointage_test`).

## D5 — Sécurité (précisions)
- `nissHash` = HMAC-SHA256 avec une clé dédiée (un SHA simple d'un NISS est cassable par force brute).
- Secret TOTP chiffré en base (AES-256-GCM, clé `TOTP_ENCRYPTION_KEY`).
- Sessions admin en base (`Session`), cookie opaque httpOnly SameSite=Strict + contrôle de l'en-tête `Origin`.
- Jetons d'appareil : 256 bits, stockés en SHA-256.
- Ajout du rôle `SUPER_ADMIN` (CRUD organisations).

## D6 — Ajouts au modèle de données
Relations explicites, index `organisationId`, `createdAt`/`updatedAt` sur les entités synchronisables, modèle `Session`, `Intervenant.totpSecret`… (voir `apps/server/prisma/schema.prisma`).

## D7 — Interprétations de règles (lot 1)
- **Transmission ONSS** seulement si `ciaoActif` **et** `envoiOnss` ; sinon `NON_TRANSMIS`.
- **Horloge du téléphone (§8.6)** : le téléphone envoie `horodatage` (heure de l'événement) et `envoyeLe` (son heure au moment de l'envoi). Si `envoyeLe` s'écarte de plus de 2 min de l'heure serveur, on retire ce décalage de `horodatage` et on l'inscrit au Journal. Un pointage hors-ligne garde donc son heure réelle. Un horodatage dans le futur est ramené à l'heure serveur. L'heure envoyée par le téléphone est conservée dans `horodatageTelephone`.
- **Précision GPS** : au-delà de 100 m, refusée (422). Cela garantit le critère « impossible au-delà de rayon + 150 m ».
- **Séquence** : un OUT doit être sur le même chantier que l'IN ouvert. Un pointage plus ancien que le dernier enregistré est refusé. Un IN de plus de 24 h n'est plus considéré comme ouvert.
- `HORS_DELAI` est un statut stocké. Le worker du lot 2 transmettra ces pointages quand même (§9.1).

## D8 — Dépendances
- **zod 4** au lieu de zod 3 (OpenBTP) : faille d'épuisement mémoire corrigée en 4.6.6. Vitest 5 pour la même raison.
- Prisma reste en 6.x. `npm audit` signale `effect` et `deepmerge-ts` dans `@prisma/config` : cela ne concerne que le CLI, sur des fichiers de config de confiance. Revoir au passage à Prisma 7.
- Pas de react-router dans le squelette admin (faille en v6). Au lot 4 : **react-router 7** (sans faille connue).
- **exceljs** pour l'import Excel (et les exports du lot 7). `npm audit` signale `glob` et `uuid` (moderate) dans ses dépendances : chemins de fichiers et tampons qu'on ne lui passe jamais. À revoir à la prochaine version d'exceljs.
- Carte : **Leaflet + react-leaflet 4** avec les tuiles OpenStreetMap. Bouton « Centrer sur l'adresse » via Nominatim (OpenStreetMap), appelé seulement au clic. CSP du nginx admin ouverte à ces deux domaines.
- TOTP implémenté en interne (RFC 6238, ~80 lignes testées sur le vecteur RFC), sans otplib 12 qui est obsolète.

## D9 — Client ONSS (lot 2)
- Sources : OpenAPI 1.4.1 et manuel v1.4 (18/08/2026), copiés dans `docs/onss/`. Mise en place : `docs/ONSS_SETUP.md`.
- OAuth en *client credentials* avec un JWT signé RS256 par la clé du certificat Chaman (iss = sub = Client ID, aud = URL du jeton). Le serveur de jetons de Production sert aussi pour la Simulation. Jeton en cache, renouvelé quand il lui reste moins d'1 min.
- La clé privée est un fichier monté (`ONSS_KEYS_DIR`). La base ne stocke que son nom (`Organisation.certificatRef`) et le Client ID.
- Workers dans le processus serveur (une seule instance), toutes les 5 s.
- Spec §11 « correction auto si format » : non implémentée. Nos données sont validées avant l'envoi (Catena, BCE, NISS). Un refus de l'ONSS passe en `ERREUR_DEFINITIVE` avec une alerte.
- Un pointage est suivi dans l'environnement où il a été envoyé (`Pointage.onssEnv`).
- Codes de remarque mis en majuscules (l'ONSS renvoie `ciao_26`). Les codes absents de la spec utilisent le libellé officiel de `/refData/remarks`.
- La référence Catena est validée avec le motif ONSS `^[A-HJ-NP-Z0-9]{13}$` (sans I ni O).

## D10 — Synchronisation OpenBTP (lot 3)
Détails et mise en place : `docs/SYNC_OPENBTP.md`.
- **NISS des ouvriers de sous-traitants** : lu dans OpenBTP (`Ouvrier.numeroNational`) uniquement pour créer l'ouvrier dans Pointage ou le relier par NISS. Il n'est jamais renvoyé à OpenBTP, jamais stocké dans les événements de synchro (retiré avant écriture) ni dans les logs.
- **Ouvriers internes** sans NISS : ils peuvent pointer, mais l'envoi ONSS passe en `ERREUR_DEFINITIVE` (`NISS_MANQUANT`) tant que le NISS n'est pas saisi dans Pointage.
- **Rien n'est supprimé** par la synchro : chantiers, employeurs, ouvriers internes et autorisations sont désactivés (`actif = false`).
- `sourceExterne` typé par entité (`openbtp:chantier`, `openbtp:sous-traitant`…), car les ids OpenBTP de tables différentes peuvent se recouper.
- Un chantier venu d'OpenBTP arrive avec `ciaoActif = false` : la zone, la référence Catena et l'activation CIAO se règlent dans Pointage.
- Statut chantier : `EN_PREPARATION` (et l'ancien `A_VENIR`) → `PREPARATION`, `EN_COURS` → `EN_COURS`, `TERMINE` → `TERMINE`.
- Clé du chantier côté OpenBTP : `Chantier.id` (cuid). Le planning (`Task.chantierId`) pointe vers `Chantier.chantierId` : OpenBTP traduit avant d'envoyer.
- Un webhook dont les données sont invalides (référence inconnue…) répond 200 avec `statut: ERREUR` : OpenBTP ne le renvoie pas en boucle. L'événement reste visible et relançable dans l'écran Synchronisation, et la resynchro de nuit corrige l'ordre d'arrivée.
- Resynchro complète chaque nuit à 03:00 (heure de Bruxelles), rattrapage incrémental toutes les 5 min, file sortante toutes les 5 s. Une seule instance serveur.

## D11 — Back-office (lot 4)
- Droits : ADMIN et SUPER_ADMIN modifient ; PRESENCES et LECTURE consultent.
- Champs d'OpenBTP en lecture seule (badge « OpenBTP ») : refusés par l'API (409 `CHAMP_OPENBTP`), pas seulement grisés. Pour un employeur synchronisé, seule la langue par défaut se règle dans Pointage. Pour un ouvrier interne synchronisé : nom, prénom, contact, employeur et statut actif viennent d'OpenBTP ; NISS, qualité, Limosa et langue se règlent dans Pointage.
- Un nouveau code d'activation annule les codes non utilisés du même intervenant. Le lien `PUBLIC_URL/activer/{code}` porte l'adresse du serveur (une seule app pour plusieurs organisations). Les liens universels qui ouvrent l'app directement arrivent aux lots 5 et 8 ; d'ici là, la page publique affiche le code.
- QR du chantier : lien `PUBLIC_URL/chantier/{id}`, à afficher à l'entrée du chantier (l'app l'utilisera au lot 5).
- Import d'intervenants : CSV (`;` ou `,`) ou Excel, en 2 temps (vérification puis création). Un NISS déjà connu est signalé comme doublon, jamais écrasé. Le rapport ne reprend jamais le NISS.
- Les autorisations créées par OpenBTP (planning, commandes) ne se désactivent pas dans Pointage : elles suivent OpenBTP.
- Textes du back-office écrits en français directement dans les écrans. Les libellés (statuts, qualités, langues) sont centralisés dans `apps/admin/src/lib/libelles.ts`. L'extraction complète vers l'i18n se fera quand le néerlandais sera demandé.
- Anomalies, Exports et Paramètres : pages « lot 7 » pour l'instant.

## D12 — App mobile (lot 5)
- Expo SDK 58 + expo-router, hors des workspaces npm (React 19 côté mobile, React 18 côté back-office). `@pointage/shared` est lié par `file:` et Metro surveille `packages/shared`.
- Activation : langue → QR ou code à 8 caractères → « C'est bien toi ? » → PIN → Face ID / empreinte (facultatif) → explication de la position → « Tout est prêt ». Le jeton n'est gardé qu'après « Oui, c'est moi ». Le code est consommé dès la lecture : si ce n'est pas la bonne personne, l'admin génère un nouveau code. Un téléphone activé mais sans PIN (app fermée en cours de route) reprend au choix du PIN.
- PIN : 4 chiffres, codes triviaux refusés, salé + SHA-256 dans le trousseau. Après 5 erreurs : 30 s d'attente, doublée à chaque erreur (15 min max). Le code du téléphone n'est pas accepté à la place de notre PIN.
- Identification : à chaque pointage, ou une fois par jour selon le paramètre `biometrie` de l'organisation.
- État IN/OUT affiché : le plus récent entre la vue du serveur et la file du téléphone (un pointage hors ligne compte tout de suite). Un IN de plus de 24 h ne compte plus (même règle que le serveur).
- Zone : contrôlée d'abord sur le téléphone, avec la même règle que le serveur, pour une réponse immédiate (« chantier le plus proche à 2,7 km »). Plusieurs chantiers à portée : l'ouvrier choisit. OUT : uniquement sur le chantier du IN.
- Hors ligne : le pointage est écrit dans la file SQLite puis envoyé dans l'ordre ; refus définitif (4xx) affiché à l'ouvrier ; 401 → écran « téléphone désactivé ». Bandeau rouge après 8 min d'attente (l'ONSS refuse au-delà de 10 min).
- Version minimale : envoyée par le serveur ; en dessous, écran « mise à jour nécessaire ».
- Traductions des 9 autres langues faites automatiquement : à faire relire (`packages/shared/src/i18n/A_RELIRE.md`). Le typage garantit qu'aucune clé ne manque.
- Aperçu web réservé au développement : la file passe par le stockage du navigateur (`db.web.ts`), et le serveur n'autorise les appels depuis `http://localhost:*` qu'en développement (CORS).
- Liens universels (`/activer/CODE` ouvre l'app) : configurés dans `app.config.js` dès que le serveur est en HTTPS. Restent à publier sur le serveur `apple-app-site-association` et `assetlinks.json` (il faut l'identifiant d'équipe Apple et l'empreinte de signature Android).
- Pas encore fait : scan du QR du chantier à l'entrée (la lecture du lien existe dans `logic/activation.ts`).

## Lot 6 : géorepérage et rappels
- **Rappels toutes les 15 min, 4 au plus** (décision de Grégory, 12/12/2026), à la place du « une notification par chantier et par sens toutes les 20 min » de la SPEC §8.4 :
  - entrée dans la zone sans IN : notification tout de suite, puis à +15, +30, +45 et +60 min ;
  - sortie alors qu'IN sur ce chantier : première notification après 3 min (une sortie plus courte est ignorée), puis toutes les 15 min, 4 fois ;
  - la série s'arrête au pointage, au retour dans la zone (OUT) ou à la sortie (IN) ; elle ne redémarre pas tant qu'elle pourrait encore tourner (bord de zone qui « clignote »).
  - Logique pure dans `apps/mobile/src/logic/rappels.ts` (testée), branchement natif dans `apps/mobile/src/lib/rappels.ts`.
- **Vie privée** : le géorepérage tourne sur le téléphone (régions iOS / Android). Rien n'est envoyé au serveur ; seule la position du pointage l'est, comme avant. La carte des présences du back-office montre donc l'endroit du pointage IN, jamais une position en continu.
- **Position « Toujours »** demandée à une étape 7 de l'activation (facultative, « Plus tard »), et dans Réglages. Pas de mode arrière-plan iOS `location` : la surveillance de régions n'en a pas besoin (et l'App Store le contrôle de près). Android : `ACCESS_BACKGROUND_LOCATION`.
- **Rappel de fin de journée (17:30) en notification locale** programmée sur le téléphone quand il est IN, annulée par l'OUT, au lieu d'un push serveur : marche hors ligne, sans compte EAS ni clé APNs. Le jeton push (`PUT /push-token`) reste prévu pour plus tard.
- **IN ouvert depuis plus de 14 h** : alerte au Journal (`pointage.in_ouvert_14h`, une seule fois par pointage), calculée par le serveur toutes les 5 min. Visible dans les anomalies au lot 7.
- Le géorepérage ne marche ni dans Expo Go ni dans l'aperçu web (pas de tâche en arrière-plan) : l'étape et la section Réglages y sont masquées. Test sur un build de développement (simulateur ou téléphone).

## Lot 7 : anomalies, exports, paramètres, journal
- **Anomalies = les alertes du Journal** (`alerte = true`). Chaque type a une explication et une action conseillée en français (`ANOMALIES` dans `packages/shared/src/admin.ts`) ; les codes de remarque ONSS sont traduits (`onss/remarques.ts`). « Marquer traité » remplit `traiteLe`, `traitePar`, `commentaireTraitement` : les seuls champs du Journal modifiés après création, et l'action est elle-même journalisée.
- **Limosa expirée ou expirant sous 15 jours** : liste calculée à part (c'est un état de l'intervenant, pas un événement).
- **Refus de zone répétés** : chaque refus (hors zone, position simulée) est journalisé avec la distance seulement, jamais la position ; au 3e refus dans l'heure, une alerte (une par heure au plus).
- Le compteur « anomalies » de l'écran Présences compte les alertes non traitées des 7 derniers jours.
- **Registre des présences** (PDF A4 paysage + Excel) par chantier ou par employeur, sur des jours entiers à l'heure de Bruxelles. Une présence = un IN et l'OUT qui le suit sur le même chantier dans les 24 h ; elle compte pour le jour de l'IN. NISS masqué. Police DejaVu Sans embarquée (accents roumains, polonais…). Chaque export est journalisé.
- **Utilisateurs** : création avec un mot de passe provisoire affiché une seule fois ; chacun change son mot de passe dans Paramètres. On ne peut ni changer son propre rôle ni se désactiver ; seul un super-admin touche aux super-admins. Un changement de rôle ou une désactivation ferme les sessions ouvertes.
- Pas encore fait : envoi automatique hebdomadaire du récapitulatif aux sous-traitants par e-mail (optionnel dans la SPEC, il faut un serveur d'envoi). Le PDF par sous-traitant se télécharge à la main.

## Glossaire FR → EN (pour lire le code)
| Prisma (FR) | Code (EN) |
|---|---|
| Organisation | organisation / tenant |
| UtilisateurAdmin | admin user |
| Employeur | employer |
| Intervenant | worker |
| Chantier | site |
| Autorisation | site authorization |
| Appareil | device |
| CodeActivation | activation code |
| Pointage | clock event |
| Journal | audit log |
| Connecteur | connector |
| SynchroEvenement | sync event |

## Points ouverts apparus au lot 1
- OpenBTP contient déjà un « rappel Checkinatwork » (`OpenBTP/src/lib/checkin/`) : à rapprocher de Pointage au lot 3 / 7.
- OpenBTP n'a ni webhook, ni outbox, ni `@updatedAt` sur `soustraitant` / `Ouvrier` / `User`, et les affectations de planning sont par sous-traitant (pas par ouvrier) : travail à prévoir dans OpenBTP au lot 3.

## Liaison côté OpenBTP et préparation du lot 8 (14/12/2026)

- **OpenBTP** (dépôt OpenBTP, branche `feat/pointage-sync`, rien de poussé) :
  - aucune colonne ajoutée aux tables existantes, 6 tables `pointage_*` seulement ;
  - les changements sont repérés par une extension Prisma et par un cycle d'une minute, puis envoyés par une file en base ;
  - tout est coupé sans `POINTAGE_SYNC_ENABLED=1` ;
  - mode d'emploi : `OpenBTP/docs/POINTAGE_SYNC.md`.
- **Test de bout en bout** `apps/server/test/openbtp-e2e.test.ts` : il fait tourner un vrai Pointage avec un vrai OpenBTP sur une base jetable. Il est ignoré sauf si `OPENBTP_E2E_URL` est défini.
- **Hébergement NAS** : voir `docs/DEPLOIEMENT.md`.
  - `docker/generer-env.sh` crée les secrets.
  - Le service `pointage-backup` fait le dump chiffré quotidien prévu au SPEC §5.
  - Les fichiers `.well-known` des liens d'activation sont servis par le serveur, à partir de `APPLE_TEAM_ID` et `ANDROID_CERT_SHA256`.
- **Publication** (`docs/PUBLICATION.md`) :
  - iPhone en distribution App Store « non répertoriée », TestFlight pendant le pilote ;
  - Android en test interne Play, puis en production.
- **Fichiers ajoutés pour la publication :**
  - textes des fenêtres d'autorisation iOS traduits dans les 10 langues : `apps/mobile/locales` ;
  - politique de confidentialité : `apps/admin/public/confidentialite.html`, l'adresse de contact reste à compléter ;
  - guide d'une page en 10 langues : `scripts/generer-guide.mts`, qui produit `guide.html`.
- **Pauses** : le guide n'en parle pas tant que l'ONSS n'a pas tranché (SPEC §19, question 1).
- **Durée de conservation** : le paramètre `conservationAnnees` existe, mais aucune purge automatique n'est faite. Elle reste à décider, car elle touche la règle « un pointage n'est jamais supprimé ».
