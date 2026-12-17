#!/usr/bin/env bash
# Daily encrypted dump of the Pointage database (SPEC §5): AES-256 (openssl, PBKDF2), kept BACKUP_JOURS days.
# Runs in the pointage-backup container. Restore: see docs/DEPLOIEMENT.md, « Restaurer une sauvegarde ».
#   BACKUP_PASSPHRASE  required (keep it OUTSIDE the NAS too: without it the dumps are useless)
#   BACKUP_HEURE       HH:MM, Brussels time (default 02:30)
#   BACKUP_JOURS       retention in days (default 30)
#   BACKUP_MAINTENANT=1  one dump right away, then exit (test)
set -euo pipefail

: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE manquant}"
HEURE="${BACKUP_HEURE:-02:30}"
JOURS="${BACKUP_JOURS:-30}"
DIR=/backups

sauvegarder() {
  local nom="pointage-$(date +%Y%m%d-%H%M%S).sql.gz.enc"
  local tmp="$DIR/.${nom}.part"
  # --single-transaction: consistent snapshot without locking (InnoDB).
  mariadb-dump -h pointage-db -u pointage -p"$DB_PASSWORD" --single-transaction --routines --triggers --hex-blob pointage \
    | gzip -9 \
    | openssl enc -aes-256-cbc -salt -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -out "$tmp"
  mv "$tmp" "$DIR/$nom"
  find "$DIR" -maxdepth 1 -name 'pointage-*.sql.gz.enc' -mtime +"$JOURS" -delete
  echo "$(date -Is) sauvegarde OK : $nom ($(du -h "$DIR/$nom" | cut -f1))"
}

if [ "${BACKUP_MAINTENANT:-0}" = "1" ]; then
  sauvegarder
  exit 0
fi

echo "$(date -Is) sauvegarde quotidienne à $HEURE (Europe/Brussels), conservation $JOURS jours"
while true; do
  maintenant=$(date +%s)
  cible=$(date -d "today $HEURE" +%s)
  [ "$cible" -le "$maintenant" ] && cible=$(date -d "tomorrow $HEURE" +%s)
  sleep $((cible - maintenant))
  sauvegarder || echo "$(date -Is) ÉCHEC de la sauvegarde" >&2
done
