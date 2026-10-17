---
name: gantt-chart-orquestacion
description: Reglas para orquestar trabajo con subagentes o sesiones paralelas en Gantt PM - qué modelo usar según el tipo de trabajo (Opus, Sonnet, Haiku), cómo armar el prompt de delegación y cuándo usar Haiku. Usala antes de lanzar cualquier subagente, workflow o sesión paralela.
---

# Orquestación con subagentes (AGENTS §16)

Detalle de la sección 16 de `AGENTS.md`, que guarda solo el resumen. Cuando un agente trabaja como orquestador y delega
en subagentes, sigue estas reglas. Mandan las de `AGENTS.md` si alguna vez se contradicen.

## 16.1 Modelo según el tipo de trabajo

| Tipo de trabajo | Modelo | Ejemplos |
|---|---|---|
| Diseño y lógica crítica: definir contratos, resolver ambigüedad, código donde un error es caro y difícil de detectar | El más capaz (hoy **Opus**) | dominio de `/core`, sync engine, API rules y concurrencia, handlers del adapter SVAR, QA final |
| **Todo diseño gráfico y de UI/UX, completo: diseño e implementación** | El más capaz (hoy **Opus**) | `docs/ui-ux.md`, `src/ui/theme.css` y todo `/src/ui`, `/src/layout`, todas las pantallas de `/src/features`, vistas del Gantt y la lista, template de barra, toolbar, menú contextual, TaskDrawer, íconos, microcopy, locale en español, revisión visual con capturas |
| Trabajo manual **no visual**: implementar sobre un contrato ya definido, configurar, escribir tests a partir de una especificación, documentar | Intermedio (hoy **Sonnet**) | scaffolding, Docker, Makefile, CI, seed, tests de integración a partir de la spec, e2e, README |
| Investigar con criterio: comparar versiones, leer documentación y código fuente para responder una duda de API | Agente de exploración con **Sonnet** | qué hace una API en la versión fijada, gotchas de una librería |
| Mecánico, de solo lectura y verificable: ubicar, listar, correr comandos y resumir su salida, chequear consistencia con reglas fijas | El más rápido (hoy **Haiku**) | ver la tabla de 16.3 |

- **Haiku no escribe código, tests ni documentación del repo**, y no toma decisiones. Reporta hechos (qué falla, qué falta, dónde está) con archivo:línea, y otro agente actúa sobre eso.
  - Única escritura permitida: refrescar archivos que se copian tal cual desde una fuente fija, como los context packs de `docs/ai/svar/` en un upgrade.
- Para código y documentación del repo, el modelo mínimo es Sonnet.
- **Ante la duda entre Sonnet y Opus para lo no visual, Sonnet.** Si un subagente Sonnet encuentra una decisión de diseño no cubierta por el contrato, no la resuelve: se detiene y se la devuelve al orquestador.
- **Una fase que mezcla los dos tipos se parte.** Opus hace el contrato y la parte crítica; Sonnet implementa el resto sobre ese contrato.
  - Cuando un test verifica algo crítico (por ejemplo la matriz de permisos), conviene que lo escriba un subagente distinto del que escribió el código, y a partir de la especificación, no del código.
- **Diseño gráfico y UI/UX: Opus de punta a punta.** Es donde más rinde el modelo más capaz.
  - **Diseña:** escribe y mantiene `docs/ui-ux.md` con lo siguiente:
    - tokens de color, tipografía y espaciado, en claro y oscuro;
    - layout y navegación;
    - por cada pantalla: estructura, jerarquía, acciones, estados (vacío, carga, error, sin permiso) y feedback;
    - comportamiento responsive;
    - accesibilidad;
    - microcopy en español.
  - **Implementa:** todo código visual o de interacción (`/src/ui`, `/src/layout`, `/src/features`, las vistas, templates y estilos de `/src/gantt`) con sus tests de componente.
  - **Sonnet no escribe código visual.** Si una tarea manual de Sonnet toca algo visible para el usuario, esa parte pasa a Opus.
  - Toda fase que entrega UI cierra con una **revisión visual** con capturas en el navegador (claro y oscuro, escritorio y ancho angosto). Lo que la revisión marca se corrige antes de cerrar la fase.

## 16.2 Cómo se delega

- **Prompt autocontenido**, con:
  - qué leer: AGENTS.md y la sección del plan;
  - qué directorios le pertenecen;
  - el criterio de terminado;
  - el formato de salida: hecho / decisiones / desvíos / verificación / riesgos.
- **Pasar lo ya verificado** (versiones, APIs, gotchas), así el subagente no re-investiga. Igual confirma con Context7, la skill de SVAR o los tipos instalados cada API que use.
- **Directorios disjuntos.** Los archivos compartidos los edita solo el orquestador: `AGENTS.md`, `docs/decisiones.md`, `package.json` y el lockfile. Las dependencias se instalan antes de paralelizar.
- **Trabajo en paralelo en git worktrees aislados.** El orquestador mergea, verifica con `make` y commitea. Un subagente no commitea en `main`.
- **Ningún paso termina en verde sin hacer nada.** Cuando un chequeo automático pasa (CI, `make test`, `docs-check`, el informe de un subagente), el orquestador sigue con el paso siguiente: con el CI del PR en verde, mergea. Nunca espera la confirmación del humano (AGENTS §13, "Hasta el final, sin esperar confirmaciones").
- **Las paradas de §13 aplican igual a los subagentes:** hook, parche, algo PRO, dependencia nueva, contradicción. Devuelven el control en vez de improvisar.
- **La QA final la hace siempre un subagente que no escribió el código.**

## 16.3 Cuándo usar Haiku

Haiku rinde donde la tarea es mecánica, de solo lectura y tiene una respuesta verificable: ahorra contexto y costo al orquestador sin riesgo sobre el código.

| Tarea | Por qué Haiku | Qué devuelve |
|---|---|---|
| **Triage de tests:** correr `make test` (o una capa) y resumir | Las salidas son largas y el orquestador solo necesita lo que falló | Solo los tests rojos, con archivo:línea, el error y las primeras líneas del stack. Nada de lo que pasó |
| **Chequeo de registros antes de cada commit de fase** | Es comparar listas con grep | Discrepancias entre: imports de `@svar-ui/*` y `SVAR_SURFACE.md`; componentes exportados de `/src/ui`, `src/ui/README.md` y `tests/ui`; variables de entorno usadas y `.env.example`; targets del `Makefile` y el README |
| **Parte mecánica de la QA final** (checklist §15) | Son greps con reglas fijas | `@svar-ui` fuera de `src/gantt` y `src/ui`; `--wx-` en `features`/`layout`; `new Date(` en `core/domain`; componentes sin test; extensiones sin criterio de retiro; `pb_hooks` fuera de lo aprobado |
| **Ubicar cosas en el repo** (Explore con Haiku) | Búsqueda simple | Rutas y líneas |
| **Refrescar context packs** de `docs/ai/svar/` en un upgrade de SVAR | Copia tal cual desde una URL fija | Los archivos descargados y su tamaño |
| **Verificar versiones** publicadas (`npm view`, releases de GitHub) | Lectura directa | Versión, fecha, checksum |

No usar Haiku para:
- interpretar por qué falla algo complejo;
- decidir entre alternativas;
- escribir o corregir código o tests;
- revisar UI/UX;
- nada de `/core`, permisos ni concurrencia.

Si el resumen de Haiku no alcanza para entender una falla, el orquestador mira la salida él mismo o se la pasa a Opus o Sonnet.
