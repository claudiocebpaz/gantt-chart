#!/bin/sh
# Gate de /gantt-chart-docs-sync: decide si el PR de documentación se puede auto-mergear.
# Determinístico, sin LLM. Uso:
#   scripts/docs-sync-gate.sh --root <repo> --base <sha|ref> --findings <findings.json>
# Exit 0: pasa (auto-merge). Exit 1: no pasa (queda para revisión). Exit 2: uso incorrecto.
# Chequea, en este orden y reportando todo:
#   1. el diff contra --base (incluidos archivos sin trackear) toca solo rutas de allowlist.txt;
#   2. scripts/docs-check.mjs --json no reporta errores;
#   3. findings.json no tiene hallazgos needsHuman.
# El CI del PR lo espera la skill después del gate (gh pr checks --watch).
set -eu

root=""
base=""
findings=""
while [ $# -gt 0 ]; do
  case "$1" in
    --root) root="$2"; shift 2 ;;
    --base) base="$2"; shift 2 ;;
    --findings) findings="$2"; shift 2 ;;
    *) echo "uso: $0 --root <repo> --base <ref> --findings <archivo.json>" >&2; exit 2 ;;
  esac
done
if [ -z "$root" ] || [ -z "$base" ] || [ -z "$findings" ]; then
  echo "uso: $0 --root <repo> --base <ref> --findings <archivo.json>" >&2
  exit 2
fi

allowlist="$root/.claude/skills/gantt-chart-docs-sync/allowlist.txt"
fail=0

# 1. Rutas tocadas contra el allowlist.
if [ ! -f "$allowlist" ]; then
  echo "FALLA allowlist: no existe $allowlist"
  fail=1
else
  changed=$(
    {
      git -C "$root" diff --name-only "$base" --
      git -C "$root" ls-files --others --exclude-standard
    } | sort -u
  )
  outside=""
  for f in $changed; do
    ok=0
    while IFS= read -r pattern || [ -n "$pattern" ]; do
      case "$pattern" in ''|'#'*) continue ;; esac
      # shellcheck disable=SC2254 # el patrón es intencionalmente un glob
      case "$f" in $pattern) ok=1; break ;; esac
    done < "$allowlist"
    [ "$ok" -eq 1 ] || outside="$outside $f"
  done
  if [ -n "$outside" ]; then
    echo "FALLA allowlist: rutas fuera del allowlist:$outside"
    fail=1
  else
    echo "OK allowlist: $(printf '%s\n' "$changed" | grep -c . || true) archivos, todos permitidos"
  fi
fi

# 2. Chequeo mecánico.
check="$root/scripts/docs-check.mjs"
if [ ! -f "$check" ]; then
  echo "FALLA docs-check: no existe scripts/docs-check.mjs"
  fail=1
else
  out=$(node "$check" --root "$root" --json 2>/dev/null) && code=0 || code=$?
  errors=$(printf '%s' "$out" | node -e '
    let s = "";
    process.stdin.on("data", (d) => (s += d)).on("end", () => {
      try { console.log(JSON.parse(s).errors.length); } catch { console.log("invalid"); }
    });')
  if [ "$errors" = "invalid" ]; then
    echo "FALLA docs-check: salida JSON inválida (exit $code)"
    fail=1
  elif [ "$errors" -gt 0 ] || [ "$code" -ne 0 ]; then
    echo "FALLA docs-check: $errors errores (exit $code)"
    fail=1
  else
    echo "OK docs-check: sin errores"
  fi
fi

# 3. Hallazgos que necesitan al humano.
if [ ! -f "$findings" ]; then
  echo "FALLA needs-human: no existe $findings"
  fail=1
else
  pending=$(node -e '
    try {
      const f = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
      console.log(Array.isArray(f.needsHuman) ? f.needsHuman.length : "invalid");
    } catch { console.log("invalid"); }' "$findings")
  if [ "$pending" = "invalid" ]; then
    echo "FALLA needs-human: $findings no tiene un array needsHuman válido"
    fail=1
  elif [ "$pending" -gt 0 ]; then
    echo "FALLA needs-human: $pending hallazgos para el humano"
    fail=1
  else
    echo "OK needs-human: ninguno"
  fi
fi

if [ "$fail" -eq 0 ]; then
  echo "GATE: pasa (auto-merge)"
else
  echo "GATE: no pasa (queda para revisión)"
fi
exit "$fail"
