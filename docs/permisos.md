# Matriz de permisos

Versión legible de lo que verifica `tests/integration/permissions.matrix.test.ts`. Las dos tienen que decir lo mismo:
la matriz sale de la especificación (`docs/plan-v1.md`, "Contratos compartidos", y `docs/decisiones.md`, Fase 2a),
no de las rules.

## Actores

| Actor | Quién es |
|---|---|
| **admin** | `role = admin`. Ve y edita todo; no hace falta que sea miembro de un proyecto. |
| **member** | Usuario con `role = member` que es miembro del proyecto en cuestión. |
| **nonMember** | Usuario autenticado que no es miembro de ese proyecto (es miembro de otro). |
| **anon** | Sin autenticar. |
| **deshabilitado** | `disabled = true` con un token todavía vigente (admin o member). **No puede nada**: se comporta como un anónimo en todas las operaciones. |

## Códigos cuando una rule no se cumple

| Operación | Respuesta |
|---|---|
| list | `200` con la lista vacía (o sin los registros ajenos) |
| view | `404` |
| create | `400` |
| update | `404` |
| delete (con rule que no se cumple) | `404` |
| rule `null` (nadie, salvo el superuser) | `403`, también para el anónimo |

Leyenda de las tablas: **sí** = la operación pasa. **404/400/403** = código del rechazo. **solo suyo** = ve solo los
registros que le corresponden; el resto no aparece en la lista.

## users

| Operación | admin | member | nonMember | anon | deshabilitado |
|---|---|---|---|---|---|
| list | sí (todos) | sí (todos) | sí (todos) | vacía | vacía |
| view | sí | sí | sí | 404 | 404 |
| create | sí | 400 | 400 | 400 | 400 |
| update a otro usuario | sí | 404 | 404 | 404 | 404 |
| delete | sí | 404 | 404 | 404 | 404 |

Reglas y casos borde:
- **update propio:** cualquier usuario no deshabilitado se edita a sí mismo, **sin cambiar `role` ni `disabled`** (404 si
  los cambia). Reenviar el mismo valor no cuenta como cambio. El admin puede cambiar `role` y `disabled` de cualquiera,
  incluido él.
- **emails:** el admin ve el email de todos (`manageRule`); los demás ven solo el suyo. El campo no viene en la respuesta
  de los ajenos.
- **login:** un deshabilitado no puede autenticarse (`403`), ni refrescar un token vigente (`403`). Un token emitido antes
  de la desactivación sigue siendo válido para PocketBase, pero las rules de todas las colecciones lo frenan.
- **signup cerrado:** nadie crea usuarios salvo el admin.

## projects

| Operación | admin | member | nonMember | anon | deshabilitado |
|---|---|---|---|---|---|
| list | todos | solo suyo (sus proyectos) | solo suyo (sus proyectos) | vacía | vacía |
| view | sí | sí (suyo) | 404 | 404 | 404 |
| create | sí | 400 | 400 | 400 | 400 |
| update | sí | 404 | 404 | 404 | 404 |
| delete | sí | 404 | 404 | 404 | 404 |

Un member no ve los proyectos ajenos. Crear, editar y borrar proyectos es solo del admin.

## tasks

| Operación | admin | member | nonMember | anon | deshabilitado |
|---|---|---|---|---|---|
| list | todas | solo las de sus proyectos | solo las de sus proyectos (no las de este) | vacía | vacía |
| view | sí | sí | 404 | 404 | 404 |
| create | sí | sí | 400 | 400 | 400 |
| update | sí | sí | 404 | 404 | 404 |
| delete | 403 | 403 | 403 | 403 | 403 |

Casos borde:
- **create:** `version = 0` (omitida también vale 0; otro valor → 400) y `parent` del mismo proyecto (400 si no).
- **update:** la `version` enviada tiene que ser **mayor** que la actual. Igual, menor o ausente → 404. No se puede
  cambiar `project` (404) ni pasar `parent` a una tarea de otro proyecto (404).
- **delete:** nadie. El borrado es lógico (`deleted = true`, que es un update con versión).

## links

| Operación | admin | member | nonMember | anon | deshabilitado |
|---|---|---|---|---|---|
| list | todos | los de sus proyectos | vacía (no es miembro de ningún proyecto con links) | vacía | vacía |
| view | sí | sí | 404 | 404 | 404 |
| create | sí | sí | 400 | 400 | 400 |
| update | sí | sí | 404 | 404 | 404 |
| delete | 403 | 403 | 403 | 403 | 403 |

Casos borde:
- **create:** `version = 0` (otro valor → 400), `source` y `target` del mismo proyecto que el link (400 si no), y no en
  un proyecto ajeno. El índice único `source + target` impide duplicarlo (400).
- **update:** `version` mayor que la actual; no cambia `project`, `source` ni `target` (404).
- **delete:** nadie (borrado lógico).

## changesets

| Operación | admin | member | nonMember | anon | deshabilitado |
|---|---|---|---|---|---|
| list | todos | los de sus proyectos | vacía | vacía | vacía |
| view | sí | sí | 404 | 404 | 404 |
| create | sí | sí | 400 | 400 | 400 |
| update | 403 | 403 | 403 | 403 | 403 |
| delete | 403 | 403 | 403 | 403 | 403 |

Casos borde:
- **create:** `user` igual al autenticado (a nombre de otro, o vacío → 400; vale también para el admin) y `reverts`, si
  viene, de un changeset del **mismo proyecto** (400 si no). No se crea en un proyecto ajeno.
- **update y delete:** nadie, tampoco dentro de un batch. El log es append-only.

## Otras reglas de infraestructura que cubren los tests

| Tema | Archivo de test |
|---|---|
| Rate limit de login, de pedido de reset y general (429) | `tests/integration/rate-limit.test.ts` |
| Reset de contraseña por mail (Mailpit), token de 24 h | `tests/integration/password-reset.test.ts` |
| Backups: solo el superuser; `BACKUPS_CRON` y `BACKUPS_MAX_KEEP` aplicados | `tests/integration/backups.test.ts` |
| Avatar y thumbs `100x100` y `40x40` | `tests/integration/avatar.test.ts` |
| Seed | `tests/integration/seed.test.ts` |

## Cómo actualizar esta matriz

AGENTS.md §15 pide la matriz actualizada en todo cambio que toque permisos. Cuando cambia una API rule:

1. Cambiá primero la **especificación** (`docs/plan-v1.md` y, si es una decisión, `docs/decisiones.md`).
2. Actualizá la celda en `tests/integration/permissions.matrix.test.ts` (el objeto `expected` de la operación; los dos
   deshabilitados comparten la celda) y, si es un caso borde, el `describe` correspondiente.
3. Actualizá la tabla de esta página para que diga lo mismo.
4. Recién entonces cambiá la rule en una **migración nueva** (las ya commiteadas no se editan).

La persona que cambia las rules no escribe la matriz: la escribe quien parte de la especificación. Si el test falla
porque la rule no cumple la spec, se corrige la rule; no se relaja el test.
