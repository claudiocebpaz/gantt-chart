---
name: gantt-chart-repo-cleanup
description: Deja GitHub y el checkout local en un main limpio. Mergea los PRs listos, borra ramas y worktrees ya mergeados, pone main al día y reporta lo que necesita al humano. Corre cada noche antes de /gantt-chart-docs-sync; también a mano.
argument-hint: "[--nightly] [--dry-run]"
disable-model-invocation: true
---

# /gantt-chart-repo-cleanup

Deja el repo en estado inicial para empezar a trabajar desde un `main` limpio, con todo lo terminado ya mergeado.
Las reglas de qué se mergea y qué se borra son de `scripts/repo-cleanup.mjs`, no tuyas: vos lo corrés y reportás.

Argumentos recibidos: `$ARGUMENTS`

- `--nightly`: corrida desatendida. Aplica directo, sin preguntas.
- `--dry-run`: solo muestra el plan. No cambia nada.
- Sin flags: corrida a mano. Primero muestra el plan y pide OK antes de aplicar.

## Reglas que no se negocian

- No mergeás, borrás, cerrás ni movés nada por tu cuenta: solo lo que hace el script. Si un ítem sale `HUMAN`, lo
  reportás tal cual; no lo "arreglás".
- No reinterpretás la salida ni cambiás los criterios. Si te parecen mal, lo decís; se cambian en el script, con tests.
- Nunca `push --force`, `worktree remove --force`, `git stash`, `reset --hard` ni `gh pr close`.

## 1. Correr el script

El script se lee de `origin/main`: el checkout puede estar desactualizado o en otra rama.

```bash
MAIN_REPO="$(cd "$(git rev-parse --path-format=absolute --git-common-dir)/.." && pwd)"
git -C "$MAIN_REPO" fetch origin --prune
git -C "$MAIN_REPO" show origin/main:scripts/repo-cleanup.mjs > "$SCRATCH/repo-cleanup.mjs"
node "$SCRATCH/repo-cleanup.mjs" --root "$MAIN_REPO"            # dry-run
node "$SCRATCH/repo-cleanup.mjs" --root "$MAIN_REPO" --apply    # aplica
```

`$SCRATCH` es tu scratchpad. Si te pasaron `MAIN_REPO` como ruta absoluta, usá esa.

- `--nightly`: corré directo con `--apply`.
- `--dry-run`: corré sin `--apply` y terminá.
- Sin flags: corré sin `--apply` y mostrá las líneas `DO` y `HUMAN`. Pedí OK. Con un sí, corré con `--apply`.

Exit 0: nada para el humano. Exit 1: hay ítems `HUMAN` (no es un error de la corrida). Exit 2: uso incorrecto o no
se pudo leer el repo; terminá con `repo-cleanup: error — <primera línea de stderr>`.

## 2. Qué hace el script (para explicarlo, no para repetirlo)

1. **PRs abiertos:** mergea (merge commit) los listos. Listo es todo esto junto: base `main`, no es borrador,
   `mergeStateStatus` `CLEAN`, checks en verde, sin etiqueta `cleanup:hold` y sin commits en las últimas 2 h. Además, si
   la rama tiene un worktree, que esté limpio. El PR de `docs-sync` no lo toca: es de `/gantt-chart-docs-sync`.
2. **Ramas remotas:** borra las mergeadas. Mergeada quiere decir que su punta está en `origin/main` o es la de un PR
   mergeado.
3. **Worktrees de `.claude/worktrees/`:** borra los limpios y mergeados. No toca los que tienen PR abierto, lock
   (`git worktree lock`) o actividad en las últimas 2 h. Tampoco el worktree desde el que corre.
4. **Ramas locales:** borra las mergeadas que no están en ningún worktree.
5. **`main`:** fast-forward a `origin/main`, solo si el checkout principal está en `main` y limpio.
6. **CI de `main`:** reporta si el último commit está en rojo.

## 3. Cierre

Mostrá las líneas `DONE` y `HUMAN` del script, agrupadas por paso. Terminá con **una línea**, que es lo que se ve en
la notificación de la tarea nocturna:

- `repo-cleanup: limpio (main @ <sha>, <k> PRs, <r> ramas remotas, <w> worktrees, <l> ramas locales)`
- `repo-cleanup: necesita revisión — <n> pendientes (<el primer HUMAN>)`
