# Mapa de la documentación

Qué documento hay, de dónde sale su verdad, quién lo mantiene y qué se le puede tocar. Si un documento no está acá,
`/gantt-chart-docs-sync` no lo edita.

Dueños: **tech** = `docs-tech-writer` (Sonnet) · **product** = `docs-product-writer` (Opus) · **orq** = el orquestador
de la skill (Opus).

## Editables (están en `allowlist.txt`)

| Documento | Idioma | Dueño | Fuente de verdad | Qué se mantiene |
|---|---|---|---|---|
| `README.md` | inglés | product | código, `Makefile`, `docker/`, `package.json`, PRs mergeados, `docs/v2-backlog.md` | Vidriera pública: features, arquitectura, quick start, testing, deploy, estructura, roadmap, índice de docs, badges de versión. Tono y formato actuales (ver abajo). |
| `docs/ui-ux.md` | español | product | `src/ui`, `src/layout`, `src/features`, `src/gantt`, `src/ui/theme.css` | Spec de UI/UX: que cada pantalla, estado y microcopy descripto exista así en el código, y que lo nuevo esté descripto. No se rediseña nada: se documenta lo que hay. |
| `docs/operacion.md` | español | tech | `Makefile`, `docker/`, `.env.example`, `pb_hooks/`, `scripts/` | Deploy, primer arranque, settings, backups, restore, proxy, logs. Comandos y variables reales. |
| `docs/permisos.md` | español | tech | `pb_migrations/` (API rules), `tests/integration` | Matriz de permisos igual a las rules vigentes (la última migración que toca cada colección). |
| `docs/v2-backlog.md` | español | tech | `docs/decisiones.md`, PRs, AGENTS §5 | Solo **agregar** filas para pedidos de v2 que aparecen en decisiones o PRs y faltan. Nunca borrar ni marcar como hecho algo que no esté en el código. |
| `SVAR_SURFACE.md` | español | tech | imports y usos de `@svar-ui/*` en `src/gantt` y `src/ui`, `package.json` | Que todo lo que se usa de SVAR esté listado, y que no queden usos que ya no existen. |
| `EXTENSIONS.md` | español | tech | `src/gantt`, `src/ui`, `src/gantt/overrides.css`, `patches/` | Que cada extensión registrada siga existiendo en esos archivos, y que las nuevas tengan entrada. Una extensión nueva **sin criterio de retiro** → `needs-human` (no se inventa el criterio). |
| `core/README.md`, `core/sync/README.md` | español | tech | `core/domain`, `core/sync` (exports públicos) | API pública: funciones, tipos y firmas reales. |
| `src/*/README.md` | español | tech | el código de esa carpeta | Inventario y API de cada capa (`src/ui/README.md` es el inventario de la migración a antd, AGENTS §9). |
| `docs/estado.md` | español | orq | todo lo anterior + `git log` + `gh pr list` + `docs/decisiones.md` + `docs/plan-v1.md` | Tablero vivo del proyecto. Se regenera entero cada corrida (ver `estado-template.md`). |
| `docs/.sync-state.json` | — | orq | — | `{ "lastSyncedCommit": "<sha de origin/main al empezar>", "date": "AAAA-MM-DD" }`. |

## Solo lectura (nunca se editan; si están desfasados → `needs-human`)

| Documento | Por qué |
|---|---|
| `AGENTS.md`, `CLAUDE.md` | Reglamento del proyecto. Un cambio de criterio lo confirma el humano (AGENTS §13). Lo factual desfasado (p. ej. versiones de §8.5) también se reporta, no se corrige. |
| `docs/decisiones.md` | Log histórico con fecha. No se reescribe. Las decisiones faltantes van a `estado.md`, sección "Decisiones sin registrar". |
| `docs/plan-v1.md` | Plan histórico. Su estado vivo está en `estado.md`. |
| `.env.example`, `pb_migrations/`, `pb_hooks/`, código | No es documentación de este flujo. Si el doc y el código no coinciden y el que parece mal es el código, se reporta. |
| `docs/ai/svar/`, `.claude/skills/gantt-chart-svar-react/` | Copias de upstream; se refrescan en un upgrade de SVAR (AGENTS §8.5). |
| `.github/assets/*` | Capturas y banners: solo se avisa en `estado.md` si quedaron viejas. |

## Tono del README

- Inglés claro, frases cortas, orientado a quien llega por primera vez desde GitHub.
- Mantener la estructura: banner con `<picture>` claro/oscuro, badges, links de navegación, captura principal,
  `## Features` agrupadas en **Planning** / **Collaboration** / … con viñetas `**Nombre** — explicación`.
- Una feature entra al README solo si está mergeada en `main` y se puede usar desde la app. Nada de v2 como si
  existiera: va en Roadmap.
- Versiones en badges = las fijadas en el repo (PocketBase en `docker/Dockerfile`).
- Nada de superlativos vacíos ("blazing fast", "revolutionary"). Vender con hechos concretos.
- Las docs en profundidad están en español; el README lo aclara en `## Documentation`.

## Tono de las docs en español

El de `AGENTS.md`: rioplatense, directo, frases cortas, listas en vez de párrafos largos, `archivo:línea` o rutas entre
backticks para todo lo citable.
