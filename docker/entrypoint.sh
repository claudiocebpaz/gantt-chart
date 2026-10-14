#!/bin/sh
# Entrypoint de la imagen de producción de Gantt PM.
#
# 1. Si están PB_SUPERUSER_EMAIL y PB_SUPERUSER_PASSWORD, crea o actualiza ese superuser.
# 2. Arranca PocketBase con las rutas fijas de la imagen y las migraciones sin automigrate.
#
# Cifrado de settings (--encryptionEnv=PB_ENCRYPTION_KEY), comportamiento verificado en PB v0.40.5:
#   - Con la clave definida, los settings (incluida la contraseña SMTP) se guardan cifrados con AES.
#   - Con la clave vacía, PocketBase los guarda en texto plano, sin error.
#   - Si los settings ya están cifrados y la clave falta o cambia, PocketBase no arranca
#     ("invalid settings db data or missing encryption key").
# Por eso: clave vacía => aviso; clave de largo distinto de 32 => error y no se arranca.
set -eu

PB_BIN=/pb/pocketbase
PB_DIR=/pb/pb_data
PB_MIGRATIONS=/pb/pb_migrations
PB_HOOKS=/pb/pb_hooks
PB_PUBLIC=/pb/pb_public

key="${PB_ENCRYPTION_KEY:-}"
if [ -z "$key" ]; then
  echo "AVISO: PB_ENCRYPTION_KEY está vacía; los settings de PocketBase se guardan sin cifrar." >&2
elif [ "${#key}" -ne 32 ]; then
  echo "ERROR: PB_ENCRYPTION_KEY tiene que tener exactamente 32 caracteres (tiene ${#key})." >&2
  exit 1
fi

if [ -n "${PB_SUPERUSER_EMAIL:-}" ] && [ -n "${PB_SUPERUSER_PASSWORD:-}" ]; then
  "$PB_BIN" superuser upsert "$PB_SUPERUSER_EMAIL" "$PB_SUPERUSER_PASSWORD" \
    --dir "$PB_DIR" \
    --migrationsDir "$PB_MIGRATIONS" \
    --hooksDir "$PB_HOOKS" \
    --encryptionEnv=PB_ENCRYPTION_KEY
fi

# --indexFallback queda en su default (true): las rutas de la SPA sin archivo sirven index.html.
exec "$PB_BIN" serve \
  --http 0.0.0.0:8090 \
  --dir "$PB_DIR" \
  --migrationsDir "$PB_MIGRATIONS" \
  --hooksDir "$PB_HOOKS" \
  --publicDir "$PB_PUBLIC" \
  --automigrate=false \
  --encryptionEnv=PB_ENCRYPTION_KEY \
  "$@"
