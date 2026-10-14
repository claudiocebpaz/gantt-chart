#!/bin/sh
# Restaura un backup de PocketBase en el directorio de datos (el volumen de producción).
#
# Lo ejecuta `make restore` en un contenedor descartable de la imagen de producción, con el
# volumen pb_data montado y el backup en /restore/backup.zip. PocketBase tiene que estar PARADO.
# Es el procedimiento de docs/operacion.md ("Restaurar un backup"), automatizado:
#
#   1. Valida que el zip sea un backup de PocketBase (tiene data.db).
#   2. Guarda el estado actual en pb_data/backups/pre-restore-AAAAMMDD-HHMMSS.tar.gz
#      (todo pb_data menos la carpeta backups, con PocketBase parado: copia consistente).
#   3. Vacía pb_data, salvo la carpeta backups.
#   4. Extrae el zip en pb_data.
#
# Si algo falla después del paso 3, vuelve a poner el estado guardado en el paso 2.
# Es idempotente: se puede repetir con el mismo backup.
#
# Variables (para pruebas en el host; en el contenedor valen los defaults):
#   PB_DATA_DIR  directorio de datos          (default /pb/pb_data)
#   RESTORE_ZIP  zip del backup               (default /restore/backup.zip)
set -eu

data="${PB_DATA_DIR:-/pb/pb_data}"
zip="${RESTORE_ZIP:-/restore/backup.zip}"
stamp="$(date -u +%Y%m%d-%H%M%S)"
saved="$data/backups/pre-restore-$stamp.tar.gz"

[ -f "$zip" ] || { echo "ERROR: no existe el backup $zip" >&2; exit 1; }
[ -d "$data" ] || { echo "ERROR: no existe el directorio de datos $data" >&2; exit 1; }

# 1. Validar el zip.
if ! unzip -l "$zip" 2> /dev/null | grep -q ' data\.db$'; then
  echo "ERROR: $zip no parece un backup de PocketBase (no contiene data.db)." >&2
  exit 1
fi

# 2. Guardar el estado actual (si hay algo para guardar).
mkdir -p "$data/backups"
has_state=0
if [ -n "$(find "$data" -mindepth 1 -maxdepth 1 ! -name backups 2> /dev/null | head -n 1)" ]; then
  has_state=1
  tar -czf "$saved" -C "$data" --exclude=./backups .
  echo "Estado actual guardado en: $saved"
fi

wipe() {
  find "$data" -mindepth 1 -maxdepth 1 ! -name backups -exec rm -rf {} +
}

rollback() {
  echo "ERROR: falló el restore; devolviendo el estado anterior." >&2
  wipe
  if [ "$has_state" -eq 1 ]; then tar -xzf "$saved" -C "$data"; fi
  exit 1
}

# 3 y 4. Vaciar y extraer.
wipe
trap rollback EXIT
unzip -q -o "$zip" -d "$data"
[ -s "$data/data.db" ] || exit 1
trap - EXIT

echo "Restore completo desde $(basename "$zip")."
