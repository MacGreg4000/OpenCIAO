# Cahier des charges — « Pointage chantier » (Check in and out at work) — v2

**Client :** Secotech SRL (BCE 0537.822.042) — Grégory Maccio
**Projet :** solution **autonome** de pointage IN/OUT sur chantier : application mobile iPhone + Android, serveur et back-office propres, transmission au web service ONSS « Check in and out at work » (CIAO), **synchronisée automatiquement avec OpenBTP**
**Échéance légale :** obligation en vigueur le **1er avril 2027** — production au plus tard le **1er mars 2027** (un mois de rodage)
**Destinataire :** Claude Code (à placer à la racine du nouveau dépôt : `docs/SPEC.md`)

> v2 : la solution ne dépend plus d'OpenBTP pour fonctionner. Elle a sa propre base, son propre back-office et son propre serveur. OpenBTP est un **connecteur** : synchronisation automatique dans les deux sens. Si OpenBTP est arrêté, le pointage continue.

---

## 0. Instructions pour Claude Code

1. Lis ce document en entier avant de coder.
2. Nouveau dépôt **monorepo** `pointage/` (section 5). Une petite partie du travail se fait **dans le dépôt OpenBTP** (API de synchronisation + webhooks, section 7) : explore d'abord son schéma Prisma, ses routes, son authentification et son thème visuel.
3. Avance par **lots** (section 17). À la fin de chaque lot : tests verts, résumé court, et attends la validation avant le lot suivant.
4. Tout ce qui touche l'ONSS se fait d'abord en **environnement Simulation**. Jamais de Production sans activation explicite par un admin.
5. Conçois dès le départ pour **plusieurs entreprises** (multi-organisation), même si Secotech est la seule au début : la solution pourra être proposée à d'autres entreprises du bâtiment.
6. Langue du code : anglais. Interface : multilingue (section 10), français par défaut.

---

## 1. Contexte et objectif

À partir du 1er avril 2027, sur les chantiers de travaux immobiliers dont le montant total est ≥ 500 000 € HTVA, **chaque personne présente** (salarié, indépendant, intérimaire, étudiant, stagiaire, sous-traitant y compris étranger) doit enregistrer **elle-même**, **en temps réel**, **sur place** un **IN** à l'arrivée et un **OUT** au départ. L'employeur ne peut pas pointer à leur place, mais doit leur fournir le moyen d'enregistrement.

Contrainte clé : la majorité des sous-traitants de Secotech sont **étrangers**, sans itsme ni clé numérique belge. L'app ONSS officielle est inutilisable pour eux. Solution : **notre propre application**, qui transmet les pointages via le **web service REST CIAO** avec le certificat de l'entreprise.

**Objectif :** l'ouvrier arrive sur chantier → le téléphone détecte la zone → notification « Pointer IN » → un appui → pointage à l'ONSS en quelques secondes. Même chose au départ. L'entreprise voit tout en direct (back-office + OpenBTP) et peut exporter une preuve de conformité.

---

## 2. Périmètre

### Inclus
- Application mobile iOS + Android (un seul code).
- Serveur « Pointage » autonome : API mobile, client ONSS, files d'envoi, back-office web.
- **Connecteur OpenBTP** : synchronisation automatique bidirectionnelle.
- Exports de preuve (PDF + Excel).

### Exclus (v1)
- Déclaration de travaux / Catena (faite par le client). On stocke la **référence Catena** reçue.
- Calcul de paie / heures sous-traitants (v2, à partir des pointages).
- Pointage automatique sans action de l'ouvrier (exclu volontairement).
- Facturation / abonnement pour d'autres entreprises (le modèle de données le permet, pas l'interface).

---

## 3. Acteurs

| Acteur | Rôle |
|---|---|
| **Intervenant** | Toute personne qui pointe. Utilise l'app mobile. |
| **Administrateur** | Grégory et les administratifs Secotech. Back-office web. |
| **Responsable sous-traitant** (optionnel v1) | Reçoit par email un récapitulatif des pointages de ses équipes. |
| **OpenBTP** | Système de gestion de Secotech, synchronisé automatiquement. |
| **ONSS (CIAO)** | Reçoit les pointages via REST, renvoie un ID et un statut de validité. |

---

## 4. Règles ONSS à respecter

