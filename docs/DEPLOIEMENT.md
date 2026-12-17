# Mettre Pointage en service sur le NAS

Cible : NAS Synology (DSM 7.2 ou plus récent, Container Manager), à côté d'OpenBTP. Une seule adresse publique en HTTPS, par exemple `https://pointage.secotech.synology.me`. Elle sert :
- le back-office ;
- l'API des téléphones ;
- les liens d'activation `https://pointage.secotech.synology.me/activer/CODE`.

```
Internet ──443──► reverse proxy DSM (certificat Let's Encrypt)
                     └─► 127.0.0.1:8090  pointage-admin (nginx : back-office + /api + /.well-known)
                                            └─► pointage-server:4000 (API, workers ONSS, synchro OpenBTP)
                                                   └─► pointage-db (MariaDB 10.11, volume Docker)
                  pointage-backup : dump chiffré tous les jours à 02:30, conservé 30 jours
```

Aucun port de conteneur n'est ouvert sur le réseau : tout est lié à `127.0.0.1` et ne passe que par le reverse proxy.

## 1. Avant de commencer (à faire une fois)

1. **DNS** : rien à faire. `pointage.secotech.synology.me` est un sous-domaine du DDNS Synology `secotech.synology.me`, qui suit déjà l'IP publique du bureau.
2. **Box internet** : rediriger le port **443** (et le **80**, pour le renouvellement Let's Encrypt) vers le NAS. C'est sans doute déjà fait pour OpenBTP.
3. **Certificat** : vérifier dans DSM › Panneau de configuration › Sécurité › Certificat que le certificat de `secotech.synology.me` couvre aussi `*.secotech.synology.me` (joker), et l'attribuer au proxy inversé `pointage.secotech.synology.me`. Sinon, ajouter un certificat Let's Encrypt pour ce nom.
4. **Gestionnaire de mots de passe** : y prévoir une fiche « Pointage – clés serveur ». Les clés de l'étape 3 y seront copiées.
   > **Une clé perdue ne se récupère pas.** Sans `NISS_ENCRYPTION_KEY`, les NISS deviennent illisibles. Sans `BACKUP_PASSPHRASE`, les sauvegardes sont inutilisables.

## 2. Copier le code sur le NAS

En SSH sur le NAS (DSM › Terminal & SNMP › activer SSH) :
```bash
sudo mkdir -p /volume1/docker/pointage && cd /volume1/docker/pointage
git clone <adresse du dépôt> .        # ou copier le dossier BTP-CIAO
```

## 3. Créer la configuration et les secrets

```bash
cd /volume1/docker/pointage
docker/generer-env.sh                 # crée docker/.env (droits 600), refuse d'écraser un .env existant
vi docker/.env                        # vérifier PUBLIC_URL et ADMIN_ORIGIN (l'adresse HTTPS publique)
```
- **Copier ensuite dans le gestionnaire de mots de passe :** `NISS_ENCRYPTION_KEY`, `NISS_HASH_KEY`, `TOTP_ENCRYPTION_KEY`, `CONNECTEUR_ENCRYPTION_KEY`, `DB_PASSWORD`, `DB_ROOT_PASSWORD` et `BACKUP_PASSPHRASE`.
- **Ne jamais changer ces clés une fois en service.**

Clés ONSS : générer la clé et le certificat dans `docker/secrets/onss/` comme décrit dans `docs/ONSS_SETUP.md` §2.

## 4. Démarrer

```bash
mkdir -p docker/backups                # Synology ne crée pas les dossiers montés
docker compose -f docker/docker-compose.yml up -d --build
docker compose -f docker/docker-compose.yml ps        # les 4 services « running », server « healthy »
```
Au démarrage, le serveur applique lui-même les migrations de base de données.

## 5. Reverse proxy DSM

DSM › Panneau de configuration › Portail de connexion › Avancé › **Proxy inversé** › Créer :

| | Protocole | Nom d'hôte | Port |
|---|---|---|---|
| Source | HTTPS | `pointage.secotech.synology.me` | 443 |
| Destination | HTTP | `localhost` | 8090 |

- Cocher **HSTS**.
- Dans « En-tête personnalisé », ajouter `X-Forwarded-Proto` = `https`. Les autres en-têtes, DSM les envoie déjà.
- Dans Sécurité › Certificat › Paramètres, associer le certificat Let's Encrypt à cette entrée.

Vérifier depuis un téléphone en 4G (hors du wifi du bureau) :
```
https://pointage.secotech.synology.me/api/health      →  {"ok":true}
https://pointage.secotech.synology.me/                →  écran de connexion du back-office
```

## 6. Premier administrateur

```bash
docker compose -f docker/docker-compose.yml exec pointage-server \
  node dist/scripts/create-admin.js --email gregory@secotech.be --nom "Grégory" --role SUPER_ADMIN
```
- Le script demande le mot de passe ; il ne s'affiche pas à l'écran.
- À la première connexion, le back-office impose l'enrôlement 2FA : scanner le QR code avec une app d'authentification.
- Les autres comptes se créent ensuite depuis le back-office, page Paramètres › Utilisateurs.

## 7. Brancher l'ONSS et OpenBTP

- **ONSS** : suivre `docs/ONSS_SETUP.md` §3 et suivants (commande `onss-configure` dans le conteneur). Rester en **Simulation** jusqu'à la validation complète.
- **OpenBTP** : suivre `docs/POINTAGE_SYNC.md` dans le dépôt OpenBTP (branche `feat/pointage-sync`). Puis, dans le back-office Pointage, ouvrir Synchronisation et lancer « Resynchroniser tout ».

## 8. Sauvegardes

- Un fichier par nuit dans `docker/backups/` : `pointage-AAAAMMJJ-HHMMSS.sql.gz.enc`, chiffré en AES-256. Les fichiers de plus de 30 jours sont supprimés.
- **Copier ce dossier hors du NAS** avec Hyper Backup, vers C2 ou un disque externe. Une sauvegarde qui reste sur le même NAS ne protège pas d'une panne du NAS.
- Vérifier qu'elle tourne : `docker compose -f docker/docker-compose.yml logs pointage-backup` affiche `sauvegarde OK` chaque nuit.
- Faire une sauvegarde tout de suite (avant une mise à jour, par exemple) :
  ```bash
  docker compose -f docker/docker-compose.yml run --rm -e BACKUP_MAINTENANT=1 pointage-backup
  ```

### Restaurer une sauvegarde
```bash
cd /volume1/docker/pointage && set -a && . docker/.env && set +a
docker compose -f docker/docker-compose.yml stop pointage-server
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE \
  -in docker/backups/pointage-AAAAMMJJ-HHMMSS.sql.gz.enc | gunzip \
  | docker compose -f docker/docker-compose.yml exec -T pointage-db mariadb -u root -p"$DB_ROOT_PASSWORD" pointage
docker compose -f docker/docker-compose.yml start pointage-server
```
**S'exercer à restaurer une fois** sur une copie, avant le pilote. Une sauvegarde jamais restaurée n'est pas une sauvegarde.

## 9. Mettre à jour

```bash
cd /volume1/docker/pointage
docker compose -f docker/docker-compose.yml run --rm -e BACKUP_MAINTENANT=1 pointage-backup   # filet de sécurité
git pull
docker compose -f docker/docker-compose.yml up -d --build
```
Les téléphones n'ont rien à faire, sauf si une version minimale de l'app est imposée : Paramètres › Pointage › « Version minimale ».

## 10. Liens d'activation qui ouvrent l'app

Une fois les apps créées sur l'App Store et le Play Store (voir `docs/PUBLICATION.md`), ajouter dans `docker/.env` :
```
APPLE_TEAM_ID=XXXXXXXXXX                 # developer.apple.com › Membership
ANDROID_CERT_SHA256=AA:BB:…:FF           # Play Console › Intégrité de l'app › Signature d'app (SHA-256)
```
Puis lancer `docker compose -f docker/docker-compose.yml up -d`.

À vérifier : `https://pointage.secotech.synology.me/.well-known/apple-app-site-association` et `https://pointage.secotech.synology.me/.well-known/assetlinks.json` répondent. Tant que ces deux valeurs ne sont pas remplies, le lien d'activation ouvre une page web qui affiche le code à saisir dans l'app ; ça fonctionne aussi.

## Dépannage

| Symptôme | Où regarder |
|---|---|
| Le back-office ne s'ouvre pas | `docker compose … ps`, puis la règle de proxy inversé DSM, puis le certificat |
| « Invalid environment configuration » au démarrage | `docker compose … logs pointage-server` : la variable fautive est nommée |
| Les téléphones n'arrivent pas à se connecter | tester `/api/health` en 4G ; vérifier la redirection du port 443 sur la box |
| Pointages qui restent « À envoyer » | back-office › Anomalies ; `docker compose … logs pointage-server` (envois ONSS) |
| OpenBTP ne voit pas les présences | Pointage › Synchronisation (erreurs d'envoi) ; journal d'OpenBTP (`[pointage-sync]`) |
