---
name: gantt-chart-docs-sync
description: Sincroniza toda la documentación del repo (README de vidriera en inglés y docs técnicas en español) con el estado real del código, regenera docs/estado.md, abre un PR y lo auto-mergea si pasa el gate. Corre cada noche; también a mano.
argument-hint: "[--nightly] [--full] [--dry-run]"
disable-model-invocation: true
---

# /gantt-chart-docs-sync

Pone la documentación al día con lo que realmente hay en `main`. Sos el **orquestador**: delegás la escritura en
subagentes, escribís vos `docs/estado.md`, y un verificador que no escribió nada revisa todo antes del gate.

Argumentos recibidos: `$ARGUMENTS`

- `--nightly`: corrida desatendida. Sin preguntas; ante cualquier duda, `needs-human` y seguir.
- `--full`: corre aunque el paso 0 diga que no hace falta, y audita todos los documentos completos, no solo lo que tocó
  el delta.
- `--dry-run`: hace todo menos commit, push y PR. Muestra el diff y el informe.
- Sin flags: corrida manual. Igual que `--nightly`, pero podés preguntar al humano si algo lo amerita.

Lo primero es el paso 0: si no hace falta correr, la corrida termina ahí, sin leer nada más. Si hace falta, antes del
paso 1 leé `AGENTS.md`, [`references/doc-map.md`](references/doc-map.md) y [`allowlist.txt`](allowlist.txt). Las
reglas de AGENTS mandan sobre esta skill.

## Reglas que no se negocian

- Solo se editan rutas de `allowlist.txt`. Todo lo demás es solo lectura.
- Cada afirmación que se escribe tiene evidencia en el código, un commit o un PR. Si no se puede verificar, no se escribe.
- Nada de v2 presentado como hecho. Nada inventado: ni features, ni comandos, ni variables, ni criterios de retiro.
- `AGENTS.md`, `docs/decisiones.md` y `docs/plan-v1.md` no se tocan. Si están desfasados, es un hallazgo `needs-human`.
- Nunca se commitea en `main`. Todo pasa por la rama `docs-sync` y su PR.
- Nunca se debilita ni se saltea el gate.

## 0. ¿Hace falta correr?

Antes de cualquier otra cosa, lanzá el subagente `docs-sync-precheck` (Haiku, solo lectura) con `MAIN_REPO` (la raíz
del repo: `$(cd "$(git rev-parse --path-format=absolute --git-common-dir)/.." && pwd)`, o la ruta absoluta que te
hayan pasado) y tu scratchpad. Corre `scripts/docs-sync-needed.sh` leído de `origin/main` y devuelve una línea:

- `SKIP …`: desde la última sincronización (`docs/.sync-state.json`) no cambió ningún archivo fuera del allowlist. Si
  no es `--full`, terminá acá con `docs-sync: sin cambios desde <sha>` (el sha corto que nombra la línea). Sin
  worktree, sin subagentes, sin PR.
- `NEEDED …`: seguí con el paso 1. Usá el motivo en el informe.
- `ERROR …`: con `--nightly`, terminá con `docs-sync: no se pudo verificar si hacía falta — <error>`; a mano, avisá y
  preguntá.

La decisión la toma el script, no el modelo: no la reinterpretes.

## 1. Preparar el checkout

Todo se hace en un worktree propio, para no tocar el checkout de nadie:

```bash
git fetch origin --prune
MAIN_REPO="$(cd "$(git rev-parse --path-format=absolute --git-common-dir)/.." && pwd)"
ROOT="$MAIN_REPO/.claude/worktrees/docs-sync"
git -C "$MAIN_REPO" worktree remove --force "$ROOT" 2>/dev/null || true
git -C "$MAIN_REPO" worktree add -B docs-sync "$ROOT" origin/main
BASE="$(git -C "$ROOT" rev-parse origin/main)"
TODAY="$(date +%F)"
```

Desde acá, **todas** las rutas son absolutas bajo `$ROOT`, también las que les pasás a los subagentes. Guardá los
archivos intermedios (`delta.md`, `docs-check.json`, `findings.json`) en tu scratchpad, no en el repo.

Dos situaciones conocidas:

- **Los subagentes no aparecen** (la sesión arrancó fuera del repo, o antes de que existieran): lanzá `general-purpose`
  con el `model:` que declara cada definición en `$ROOT/.claude/agents/<nombre>.md`, y pedile que la lea y la siga al
  pie de la letra, además del brief.
- **La herramienta de edición se niega a escribir en `$ROOT`** (pasa si la sesión corre en otro worktree): escribí con
  Bash dentro de `$ROOT`. Nunca fuera de `$ROOT` ni del scratchpad.

## 2. Delta

1. Leé `$ROOT/docs/.sync-state.json`. Si no existe, la corrida es `--full` y no hay sha anterior.
2. `git -C "$ROOT" log --format='%h %ad %s' --date=short <lastSyncedCommit>..origin/main`.
   Ignorá los commits cuyo diff toca solo rutas del allowlist (son sincronizaciones anteriores o retoques de docs).
3. Si no queda ningún commit y no es `--full`, el paso 0 no debería haber dado `NEEDED`: terminá con
   `docs-sync: sin cambios desde <sha>` y sin PR.
4. Juntá en `delta.md`:
   - commits con `git show --stat`;
   - PRs mergeados en ese rango: `gh pr list --state merged --base main --search "merged:>=<fecha del sha anterior>" --json number,title,body,mergedAt,files`;
   - secciones nuevas de `docs/decisiones.md` (`git diff <sha anterior>..origin/main -- docs/decisiones.md`).
