# Connecter Pointage à l'ONSS (Check in and out at work)

Les documents officiels sont dans `docs/onss/` :
- l'OpenAPI 1.4.1 ;
- le manuel v1.4 du 18/08/2026.

La doc REST générale est sur https://www.rest-documentation.socialsecurity.be/.

> **Toujours en Simulation d'abord.** La Production ne doit contenir que des prestations réellement effectuées. La bascule se fait depuis le back-office (rôle ADMIN, confirmation saisie « PRODUCTION »), et elle est journalisée.

## 1. Pré-requis côté Secotech (à faire par un gestionnaire d'accès)
1. **Être identifié comme employeur** sur le portail de la sécurité sociale. C'est déjà le cas pour Secotech.
2. **Ouvrir Chaman** (Channel Management, sur le portail, rôle « gestionnaire d'accès »).
3. **Créer un compte web service** :
   - Type : **REST**.
   - Nom : par exemple « Pointage Secotech ».
   - Permission sécurisée : cocher **« Check In And Out @ Work »**.
   - Certificat : voir l'étape 2 ci-dessous.
4. **Noter le Client ID** généré par Chaman.

Chaman et OAuth utilisent l'environnement de Production, aussi bien pour la Simulation que pour la Production du web service. Il n'y a donc qu'un seul compte.

## 2. Générer la clé et le certificat (auto-signé)
Sur le NAS ou sur un poste de confiance :
```bash
mkdir -p docker/secrets/onss && cd docker/secrets/onss
openssl req -x509 -newkey rsa:2048 -sha256 -days 730 -nodes \
  -keyout secotech-ciao.pem -out secotech-ciao.crt \
  -subj "/CN=Pointage Secotech/O=Secotech SRL/C=BE" \
  -addext "keyUsage=critical,digitalSignature" -addext "basicConstraints=critical,CA:FALSE"
chmod 600 secotech-ciao.pem
```
- Chaman exige : RSA 2048 (ou plus), SHA-256 et l'usage « Digital Signature ». Un certificat auto-signé est accepté.
- `secotech-ciao.crt` est le certificat **public** : c'est lui qu'on charge dans Chaman (étape 1.3).
- `secotech-ciao.pem` est la clé **privée**. Elle ne quitte jamais le serveur : ni dans git, ni dans la base, ni par email.
- Pour le développement local, mettre les fichiers dans `apps/server/secrets/onss/` (dossier exclu de git).

## 3. Relier l'organisation à ce compte
En développement :
```bash
npm run onss:configure -w @pointage/server -- --client-id <CLIENT_ID> --key secotech-ciao.pem --cert secrets/onss/secotech-ciao.crt
```
Dans le conteneur, la clé est montée en `/run/secrets/onss` :
```bash
docker compose -f docker/docker-compose.yml exec pointage-server node dist/scripts/onss-configure.js --client-id <CLIENT_ID> --key secotech-ciao.pem --cert /run/secrets/onss/secotech-ciao.crt
```
La date d'expiration du certificat est enregistrée. Une alerte apparaît à J-30 (lot 7).

## 4. Tester en Simulation (livrable du lot 2)
1. Vérifier l'accès OAuth :
   ```bash
   npm run onss:test -w @pointage/server -- --token-only
   ```
2. Créer un pointage de test : seed, activation, puis `POST /api/mobile/pointages` (voir le README / la vérification du lot 1).
3. L'envoyer et suivre sa validité pendant 70 s :
   ```bash
   npm run onss:test -w @pointage/server
   ```
   Arrêter d'abord le serveur s'il tourne : ses workers envoient eux-mêmes toutes les 5 s, et les deux enverraient le même pointage (remarque CAW_14 « doublon »).
   Le pointage doit avoir moins de 10 min : au-delà, l'ONSS le refuse (`registration-date.time-limit-exceeded`).
   Le script affiche l'id ONSS, la validité (`PENDING` → `VALIDATED` / `FAILED`) et les remarques traduites. Avec des données de démo, des remarques sont attendues (NISS inconnu, Catena de test…). Ce qui compte, c'est que l'ONSS **accepte** l'enregistrement et renvoie un id.

En fonctionnement normal, les workers du serveur font tout cela automatiquement, toutes les 5 s.

## Fonctionnement (résumé)
- **Envoi** : `registerInBulk`, au maximum 200 par requête, du plus ancien au plus récent.
  - Statuts envoyés : `A_ENVOYER` et `HORS_DELAI`.
  - Contenu : NISS, type `in`/`out`, employeur de l'ouvrier (BCE, ou TVA étrangère), coordonnées GPS du téléphone, référence Catena, `customReference` = id du pointage.
- **Refus par l'ONSS** (`notCreatedPresenceRegistration`) : le pointage passe en `ERREUR_DEFINITIVE`, avec une alerte au Journal.
- **Erreur 400 sur le lot** : les éléments fautifs sont repérés grâce aux `issues` et refusés. Les autres sont renvoyés.
- **Réseau / 5xx** : relances après 5 s, 15 s, 30 s, puis toutes les 60 s. Au-delà de 9 min après l'heure réelle, une alerte, puis une relance toutes les 5 min.
- **401 / 403** : un nouveau jeton est demandé une fois. Si le refus persiste : alerte « accès ONSS refusé » (au plus une toutes les 15 min). Les pointages restent en file.
- **Validité** :
  - toutes les 5 s pendant 1 min ;
  - si toujours `PENDING` : toutes les 5 min pendant 1 h, puis à J+1 ;
  - si `FAILED` : un contrôle à J+1, J+7, J+30 et J+90 (12:00 UTC, après le batch de nuit de l'ONSS).
- **Libellés officiels** des remarques (`/refData/remarks`) : rafraîchis chaque jour. Les explications et actions conseillées en français sont dans `apps/server/src/onss/remarques.ts`.

## Premier test réel (17/12/2026, Simulation)
- Compte Chaman `<client-id-chaman>`, certificat auto-signé RSA 2048 : jeton OAuth obtenu.
- `/refData/remarks` : 34 codes chargés.
- Une référence Catena inventée (`TESTCATENA001`) est **refusée** à l'envoi (`contractual-relationship-reference`) : l'ONSS vérifie la référence, pas seulement son format.
- Avec la référence d'exemple du manuel (`1Y1003SQ5VSSZ`) : enregistrement **créé** (id 812446), puis validité `FAILED` avec les remarques attendues pour des données de test : CAW_1 (pas de Dimona pour ce NISS), CAW_10 (déclaration Catena inexistante), CAW_14 (doublon, envoi en double script + serveur).
- Avec un vrai ouvrier interne (Dimona en cours) et une vraie référence Catena de Secotech (`1Y1-003SQ5V-SS-Z`) : enregistrement créé (id 811648), validité `FAILED` avec **CAW_10 seulement** (« DDT inconnu »). Le NISS, la Dimona et le lien avec Secotech sont donc reconnus.
- À éclaircir : la Simulation connaît-elle les déclarations Catena réelles ? Revoir la validité à J+1 (contrôle automatique), puis poser la question à l'ONSS si CAW_10 persiste.

## À confirmer lors du premier test réel
- Le format exact de la réponse `registerInBulk` : l'OpenAPI indique `{ items: [...] }`, l'exemple du manuel montre un tableau nu. Le client accepte les deux.
- La version 2.0.0 de l'API, citée par le manuel v1.4 (champ `activitySector`), n'est pas publiée en OpenAPI sur le portail (seulement 1.4.1). Le champ est en lecture seule : aucun impact sur l'envoi.
- La lecture (`getById`) des pointages des ouvriers de sous-traitants avec le certificat de Secotech. Le manuel dit que c'est possible pour la « chaîne de sous-traitance » liée par Catena.
