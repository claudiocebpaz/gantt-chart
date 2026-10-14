#!/bin/sh
# AGENTS §9: /src/features y /src/layout solo usan variables --app-*.
# Falla si aparece cualquier referencia a variables de SVAR (--wx-*) en esas carpetas.
set -eu

dirs="src/features src/layout"

if matches=$(grep -rn -- '--wx-' $dirs 2>/dev/null); then
  echo "ERROR: variables --wx-* de SVAR en src/features o src/layout (usá las --app-* de src/ui/theme.css):" >&2
  echo "$matches" >&2
  exit 1
fi

echo "OK: sin variables --wx-* en src/features ni src/layout."