5. Si hay un PR abierto de la rama `docs-sync` (`gh pr list --head docs-sync --state open`), leé sus comentarios: si
   el humano pidió algo, sumalo al brief. Esta corrida lo va a reemplazar entero (force-push).

## 3. Chequeo mecánico

```bash
node "$ROOT/scripts/docs-check.mjs" --root "$ROOT" --json > docs-check.json
```

Si el script no existe todavía, anotalo como `needs-human` ("falta scripts/docs-check.mjs") y seguí: el gate no va a
pasar, pero la corrida igual deja el PR para revisar.

## 4. Escritura en paralelo

Lanzá **en el mismo mensaje** los dos escritores con la herramienta Agent:

- `subagent_type: docs-tech-writer`
- `subagent_type: docs-product-writer`

Cada brief es autocontenido e incluye:

- `ROOT` absoluto y el modo (`delta` o `full`);
- el contenido de `delta.md`;
- los hallazgos de `docs-check.json` que caen en sus documentos (según el dueño en `doc-map.md`);
- los pedidos del humano en el PR abierto, si hay;
- que los archivos que no son suyos no los toca, aunque los vea mal: los reporta.

Cada uno devuelve: **hecho** (documento → cambio → evidencia) / **needs-human** / **avisos**.

## 5. `docs/estado.md` y estado de sincronización

Mientras tanto, o después, escribí vos `$ROOT/docs/estado.md` siguiendo
[`references/estado-template.md`](references/estado-template.md):

- Fases del plan: cruzá `docs/plan-v1.md` con los merges de `git log --merges` y los commits `merge: fase …`.
- Después del plan: PRs mergeados (`gh pr list --state merged --limit 100`) que no son fases.
- Decisiones: cada entrada de `docs/decisiones.md` contrastada con el código (`grep`, lectura). Las que no podés ubicar
  rápido, marcalas "en duda" antes que "vigente".
- Decisiones sin registrar: en los PRs y commits del delta, cambios de criterio (un default, una regla, una convención
  nueva) que no tienen entrada en `decisiones.md`.
- Pendientes: `grep -rn "TODO\|FIXME" core src pb_migrations scripts docker`, los `needs-human` de los escritores, los
  warnings `stale-assets` de `docs-check`.

Después actualizá `$ROOT/docs/.sync-state.json` con `{ "lastSyncedCommit": "<BASE>", "date": "<TODAY>" }`.

## 6. Verificación independiente

Cuando terminaron los escritores, lanzá `subagent_type: docs-verifier` con `ROOT`, `BASE` y el resumen de lo que dice
cada escritor que hizo. Devuelve `aprobado` o una lista de **objeciones** (archivo, afirmación, por qué es falsa o no
verificable) y de `needs-human`.

Si hay objeciones: mandale cada una al escritor dueño (SendMessage al mismo agente, para que conserve el contexto) para
que corrija o retire la afirmación, y volvé a verificar **una sola vez**. Lo que siga objetado después de esa vuelta se
revierte (`git -C "$ROOT" checkout origin/main -- <archivo>` si el archivo entero es dudoso, o se retira la frase) y pasa a
`needs-human`.

## 7. Gate

Escribí `findings.json` con todos los `needs-human` juntos:

```json
{ "needsHuman": [ { "file": "AGENTS.md", "message": "§8.5 lista react-grid 2.7.6 y package.json tiene 2.7.7" } ] }
```

Y corré:

```bash
"$ROOT/scripts/docs-sync-gate.sh" --root "$ROOT" --base "$BASE" --findings findings.json
```

Exit 0 = puede auto-mergear. Exit 1 = queda para revisión (la salida dice por qué; va al informe). El gate es la única
autoridad: no lo reinterpretes.

Si `git -C "$ROOT" status --porcelain` está vacío (no cambió nada), terminá con "Documentación al día", sin PR.

## 8. Commit, PR y merge

Con `--dry-run`: mostrá `git -C "$ROOT" diff --stat`, el informe y el resultado del gate, y terminá.

Si no:

```bash
git -C "$ROOT" add -A
git -C "$ROOT" commit -m "docs: sincronización $TODAY" -m "<resumen de 3-6 líneas>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git -C "$ROOT" push --force-with-lease origin docs-sync
```

Cuerpo del PR según [`references/report-template.md`](references/report-template.md), en un archivo del scratchpad.

- Si ya hay un PR abierto de `docs-sync`: `gh pr edit <n> --title … --body-file …`.
- Si no: `gh pr create --base main --head docs-sync --title "docs: sincronización $TODAY" --body-file … --label docs-sync`.
- Las etiquetas se crean si no existen: `gh label create docs-sync --color 0e8a16 --force` y
  `gh label create docs-sync:needs-human --color d93f0b --force`.

Según el gate:

- **Pasó:** `gh pr edit <n> --remove-label docs-sync:needs-human`, después `gh pr checks <n> --watch --fail-fast`
  (corré esto en segundo plano si tu entorno corta comandos largos). CI verde → `gh pr merge <n> --squash --delete-branch`.
  CI rojo → etiqueta `docs-sync:needs-human` y un comentario con el check que falló.
- **No pasó:** `gh pr edit <n> --add-label docs-sync:needs-human`. No se mergea.

## 9. Cierre

Terminá con **una línea** (es lo que se ve en la notificación de la tarea nocturna):

- `docs-sync: sin cambios desde <sha>`
- `docs-sync: PR #N mergeado (<k> documentos)`
- `docs-sync: PR #N necesita revisión — <motivo principal>`

Si mergeó, `git -C "$MAIN_REPO" worktree remove --force "$ROOT"`.
