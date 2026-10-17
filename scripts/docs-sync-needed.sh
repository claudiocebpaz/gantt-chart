#!/bin/sh
# Paso 0 de /gantt-chart-docs-sync: ¿hace falta sincronizar?
# Determinístico y de solo lectura. No usa el working tree: lee todo del ref (por defecto origin/main),
# así sirve aunque el checkout esté desactualizado o en otra rama. Uso:
#   scripts/docs-sync-needed.sh --root <repo> [--ref <ref>]
# Imprime una sola línea y sale con 0:
#   NEEDED <motivo>   hay que correr la sincronización
#   SKIP <motivo>     no cambió nada fuera de la documentación desde la última sincronización
# Exit 2: uso incorrecto o ref inexistente.
# Hace falta si: no hay docs/.sync-state.json, su commit no está en el historial del ref, o algún archivo
# fuera de allowlist.txt cambió entre ese commit y el ref.
set -eu

root=""
ref="origin/main"
while [ $# -gt 0 ]; do
  case "$1" in
    --root) root="$2"; shift 2 ;;
    --ref) ref="$2"; shift 2 ;;
    *) echo "uso: $0 --root <repo> [--ref <ref>]" >&2; exit 2 ;;
  esac
done
if [ -z "$root" ]; then
  echo "uso: $0 --root <repo> [--ref <ref>]" >&2
  exit 2
fi
if ! head=$(git -C "$root" rev-parse --verify --quiet "$ref^{commit}"); then
  echo "ERROR: no existe el ref $ref" >&2
  exit 2
fi
short=$(git -C "$root" rev-parse --short "$head")

state=$(git -C "$root" show "$ref:docs/.sync-state.json" 2>/dev/null || true)
last=$(printf '%s' "$state" | sed -n 's/.*"lastSyncedCommit"[[:space:]]*:[[:space:]]*"\([0-9a-f]\{7,40\}\)".*/\1/p' | head -n 1)
if [ -z "$last" ]; then
  echo "NEEDED sin docs/.sync-state.json en $ref ($short): primera sincronización"
  exit 0
fi
if ! git -C "$root" merge-base --is-ancestor "$last" "$head" 2>/dev/null; then
  echo "NEEDED la última sincronización ($last) no está en el historial de $ref ($short)"
  exit 0
fi

allowlist=$(git -C "$root" show "$ref:.claude/skills/gantt-chart-docs-sync/allowlist.txt" 2>/dev/null || true)
changed=$(git -C "$root" diff --name-only "$last" "$head" --)
relevant=0
first=""
for f in $changed; do
  ok=0
  for pattern in $(printf '%s\n' "$allowlist" | grep -v '^[[:space:]]*#' | grep -v '^[[:space:]]*$'); do
    # shellcheck disable=SC2254 # el patrón es intencionalmente un glob
    case "$f" in $pattern) ok=1; break ;; esac
  done
  if [ "$ok" -eq 0 ]; then
    relevant=$((relevant + 1))
    [ -n "$first" ] || first="$f"
  fi
done

lastshort=$(git -C "$root" rev-parse --short "$last")
commits=$(git -C "$root" rev-list --count "$last..$head")
if [ "$relevant" -gt 0 ]; then
  echo "NEEDED $relevant archivos fuera de la documentación cambiaron en $commits commits desde $lastshort (por ejemplo $first)"
else
  echo "SKIP sin cambios fuera de la documentación desde $lastshort ($commits commits, $ref @ $short)"
fi
