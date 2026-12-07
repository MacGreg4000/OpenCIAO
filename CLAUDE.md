# Pointage chantier (CIAO)

Spécification : `docs/SPEC.md`. Décisions et glossaire : `docs/DECISIONS.md`. Avancer par lots (SPEC §17), attendre la validation après chaque lot.

- Monorepo npm workspaces : `apps/server` (Express 5 + Prisma + MariaDB), `apps/admin` (React + Vite + Tailwind), `apps/mobile` (Expo, lot 5), `packages/shared` (zod, constantes, i18n, design tokens).
- Modèles et champs Prisma en français (comme la spec) ; le reste du code en anglais ; interface en français.
- Toute requête métier est filtrée par `organisationId`.
- NISS : chiffré (AES-256-GCM), recherché par HMAC, masqué à l'écran, jamais dans les logs ni vers OpenBTP.
- Un `Pointage` n'est jamais modifié ni supprimé après création (hors champs de suivi ONSS / synchro).
- ONSS : toujours Simulation par défaut ; Production uniquement par activation explicite d'un admin.
- Tests : `docker compose -f docker/docker-compose.yml up -d pointage-db` puis `npm test`.
