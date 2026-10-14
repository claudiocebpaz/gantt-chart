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

# APP_ENV: production (default, estricto), development o test. Solo compose.dev.yml pone
# development, porque su .env sale de .env.example; en producción docker/compose.yml lo fuerza.
# En development se aceptan los placeholders de .env.example; en cualquier otro valor, no.
APP_ENV="${APP_ENV:-production}"
case "$APP_ENV" in
  production|development|test) ;;
  *) echo "ERROR: APP_ENV tiene que ser production, development o test (es \"$APP_ENV\")." >&2; exit 1 ;;
esac

# Placeholders de .env.example: no pueden llegar a un entorno que no sea de desarrollo.
PLACEHOLDER_PASSWORD="cambiar-esta-clave"
PLACEHOLDER_KEY="cambiar-por-32-caracteres-xxxxxx"

key="${PB_ENCRYPTION_KEY:-}"
pass="${PB_SUPERUSER_PASSWORD:-}"
if [ "$APP_ENV" != "development" ]; then
  if [ "$key" = "$PLACEHOLDER_KEY" ]; then
    echo "ERROR: PB_ENCRYPTION_KEY es el valor de ejemplo de .env.example (está publicado en el repo). Generá una: openssl rand -hex 16" >&2
    exit 1
  fi
  if [ -n "$pass" ] && { [ "$pass" = "$PLACEHOLDER_PASSWORD" ] || [ "${#pass}" -lt 12 ]; }; then
    echo "ERROR: PB_SUPERUSER_PASSWORD es el valor de ejemplo de .env.example o tiene menos de 12 caracteres. Definí una contraseña propia de 12 o más." >&2
    exit 1
  fi
fi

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
