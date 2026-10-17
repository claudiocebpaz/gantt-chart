# Plantilla del cuerpo del PR

Título: `docs: sincronización AAAA-MM-DD`. Etiqueta `docs-sync` siempre; `docs-sync:needs-human` si el gate no pasa.

```markdown
## Sincronización de la documentación — AAAA-MM-DD

Base: `main` @ `<sha>` · desde la última sincronización: `<sha anterior>` (N commits, PRs #a, #b).
Modo: nightly | full | manual.

### Qué cambió en el código
- Una línea por PR o grupo de commits relevante, con link.

### Qué se actualizó
| Documento | Cambio | Por qué (evidencia) |
|---|---|---|

### Necesita al humano
- [ ] Hallazgo `needs-human`: qué, dónde, qué se propone. (Vacío si no hay.)

### Avisos
- Capturas desactualizadas, warnings de `docs-check`, dudas.

### Gate
- Rutas fuera del allowlist: ninguna | lista
- `docs-check`: verde | N errores
- Verificador: aprobado | N objeciones
- Resultado: auto-merge | queda para revisión

🤖 Generated with [Claude Code](https://claude.com/claude-code)
```
