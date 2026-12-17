#!/usr/bin/env bash
# Crée docker/.env (production) avec des secrets neufs. Refuse d'écraser un .env existant.
set -euo pipefail
cd "$(dirname "$0")"
if [ -e .env ]; then
  echo "docker/.env existe déjà : rien n'est modifié (les clés en service ne doivent pas changer)." >&2
  exit 1
fi
umask 077
awk '
  BEGIN { srand() }
  {
    while (index($0, "__HEX32__")) { cmd = "openssl rand -hex 32"; cmd | getline v; close(cmd); sub(/__HEX32__/, v) }
    while (index($0, "__ALEATOIRE__")) { cmd = "openssl rand -base64 33 | tr -d \"/+=\\n\""; cmd | getline v; close(cmd); sub(/__ALEATOIRE__/, v) }
    print
  }' env.production.example > .env
echo "docker/.env créé (droits 600). Vérifie PUBLIC_URL, puis copie les clés dans ton gestionnaire de mots de passe."
