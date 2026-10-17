# Plantilla de `docs/estado.md`

El orquestador regenera `docs/estado.md` entero en cada corrida con esta estructura. Todo dato lleva su evidencia
(commit corto, PR o `archivo:línea`). Si algo no se puede verificar, no se afirma: va a "Avisos" como duda.

```markdown
# Estado del proyecto

> Generado por `/gantt-chart-docs-sync` el AAAA-MM-DD sobre `main` @ `<sha corto>`. No editar a mano: se reescribe en cada sincronización que encuentra cambios.
> Lo histórico está en [`plan-v1.md`](plan-v1.md) y [`decisiones.md`](decisiones.md).

## Resumen

Dos o tres frases: en qué está el proyecto, qué entró desde la última sincronización, qué espera al humano.

## Plan v1

| Fase | Estado | Evidencia |
|---|---|---|
| 0 — Fundaciones | hecha | merge `c51a72a` |
| … | hecha / parcial / pendiente | commit, PR o archivo |

## Después del plan

Features y cambios mergeados que no estaban en el plan v1, del más nuevo al más viejo.

| Fecha | Qué | PR |
|---|---|---|

## Decisiones

Una fila por decisión de `decisiones.md` (agrupadas por la sección de fecha en que aparecen).

| Decisión | Fecha | Estado | Evidencia |
|---|---|---|---|
| Fecha de fin exclusiva en dominio, inclusiva en UI | 2026-10-14 | vigente | `core/domain/calendar.ts:…` |

Estados: **vigente** (el código la cumple) · **reemplazada** (por cuál, con link) · **pendiente** (decidida, todavía no
está en el código) · **en duda** (el código parece contradecirla → también va a Avisos).

## Decisiones sin registrar

Cambios de diseño mergeados que no tienen entrada en `decisiones.md`. Se registran a mano en el próximo cambio.

## Pendientes y deuda

- `TODO`/`FIXME` en el código (archivo:línea).
- Hallazgos `needs-human` de la última corrida (y en qué PR están).
- Capturas de `.github/assets/` desactualizadas.

## Backlog v2

Cantidad de ítems y link a [`v2-backlog.md`](v2-backlog.md). Los agregados en esta corrida, listados.

## Avisos

Dudas que el sincronizador no pudo resolver solo.
```
