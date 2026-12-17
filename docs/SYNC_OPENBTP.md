# Synchronisation Pointage ↔ OpenBTP (lot 3)

Contrat partagé : `packages/shared/src/sync.ts` (copié dans OpenBTP en `src/lib/pointage-sync/contract.ts`).

## Qui est maître de quoi
| Donnée | Maître | Sens |
|---|---|---|
| Sous-traitant → Employeur | OpenBTP | OpenBTP → Pointage |
| Ouvrier interne → Intervenant (NISS compris, s'il n'est pas déjà pris par un autre intervenant) | OpenBTP | OpenBTP → Pointage ; un intervenant saisi à la main avec le même NISS est relié |
| Ouvrier de sous-traitant → Intervenant | **Pointage** (NISS, Limosa, langue…) | OpenBTP → Pointage seulement pour créer / relier ; Pointage → OpenBTP (sans NISS) |
| Chantier : nom, client, adresse, statut, montant | OpenBTP | OpenBTP → Pointage |
| Chantier : CIAO, envoi ONSS, Catena, zone GPS, période | **Pointage** | Pointage → OpenBTP |
| Affectation planning / commande sous-traitant → Autorisation | OpenBTP | OpenBTP → Pointage |
| Pointages, présences | **Pointage** | Pointage → OpenBTP (lecture seule là-bas) |

Un champ envoyé par le mauvais côté est ignoré et noté au Journal (`synchro.champ_non_maitre_ignore`).

## Transport
- **Webhook** (les deux sens) : `POST` d'une enveloppe `{ evenementId, entite, operation, id, majLe, donnees }`.
  - `X-Timestamp` : secondes Unix, refusé à plus de 5 min.
  - `X-Signature` : `sha256=` + HMAC-SHA256(secret, `${timestamp}.${corps brut}`).
  - `X-Connecteur` (OpenBTP → Pointage) : id du connecteur Pointage.
  - Idempotent sur `evenementId`. Une mise à jour plus ancienne que la dernière appliquée (`majLe`) est ignorée.
- **Pointage reçoit** sur `POST /api/connecteurs/openbtp/webhook`.
- **OpenBTP reçoit** sur `POST {urlBase}/api/pointage-sync/webhook`.
- **Lecture (filet de sécurité)** : `GET {urlBase}/api/pointage-sync/{sous-traitants|ouvriers-internes|ouvriers|chantiers|affectations|commandes}?majDepuis=&apresId=&limite=`, avec `Authorization: Bearer <clé API>`. Tri par `(majLe, id)`, réponse `{ items, suivant }`.

## Côté Pointage
- **File sortante** (outbox) : l'événement est écrit dans la même transaction que la donnée (`SynchroEvenement`, sens `SORTANT`), puis envoyé toutes les 5 s, du plus ancien au plus récent.
  - Relances après 5 s, 1 min, 5 min, puis toutes les 30 min.
  - Au-delà de 24 h : `ERREUR` et alerte au Journal (`synchro.envoi_abandonne`).
- **Événements émis** : chantier créé depuis OpenBTP (pour qu'OpenBTP connaisse l'id Pointage), intervenant créé ou relié, pointage reçu (+ instantané des présents sur le chantier), changement de statut ou de validité ONSS d'un pointage.
- **Rattrapage** toutes les 5 min depuis le dernier curseur. **Resynchro complète** chaque nuit à 03:00, ou sur demande : ce qui n'existe plus dans OpenBTP est désactivé.
- **Écran Synchronisation** (API `/api/admin/synchro`) :
  - état du connecteur et compteurs par entité ;
  - bandeau d'alerte après 15 min sans échange réussi ;
  - événements en erreur, avec leur contenu et un bouton « relancer » ;
  - « tout resynchroniser » ;
  - journal des 7 derniers jours ;
  - configuration (URL, clé API, secret).
  - Les secrets sont chiffrés en base (`CONNECTEUR_ENCRYPTION_KEY`) et ne sont jamais renvoyés.

## Côté OpenBTP (à faire dans son dépôt)
Constats sur le code actuel d'OpenBTP :
- Il y a environ 80 écritures Prisma sur les tables concernées, plus du SQL brut sur `commande_soustraitant` et `soustraitant`.
- `soustraitant` et `Ouvrier` ont un `updatedAt` mis à jour à la main.
- `TaskSousTraitant` et `TaskOuvrierInterne` n'ont pas de date de modification et sont réécrits par deleteMany + createMany.

Choix proposés :
1. **Outbox par extension Prisma** (`$extends` dans `src/lib/prisma/client.ts`) sur `soustraitant`, `ouvrier`, `ouvrierInterne`, `chantier`, `task`, `commandeSousTraitant` : cela couvre toutes les écritures Prisma, y compris celles de l'agent MCP. Les quelques `$executeRaw` ciblés appellent l'émission à la main.
2. **Affectations** : l'id d'une affectation est `taskId:soustraitantId` ou `taskId:ouvrierInterneId`, avec `majLe = Task.updatedAt`. Les routes de planning touchent la tâche quand elles changent ses affectations. Les suppressions sont rattrapées par la resynchro de nuit (désactivation).
3. **Clé API dédiée en lecture seule** : `POINTAGE_SYNC_API_KEY_SHA256` (même principe que `OPENBTP_AGENT_KEYS`, refus si absente). Secret webhook : `POINTAGE_SYNC_WEBHOOK_SECRET`. Tout est coupé si `POINTAGE_SYNC_ENABLED` est différent de `1`.
4. Nouveaux champs : `pointageId` sur `Chantier`, `soustraitant`, `Ouvrier` et `OuvrierInterne`. Nouvelles tables `PresenceChantier` (instantané remplacé à chaque événement), `PointageResume` et `PointageSyncEvenement` (outbox et idempotence).
5. Blocs en lecture seule « Pointage » dans la page chantier (à côté de `RegistreDeclarations`) et dans la fiche sous-traitant (à côté de `RappelsCheckinSection`).
6. Envoi de la file sortante par une tâche `node-cron` toutes les minutes (`startPointageSync()` dans `cronScheduler.ts`), en plus d'un envoi immédiat après chaque écriture.

## Mise en place
1. Dans OpenBTP : générer la clé API et le secret (`openssl rand -hex 32`), mettre `POINTAGE_SYNC_ENABLED=1`, le hash SHA-256 de la clé, le secret et l'URL de Pointage dans le `.env`.
2. Dans Pointage, écran Synchronisation : URL d'OpenBTP, clé API (en clair), même secret webhook.
3. Reporter l'id du connecteur affiché par Pointage dans `POINTAGE_SYNC_CONNECTEUR_ID` d'OpenBTP.
4. Cliquer « tout resynchroniser » pour la reprise initiale.