Source : manuel « Webservice REST presenceRegistration – Check in and out at work » v1.4 + OpenAPI 1.4.1 (socialsecurity.be). **Claude Code doit télécharger et lire l'OpenAPI 1.4.1** pour les chemins exacts, schémas et codes d'erreur. Ce qui suit est un résumé.

- **Accès :** identification de l'employeur, certificat, compte web service dans **Channel Management (Chaman)**, de type **REST**, avec l'autorisation « Check In And Out @ Work ». Authentification OAuth via ce certificat.
- **Environnements :** Simulation (`services-sim.socialsecurity.be`) et Production (`services.socialsecurity.be`). Production = prestations réelles uniquement.
- **Création :** `registerInBulk`, max 200 enregistrements par requête. Champs obligatoires :
  - `registrationDate` : ISO 8601 UTC avec `Z`
  - `ssin` : NISS ou BIS, 11 chiffres
  - `type` : `IN` ou `OUT`
  - `employer` : **exactement un** de `enterpriseNumber` (BCE belge) ou `foreignVatNumber` (employeur étranger)
  - `placeOfWork` : **exactement un** de `coordinates` (WGS84) ou `address` → on envoie **toujours les coordonnées GPS** du téléphone
  - `contractualRelationshipReference` : référence **Catena** (13 caractères)
- **Temps réel :** plus de **10 minutes** de retard = refusé (`CIAO_32`). Viser < 30 s.
- **Validité asynchrone :** `PENDING` → `VALIDATED` ou `FAILED` (enregistré mais avec remarques). 1re minute : interroger max toutes les 5 s. Recalcul ONSS des `FAILED` à J+1, J+7, J+30, J+90 : re-consulter à ces moments uniquement.
- **Lecture :** `GET /presenceRegistrations/{id}`. **Recherche :** `POST /presenceRegistrations/search`.
- **Pas de modification ni d'annulation** documentée. Correction à la source (Dimona, Limosa, Catena).
- **Remarques** à traduire en clair : `CAW_1/2` relation travailleur-entreprise · `CAW_3/5` qualité · `CAW_4/16` entreprise · `CAW_6–9`, `CIAO_33` **Limosa absente/inactive** · `CAW_10–12/17` Catena · `CAW_14` doublon · `CAW_15` NISS inconnu · `CIAO_21/22` deux IN / deux OUT · `CIAO_24` OUT sans IN · `CIAO_25`, `CIAO_35–38` localisation · `CIAO_32` délai dépassé.
- **Pauses :** pour le bâtiment, à confirmer par l'ONSS → paramètre « pauses obligatoires » (désactivé par défaut) qui affiche un bouton Pause (= OUT puis IN).

---

## 5. Architecture

```
                         ┌──────────────────────────── Serveur « Pointage » (autonome) ───────────────────────────┐
┌──────────────────┐     │  apps/server (API)        apps/admin (back-office web)       workers                   │
│ App mobile Expo  │◀──▶ │  - API mobile             - intervenants, chantiers          - envoi ONSS              │──▶ ONSS CIAO
│ iOS + Android    │     │  - API admin              - présences, anomalies, exports    - suivi validité ONSS     │    (Sim / Prod)
└──────────────────┘     │  - connecteurs            - synchro, paramètres              - synchro OpenBTP         │
                         │                    Base de données propre (MySQL)                                      │
                         └───────────────────────────────────────────┬─────────────────────────────────────────────┘
                                                                     │  webhooks signés + API de synchro (2 sens)
                                                                     ▼
                                                              ┌──────────────┐
                                                              │   OpenBTP    │
                                                              └──────────────┘
```

### Monorepo
```
pointage/
  apps/server     Node.js + TypeScript + Express + Prisma + MySQL (même stack qu'OpenBTP)
  apps/admin      React + Vite + TypeScript (back-office web)
  apps/mobile     Expo + React Native + TypeScript
  packages/shared types partagés, validation (zod), i18n, tokens de design
  docker/         docker-compose (server, admin, mysql), nginx exemple
  docs/
```

