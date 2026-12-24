#!/usr/bin/env bash
# Sauvegarde logique de la base. Usage : DIRECT_URL=postgresql://... ./scripts/backup.sh [dossier]
# Avec Neon, activez aussi la restauration à un instant donné (point-in-time recovery) dans la console : cette sauvegarde est un filet de plus, hors fournisseur.
set -euo pipefail
: "${DIRECT_URL:?DIRECT_URL doit être défini (connexion directe, sans pooler)}"
dir="${1:-./backups}"; mkdir -p "$dir"; umask 077
f="$dir/kiffevent-$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump --format=custom --no-owner --no-privileges "$DIRECT_URL" -f "$f"
echo "Sauvegarde écrite : $f ($(du -h "$f" | cut -f1)). Chiffrez-la avant de la stocker hors de votre machine."
# Restauration d'essai (à faire régulièrement sur une base VIDE) : pg_restore --no-owner -d "$TEST_URL" "$f"
