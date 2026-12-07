# Décisions et écarts par rapport à la spécification

Date : 7 décembre 2026 (lots 1 à 4).

## D1 — Stack : Express + Vite (et non Next.js)
La spec dit « même stack qu'OpenBTP » mais OpenBTP est une app Next.js 15 unique. Pour Pointage on garde ce que la spec décrit : API **Express 5** séparée (API mobile, workers ONSS, webhooks) et back-office **React + Vite**.
On partage avec OpenBTP : TypeScript 5.8, Prisma 6, MariaDB 10.11 (provider `mysql`), zod 3, Tailwind 3.4, React 18.3, le thème visuel. Différence : `strict: true` (OpenBTP est en `strict: false`).

## D2 — Nommage
Modèles et champs Prisma **en français**, exactement comme la spec (§6). Fonctions, variables, fichiers et commentaires techniques en anglais. Interface en français.

## D3 — Hébergement : NAS Synology
Pointage tourne sur le NAS, à côté d'OpenBTP (Docker Compose, reverse proxy DSM), avec sa **propre base MariaDB**. Les téléphones ont besoin d'un accès HTTPS public (sous-domaine type `pointage.secotech.be`) : à régler avant le lot 5.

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