### Principes
- **Autonome :** le serveur fonctionne seul avec sa base. OpenBTP indisponible = le pointage continue sur les dernières données connues ; la synchro rattrape au retour.
- **Le certificat ONSS ne quitte jamais le serveur.**
- **Vie privée par conception :** le géorepérage tourne **sur le téléphone**. Aucune position envoyée en continu. Seule la position **au moment du pointage** est transmise.
- **Multi-organisation :** chaque donnée appartient à une `Organisation` (Secotech au départ), avec son propre certificat ONSS, ses paramètres et ses connecteurs.
- **Déploiement :** Docker Compose sur le VPS existant (à côté d'OpenBTP, derrière nginx, sous-domaine type `pointage.secotech.be`). Sauvegarde quotidienne de la base (dump chiffré, 30 jours).

### Stack mobile
Expo SDK récent, `expo-router`, `expo-location` (géorepérage + position précise), `expo-task-manager`, `expo-notifications`, `expo-secure-store`, `expo-local-authentication`, `expo-camera`, stockage local (SQLite) pour la file hors-ligne, `i18next`. Binaires via **EAS Build**.

---

## 6. Modèle de données (serveur Pointage — Prisma)

```prisma
model Organisation {
  id            String  @id @default(cuid())
  nom           String
  numeroBce     String
  parametres    Json      // heure rappel OUT, pauses, rayon par défaut, contact, versionMinimale…
  onssEnv       String  @default("SIMULATION") // SIMULATION | PRODUCTION
  // certificat ONSS : référence vers un fichier/secret hors base, jamais en clair
}

model UtilisateurAdmin {
  id             String @id @default(cuid())
  organisationId String
  email          String @unique
  motDePasseHash String
  totpSecret     String?   // 2FA obligatoire pour les rôles admin
  role           String    // ADMIN | PRESENCES | LECTURE
}

model Employeur {            // Secotech elle-même + chaque sous-traitant
  id                String  @id @default(cuid())
  organisationId    String
  raisonSociale     String
  type              String  // INTERNE | SOUS_TRAITANT_BE | SOUS_TRAITANT_ETRANGER
  numeroBce         String?
  numeroTvaEtranger String?
  pays              String?
  emailContact      String?
  langue            String  @default("fr")
  actif             Boolean @default(true)
  // synchro
  sourceExterne     String? // "openbtp"
  idExterne         String? // id OpenBTP
  majExterneLe      DateTime?
  @@unique([organisationId, sourceExterne, idExterne])
}

model Intervenant {
  id               String   @id @default(cuid())
  organisationId   String
  employeurId      String
  nom              String
  prenom           String
  nissChiffre      String   // NISS ou BIS, chiffré AES-256-GCM
  nissHash         String   // recherche / unicité
  qualite          String   // SALARIE | INDEPENDANT | INTERIMAIRE | STAGIAIRE | ETUDIANT
  limosaReference  String?
  limosaDebut      DateTime?
  limosaFin        DateTime?
  telephone        String?
  email            String?
  langue           String   @default("fr")
  actif            Boolean  @default(true)
  sourceExterne    String?
  idExterne        String?
  majExterneLe     DateTime?
  @@unique([organisationId, nissHash])
}

model Chantier {
  id               String   @id @default(cuid())
  organisationId   String
  nom              String
  client           String?
  adresse          String?
  statut           String   // PREPARATION | EN_COURS | TERMINE
  montantHtva      Decimal?
  ciaoActif        Boolean  @default(false)  // soumis à l'obligation
  envoiOnss        Boolean  @default(true)   // false = pointage interne seulement
  referenceCatena  String?  // 13 caractères
  numeroDeclaration String? // ancien n° déclaration de travaux, informatif
  geoLatitude      Float?
  geoLongitude     Float?
  geoRayonMetres   Int      @default(150)
  ciaoDebut        DateTime?
  ciaoFin          DateTime? // réception provisoire
  sourceExterne    String?
  idExterne        String?
  majExterneLe     DateTime?
}

model Autorisation {         // qui peut pointer où
  id             String @id @default(cuid())
  chantierId     String
  intervenantId  String?
  employeurId    String?   // autorise toute l'équipe d'un sous-traitant
  origine        String    // MANUELLE | PLANNING_OPENBTP | COMMANDE_OPENBTP
  debut          DateTime?
  fin            DateTime?
}

model Appareil { id String @id @default(cuid()); intervenantId String; plateforme String; modele String?; versionApp String?; jetonHash String @unique; pushToken String?; revoque Boolean @default(false); dernierContact DateTime?; createdAt DateTime @default(now()) }

model CodeActivation { id String @id @default(cuid()); intervenantId String; code String @unique; expireLe DateTime; utiliseLe DateTime? }

model Pointage {
  id                   String   @id @default(cuid())
  organisationId       String
  idLocal              String   @unique   // idempotence (généré par le téléphone)
  intervenantId        String
  chantierId           String
  appareilId           String
  type                 String   // IN | OUT
  horodatage           DateTime // heure réelle UTC
  recuServeurLe        DateTime @default(now())
  latitude             Float
  longitude            Float
  precisionMetres      Float
  distanceCentreMetres Float
  source               String   // NOTIFICATION | MANUEL | RAPPEL
  statut               String   // A_ENVOYER | ENVOYE | ERREUR_DEFINITIVE | HORS_DELAI | NON_TRANSMIS (chantier interne)
  onssId               String?
  onssValidite         String?  // PENDING | VALIDATED | FAILED
  onssRemarques        Json?
  onssErreurs          Json?
  tentatives           Int      @default(0)
  prochainControleOnss DateTime?
  synchroOpenbtpLe     DateTime? // poussé vers OpenBTP
}

model Journal { id String @id @default(cuid()); organisationId String; acteur String; action String; cible String?; details Json?; createdAt DateTime @default(now()) }

model Connecteur {           // un par organisation et par système externe
  id              String  @id @default(cuid())
  organisationId  String
  type            String  // "openbtp"
  urlBase         String
  cleApiChiffree  String
  secretWebhookChiffre String
  actif           Boolean @default(true)
  derniereSynchroComplete DateTime?
  curseurs        Json    // dernier updatedAt lu par entité
}

model SynchroEvenement {     // file sortante + trace entrante (outbox / inbox)
  id            String   @id @default(cuid())
  connecteurId  String
  sens          String   // ENTRANT | SORTANT
  entite        String   // chantier | employeur | intervenant | autorisation | pointage | presence
  idEntite      String
  operation     String   // UPSERT | DELETE
  payload       Json
  statut        String   // A_TRAITER | OK | ERREUR
  tentatives    Int      @default(0)
  erreur        String?
  createdAt     DateTime @default(now())
  traiteLe      DateTime?
}
```

Règles :
- **Un pointage n'est jamais supprimé ni modifié** après envoi.
- NISS chiffré au repos, masqué à l'écran (`85.07.30-***.**`), jamais dans les logs.

---

## 7. Synchronisation automatique avec OpenBTP

### 7.1 Qui est maître de quoi

| Donnée | Maître | Sens | Remarque |
|---|---|---|---|
| Chantiers (nom, client, adresse, statut, dates, montant, n° identification) | **OpenBTP** | OpenBTP → Pointage | |
| Champs pointage du chantier (ciaoActif, référence Catena, zone GPS, rayon, période) | **Pointage** | Pointage → OpenBTP | affichés dans la fiche chantier OpenBTP, modifiables seulement dans Pointage (lien direct) |
| Sous-traitants (raison sociale, BCE / TVA étrangère, pays, contact) | **OpenBTP** | OpenBTP → Pointage | deviennent des `Employeur` |
| Ouvriers internes Secotech | **OpenBTP** | OpenBTP → Pointage | deviennent des `Intervenant` |
| Ouvriers des sous-traitants (NISS/BIS, Limosa, langue, téléphone) | **Pointage** | Pointage → OpenBTP | OpenBTP reçoit nom, prénom, employeur, Limosa (dates), **jamais le NISS** |
| Planning / affectations, commandes sous-traitants | **OpenBTP** | OpenBTP → Pointage | génèrent des `Autorisation` (origine PLANNING / COMMANDE) |
| Pointages, présences en cours, anomalies | **Pointage** | Pointage → OpenBTP | OpenBTP affiche « qui est sur chantier » et l'historique |

Règle de conflit : **chaque champ n'a qu'un seul maître**. Une modification d'un champ non maître est ignorée et journalisée. Pas de fusion « dernier qui écrit gagne ».

### 7.2 Mécanisme
1. **Temps réel par webhooks (les deux sens).**
   - OpenBTP envoie un webhook à chaque création / modification / suppression d'une entité concernée : `POST https://pointage…/api/connecteurs/openbtp/webhook`.
   - Pointage envoie à OpenBTP chaque pointage, changement de présence, anomalie, et modification des champs pointage du chantier / des intervenants sous-traitants : `POST https://openbtp…/api/pointage-sync/webhook`.
   - Format : `{ evenementId, organisation, entite, operation, id, majLe, donnees }`.
   - Sécurité : signature **HMAC-SHA256** du corps dans l'en-tête `X-Signature` + horodatage `X-Timestamp` (refus si > 5 min), secret partagé par connecteur. HTTPS obligatoire.
   - **Idempotence :** `evenementId` unique ; un événement déjà traité est ignoré.
   - Envoi via **outbox** : l'événement est écrit en base dans la même transaction que la donnée, puis un worker l'envoie (relances 5 s → 1 min → 5 min → 30 min, jusqu'à 24 h, puis statut ERREUR + alerte).
2. **Rattrapage périodique (filet de sécurité).** Toutes les **5 minutes**, Pointage interroge OpenBTP : `GET /api/pointage-sync/{entite}?majDepuis=<curseur>` (pagination) et met à jour les curseurs. Rattrape tout webhook perdu.
3. **Resynchronisation complète** chaque nuit (03:00) + bouton « Tout resynchroniser » dans le back-office. Compare les identifiants des deux côtés, crée / met à jour / désactive (jamais de suppression physique : `actif = false`).
4. **Correspondance des identifiants :** côté Pointage via `sourceExterne` + `idExterne` ; côté OpenBTP, stocker l'id Pointage (`pointageId`) sur les entités concernées.
5. **Suppression côté OpenBTP** d'un chantier ou sous-traitant → désactivation côté Pointage (les pointages historiques restent).
6. **OpenBTP indisponible :** Pointage continue à fonctionner ; la file sortante grossit et se vide au retour. Bandeau d'alerte dans le back-office si plus de 15 min sans synchro réussie.

### 7.3 Travail à faire DANS le dépôt OpenBTP
- Champs : `pointageId` sur Chantier / SousTraitant / Ouvrier ; tables légères de lecture `PresenceChantier` et `PointageResume` (ou équivalent) alimentées par les webhooks entrants.
- Endpoints de lecture paginés `GET /api/pointage-sync/{chantiers|sous-traitants|ouvriers|affectations|commandes}?majDepuis=` (clé API dédiée, lecture seule).
- Endpoint `POST /api/pointage-sync/webhook` (réception, vérification HMAC, idempotence).
- Émission des webhooks sortants (outbox) sur les entités listées en 7.1.
- Dans la fiche chantier OpenBTP : bloc « Pointage » en lecture (obligation oui/non, référence Catena, présents maintenant, lien « Gérer dans Pointage »). Dans la fiche sous-traitant : liste de ses intervenants et alerte Limosa.
- Tout cela derrière un paramètre `POINTAGE_SYNC_ENABLED`.

### 7.4 Écran « Synchronisation » (back-office Pointage)
État de chaque connecteur, dernière synchro réussie par entité, événements en erreur (avec payload et bouton « Relancer »), bouton « Tout resynchroniser », journal des 7 derniers jours.

---

## 8. Application mobile — écrans et comportements

### 8.1 Activation (premier lancement)
1. Choix de la langue (drapeaux + nom dans la langue).
2. « Scanne le QR code reçu » → caméra, ou saisie d'un code à 8 caractères.
3. `POST /api/mobile/activation` → jeton d'appareil + profil.
4. Confirmation « Tu es bien **Ion Popescu**, société **XYZ SRL** ? ».
5. Code PIN à 4 chiffres + proposition Face ID / empreinte.
6. Explication des autorisations dans la langue choisie, illustrée : localisation « Toujours » (« pour te prévenir quand tu arrives sur un chantier ; ta position n'est envoyée qu'au moment où tu pointes »), notifications, et pour Android un guide pour désactiver l'optimisation de batterie (Samsung, Xiaomi, Huawei, Oppo…).
7. « Tout est prêt ✅ ».

### 8.2 Écran principal
- État en haut, très lisible : hors chantier / « Tu es sur **{chantier}** » / « Pointé IN depuis 07:32 ».
- **Bouton géant** (≥ 40 % de l'écran, utilisable avec des gants) : **POINTER IN** ou **POINTER OUT**.
- Bouton **Pause** si paramètre actif.
- Dernier pointage + statut (envoyé ✓ / en attente ⏳ / problème ⚠️).
- Plusieurs chantiers à portée → choix. Aucun → bouton désactivé + « Tu dois être sur le chantier » + distance au plus proche.

### 8.3 Pointage
- Biométrie (PIN en secours) — paramètre : à chaque pointage (défaut) ou une fois par jour.
- Position précise (≤ 50 m visé, timeout 15 s, accepter ≤ 100 m), contrôle zone (rayon + précision + 50 m).
- Envoi immédiat. Écran de succès plein écran avec l'heure en grand + vibration.
- Hors-ligne : file locale avec l'heure réelle, envoi au retour du réseau ; avertissement après 8 min sans réseau (« l'ONSS risque de refuser »).

### 8.4 Géorepérage et notifications
- Téléchargement de « mes chantiers » au lancement, au retour au premier plan, et au moins une fois par jour en arrière-plan.
- **Limite iOS : 20 zones** → surveiller les 18 plus proches + une zone de 5 km autour de la position actuelle qui déclenche le recalcul.
- **Entrée** → notification locale « 📍 Tu es arrivé sur **{chantier}**. Appuie pour pointer IN. » (ouvre directement la confirmation).
- **Sortie alors qu'IN** → « Tu quittes **{chantier}**. Appuie pour pointer OUT. »
- Anti-spam : max une notification par chantier et par sens toutes les 20 min ; ignorer une sortie de moins de 3 min.
- Rappels push serveur : IN sans OUT à l'heure paramétrée (défaut 17:30) ; IN ouvert > 14 h → alerte admin.
- **Les notifications ne pointent jamais seules.**

### 8.5 Autres écrans
Historique (30 jours, statut ONSS en clair) · Mes chantiers (adresse + itinéraire) · Réglages (langue, test autorisations, test notification, contact entreprise appel/WhatsApp, version, déconnexion avec PIN).

### 8.6 Robustesse
Timeouts + relances avec backoff · double horodatage téléphone/serveur (écart > 2 min → heure serveur + journal) · refus des positions simulées (Android `mocked`) · mise à jour forcée si `versionMinimale` > version installée.

---

## 9. API du serveur Pointage

### 9.1 API mobile — préfixe `/api/mobile`, `Authorization: Bearer <jeton d'appareil>`

| Méthode | Route | Rôle |
|---|---|---|
| POST | `/activation` | `{ code, plateforme, modele, versionApp, pushToken }` → `{ jeton, intervenant, parametres }` |
| GET | `/moi` | profil, état courant, paramètres, `versionMinimale` |
| GET | `/chantiers` | chantiers autorisés : id, nom, adresse, lat, lng, rayon |
| POST | `/pointages` | `{ idLocal, chantierId, type, horodatage, latitude, longitude, precision, source, positionSimulee }` — idempotent sur `idLocal` |
| GET | `/pointages?depuis=` | historique |
| PUT | `/push-token` | mise à jour du jeton push |

Chantiers autorisés = chantiers actifs pour le pointage **et** une `Autorisation` (intervenant ou son employeur ; manuelle, planning ou commande OpenBTP). Paramètre « tous les chantiers visibles par tous » (défaut **activé** au démarrage).

Contrôles serveur à la réception : jeton / appareil / intervenant valides · chantier actif, dans sa période, référence Catena présente (sinon enregistré en `ERREUR_DEFINITIVE` + alerte) · distance ≤ rayon + précision + 50 m (sinon 422) · séquence IN/OUT cohérente (pas deux IN, pas d'OUT sans IN dans les 24 h) · horodatage ≤ 10 min (sinon `HORS_DELAI`, transmis quand même + alerte) · Limosa expirée → transmis + alerte.

### 9.2 API admin — préfixe `/api/admin`, session + 2FA
CRUD organisations (super-admin), utilisateurs, employeurs, intervenants, chantiers, autorisations ; codes d'activation ; présences ; anomalies ; exports ; paramètres ; connecteurs et synchro.

### 9.3 API connecteurs — préfixe `/api/connecteurs/openbtp`
Réception des webhooks OpenBTP (section 7).

---

## 10. Langues

Mobile v1 : **français (défaut), néerlandais, anglais, roumain, portugais, polonais, espagnol, italien, bulgare, turc**. Textes très courts, icônes partout. Fichier `i18n/A_RELIRE.md` listant les traductions générées automatiquement. Back-office : français (structure i18n prête pour le néerlandais).

---

## 11. Client ONSS

- `onssCiaoClient` : jeton OAuth (cache), `registerInBulk`, `getById`, `search`. Environnement par organisation.
- **Worker d'envoi** (toutes les 5 s) : regroupe jusqu'à 200 `A_ENVOYER`.
  - `createdPresenceRegistration` → `onssId`, `ENVOYE`, `PENDING`.
  - `notCreatedPresenceRegistration` → erreurs stockées ; correction auto si format, sinon `ERREUR_DEFINITIVE` + alerte.
  - 5xx / réseau : relances (5 s, 15 s, 30 s, 60 s…) jusqu'à 9 min après l'horodatage réel, puis alerte.
  - 401/403 : alerte immédiate (certificat / droits).
- **Suivi de validité :** 60 s de suivi à 5 s d'intervalle, puis pour les `FAILED` contrôles à J+1, J+7, J+30, J+90.
- **Traduction des remarques** : table code → explication française + action conseillée (ex. `CAW_7` → « Limosa inactive pour cet ouvrier. Demander au sous-traitant de la renouveler. »).
- Chantier avec `envoiOnss = false` → pointage stocké `NON_TRANSMIS` (usage interne).
- **Simulation par défaut.** Bascule en Production : admin + confirmation + journal.

---

## 12. Back-office web (apps/admin)

1. **Présences en direct** : par chantier, qui est IN, depuis quand, employeur ; compteurs (présents, pointages du jour, anomalies) ; rafraîchissement 30 s.
2. **Intervenants** : liste filtrable (employeur, actif, Limosa expirant sous 15 jours, sans appareil) ; fiche avec NISS masqué, Limosa, appareils (révoquer), historique ; **QR d'activation** à imprimer / envoyer (email, WhatsApp, lien `…/activer/{code}` qui ouvre l'app ou les stores) ; **import CSV / Excel**.
3. **Employeurs / sous-traitants** : synchronisés depuis OpenBTP (champs OpenBTP en lecture seule, badge « OpenBTP »), plus employeurs créés à la main si besoin.
4. **Chantiers** : synchronisés depuis OpenBTP ; onglet Pointage : obligation oui/non, envoi ONSS oui/non, référence Catena (contrôle format), **carte** Leaflet + OpenStreetMap pour placer le centre et régler le rayon, période, autorisations, **QR du chantier** à afficher sur place.
5. **Anomalies** : `FAILED`, `ERREUR_DEFINITIVE`, `HORS_DELAI`, refus de zone répétés, IN sans OUT, Limosa expirées ; explication + action conseillée + « Marquer traité » avec commentaire.
6. **Exports** : par chantier et période (PDF « Registre des présences » + Excel) ; par sous-traitant et période ; récapitulatif hebdo automatique par email aux sous-traitants (optionnel).
7. **Synchronisation** : voir 7.4.
8. **Paramètres** : environnement ONSS, certificat (expiration + alerte J-30), rappel OUT, pauses, rayon par défaut, contact affiché dans l'app, version minimale, utilisateurs et rôles.

---

## 13. Design

- **Même identité visuelle que le nouveau style OpenBTP** pour le back-office et l'app : couleurs, typographie, rayons, icônes, composants. Claude Code extrait ces valeurs du dépôt OpenBTP (thème, variables CSS, config Tailwind) dans `packages/shared/design/tokens.ts`, source unique pour le web et le mobile.
- Mobile, contraintes chantier prioritaires : lisible en plein soleil (contraste AA minimum, AAA sur l'écran principal), modes clair / sombre automatiques, zones tactiles ≥ 56 px, bouton principal géant, gros chiffres pour les heures, icônes partout, retour haptique.
- Couleurs d'état constantes : neutre = hors chantier, accent = sur chantier, vert = IN en cours, orange = en attente d'envoi, rouge = problème.
- Icône d'app et écran de lancement aux couleurs Secotech / OpenBTP.

---

## 14. Sécurité et RGPD

- HTTPS partout. Jetons d'appareil aléatoires 256 bits, hashés côté serveur, `SecureStore` côté téléphone.
- Back-office : mots de passe hashés (argon2), **2FA TOTP obligatoire** pour ADMIN.
- Limitation de débit sur activation, pointages, login, webhooks.
- Codes d'activation à usage unique, 72 h.
- NISS chiffré, masqué, jamais dans les logs ni envoyé à OpenBTP.
- Pas de suivi de position continu ; positions uniquement avec les pointages.
- Conservation des pointages : paramètre (défaut 7 ans, à confirmer avec le secrétariat social).
- Écran « Vie privée » dans l'app (toutes langues) + document à faire signer aux sous-traitants (généré par le back-office, à annexer au contrat-cadre).
- Révocation d'appareil à distance.
- Secrets (certificat ONSS, clés de chiffrement, secrets webhook) hors dépôt, variables d'environnement / fichiers montés.

---

## 15. Distribution de l'app

- **iOS :** compte Apple Developer de Secotech ; **TestFlight** puis **distribution non listée** (Unlisted App Distribution) sur l'App Store. Préparer pour la revue : justification de la localisation « Toujours » (obligation légale belge), compte de démonstration, vidéo.
- **Android :** Google Play (test interne → production, non mise en avant) **et** APK signé téléchargeable depuis le back-office en secours.
- `eas.json` : profils `development`, `preview`, `production` ; URL serveur par profil. Mises à jour OTA (EAS Update).
- L'URL du serveur est fournie par le QR d'activation (prépare le multi-organisation : une seule app pour plusieurs entreprises).

---

## 16. Critères d'acceptation (extraits)

- Un ouvrier roumain sans itsme active l'app avec un QR, en roumain, en moins de 3 minutes.
- Notification d'arrivée en moins de 2 minutes (iPhone récent, Samsung, Xiaomi testés).
- Appui « Pointer IN » → « envoyé à l'ONSS » en moins de 30 s avec réseau.
- Pointage impossible au-delà de rayon + 150 m.
- Deux IN de suite impossibles.
- 5 min sans réseau : envoi automatique au retour avec l'heure réelle.
- **Un chantier créé dans OpenBTP apparaît dans Pointage en moins de 1 minute** ; un ouvrier pointé apparaît comme présent dans OpenBTP en moins de 1 minute.
- **OpenBTP arrêté 1 heure :** le pointage fonctionne normalement ; au redémarrage, tout est rattrapé sans doublon.
- Un webhook volontairement perdu est rattrapé par la synchro des 5 minutes.
- Anomalies ONSS affichées avec explication en français.
- Export PDF d'un mois de pointages d'un chantier en moins de 10 s.
- Aucune position envoyée au serveur en dehors des pointages.

---

## 17. Lots de réalisation

| Lot | Contenu | Livrable vérifiable |
|---|---|---|
| **1** | Monorepo, Docker Compose, modèle de données, auth admin + 2FA, API mobile (sans ONSS), tests | Pointage stocké en base via l'API |
| **2** | Client ONSS **Simulation** : OAuth, envoi, suivi de validité, workers, traduction des remarques | Pointage de test accepté par la Simulation ONSS |
| **3** | **Synchro OpenBTP** : endpoints + webhooks dans OpenBTP, connecteur côté Pointage, outbox, rattrapage 5 min, resynchro nuit, écran Synchronisation | Chantier / sous-traitant créé dans OpenBTP visible dans Pointage < 1 min ; test « OpenBTP arrêté » réussi |
| **4** | Back-office : intervenants + QR + import, chantiers + carte, autorisations, présences en direct | Création d'un intervenant et configuration d'un chantier de bout en bout |
| **5** | App mobile : activation, PIN/biométrie, écran principal, pointage, historique, file hors-ligne, langues | Pointage réel depuis un téléphone jusqu'à la Simulation ONSS |
| **6** | Géorepérage, notifications locales, rappels push, guide batterie Android | Test terrain iPhone + Android |
| **7** | Anomalies, exports PDF / Excel, récap sous-traitants, paramètres, journal ; blocs Pointage dans les fiches OpenBTP | Export PDF d'un chantier test ; présents visibles dans OpenBTP |
| **8** | Builds EAS, TestFlight, Play test interne, fiche App Store, guide utilisateur d'une page illustrée par langue | App installable par lien |
| **9** | Pilote sur 1 chantier avec 3-5 personnes (Simulation), corrections, bascule Production avant le 1er avril 2027 | Validation Grégory |

---

## 18. Points ouverts (ne bloquent pas le lot 1)

1. Pauses obligatoires pour le bâtiment ? (attendre la FAQ ONSS travaux immobiliers ; paramètre prévu).
2. Référence Catena : qui la transmet et comment (client par email ? lecture via le web service Catena en v2 ?).
3. Liste définitive des langues selon les équipes.
4. Durée de conservation des pointages.
5. Les sous-traitants voient-ils les pointages de leurs équipes (email ou portail) ?
6. Pointage interne aussi sur les chantiers < 500 000 € (suivi des heures, sans ONSS) ? (flag `envoiOnss` prévu).
7. Confirmation écrite de l'ONSS qu'aucun agrément n'est requis pour un système propre via le web service.
8. Nom de domaine du serveur (ex. `pointage.secotech.be`) et nom de l'app sur les stores.
