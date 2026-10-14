#!/bin/sh
# Backup inmediato de PocketBase contra la propia instancia (POST /api/backups).
#
# Corre DENTRO del contenedor de producción (`make backup-now` lo ejecuta con `compose exec app`):
# la imagen trae curl y jq, y el contenedor ya tiene PB_SUPERUSER_EMAIL y PB_SUPERUSER_PASSWORD
# del .env. El backup queda en /pb/pb_data/backups, dentro del volumen de datos.
#
# Nombre: gantt-pm-manual-AAAAMMDD-HHMMSS.zip (UTC). Lista los backups al terminar.
set -eu

base="${PB_BACKUP_URL:-http://127.0.0.1:8090}"
email="${PB_SUPERUSER_EMAIL:-}"
password="${PB_SUPERUSER_PASSWORD:-}"
if [ -z "$email" ] || [ -z "$password" ]; then
  echo "ERROR: faltan PB_SUPERUSER_EMAIL y PB_SUPERUSER_PASSWORD en el entorno del contenedor." >&2
  exit 1
fi

token="$(jq -n --arg identity "$email" --arg password "$password" '{identity: $identity, password: $password}' \
  | curl -fsS -X POST "$base/api/collections/_superusers/auth-with-password" \
      -H 'Content-Type: application/json' --data @- \
  | jq -r '.token')"
if [ -z "$token" ] || [ "$token" = "null" ]; then
  echo "ERROR: no se pudo autenticar como superuser." >&2
  exit 1
fi

name="gantt-pm-manual-$(date -u +%Y%m%d-%H%M%S).zip"
jq -n --arg name "$name" '{name: $name}' \
  | curl -fsS -X POST "$base/api/backups" -H "Authorization: $token" \
      -H 'Content-Type: application/json' --data @- > /dev/null
echo "Backup creado: $name"

echo "Backups existentes:"
curl -fsS "$base/api/backups" -H "Authorization: $token" \
  | jq -r '.[] | "  \(.key)  \(.size) bytes  \(.modified)"'
