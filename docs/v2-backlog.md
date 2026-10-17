# Backlog v2

Ideas y pedidos que caen en el alcance de v2 (`AGENTS.md` §5). No se implementan en v1; se anotan acá con fecha y origen.

| Fecha | Ítem | Origen | Notas |
|---|---|---|---|
| 2026-10-14 | View collections para estadísticas por proyecto | AGENTS §5 | |
| 2026-10-14 | Invitaciones y mails de bienvenida con hooks | AGENTS §5 | En v1 la invitación es un reset de contraseña. |
| 2026-10-14 | Verificación de email | AGENTS §5 | |
| 2026-10-14 | OAuth (Google u otros) | AGENTS §5 | La configuración de auth se lee de variables de entorno. |
| 2026-10-14 | MFA / OTP | AGENTS §5 | |
| 2026-10-14 | Días hábiles y feriados | AGENTS §5 | Se enchufa por la interfaz `Calendar` de `core/domain/calendar.ts`. |
| 2026-10-14 | Notificaciones (mail o in-app) | AGENTS §5 | |
| 2026-10-14 | Comentarios y adjuntos en tareas | AGENTS §5 | |
| 2026-10-14 | Dependencias que no sean finish-to-start, y lag | AGENTS §5 | `links.type` ya es un campo `select`. |
| 2026-10-17 | Pasar al calendario inyectado la aritmética de fechas con días corridos fijos de `src/gantt` (`dragPatch`, `addTask`) y de la columna de duración de la Lista | `docs/decisiones.md` (2026-10-14, QA final, "Calendario del store") | Hace falta cuando entren los días hábiles. |
