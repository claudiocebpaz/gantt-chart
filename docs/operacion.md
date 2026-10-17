# Guía de operación

Para quien deploya y mantiene Gantt PM. Todo corre en una sola imagen Docker (`gantt-pm:latest`): PocketBase 0.40.5,
las migraciones, el hook de settings y el frontend compilado. Los datos viven en un volumen (`pb_data`).

Las variables de entorno están todas en [`.env.example`](../.env.example) y en la tabla del [README](../README.md#variables-de-entorno).

## 1. Deploy

```sh
cp .env.example .env     # a mano: `make up` NO crea .env y falla con un mensaje si falta
# editá .env (ver "Variables obligatorias"): sin cambiar los valores de ejemplo, el contenedor no arranca
make build               # construye gantt-pm:latest
make up                  # levanta docker/compose.yml y espera el healthcheck
```

`make up` usa `docker/compose.yml`: un solo servicio, `app`, que publica `HTTP_PORT` (default 8090) y guarda los datos
en el volumen `pb_data` (en Compose, `<proyecto>_pb_data`; el proyecto es el nombre del directorio del repo en minúsculas).
La imagen no hace TLS: ponele un proxy inverso (ver sección 5).

### Valores de ejemplo y `APP_ENV`

Los valores de `.env.example` (`PB_SUPERUSER_PASSWORD=cambiar-esta-clave`, `PB_ENCRYPTION_KEY=cambiar-por-32-caracteres-xxxxxx`)
están publicados en el repo. Con ellos, cualquiera entraría a `/_/` como superuser. Por eso `docker/entrypoint.sh` corta
con error (antes de arrancar PocketBase) si:

- `PB_SUPERUSER_PASSWORD` es el de ejemplo o tiene menos de 12 caracteres;
- `PB_ENCRYPTION_KEY` es la de ejemplo.

El chequeo lo gobierna `APP_ENV` (`production` por defecto: estricto):

| Entorno | `APP_ENV` | Quién lo fija | Chequeo |
|---|---|---|---|
| Producción (`make up`) | `production` | `docker/compose.yml`, forzado: ignora lo que diga `.env` | estricto |
| Desarrollo (`make dev`) | `development` | `docker/compose.dev.yml` | acepta los ejemplos (el `.env` de dev sale de `.env.example`) |
| Test (`make test*`) | `test` | `docker/compose.test.yml` | estricto; sus valores propios (`test-superuser-password`, clave de 32 caracteres) no son placeholders |

Además, `make up`, `make backup-now` y `make restore` no crean `.env` por su cuenta: si falta, fallan indicando cómo crearlo.
Solo `make dev` lo genera desde `.env.example`.

### Variables obligatorias

| Variable | Por qué |
|---|---|
| `APP_URL` | URL pública con la que se abre la app. Va en los links de los mails (reset de contraseña e invitaciones). |
| `PB_SUPERUSER_EMAIL`, `PB_SUPERUSER_PASSWORD` | Contraseña de 12+ caracteres y distinta del ejemplo. El entrypoint crea o actualiza ese superuser en **cada** arranque (`superuser upsert`). Es la cuenta que usa `make backup-now` y el dashboard `/_/`. Cambiar la contraseña en `.env` la cambia en el próximo arranque. |
| `PB_ENCRYPTION_KEY` | Exactamente 32 caracteres (`openssl rand -hex 16`). Cifra los settings de PocketBase, incluida la contraseña SMTP. Distinta del ejemplo. Vacía: arranca sin cifrar y avisa. Largo distinto de 32: el entrypoint corta con error. **Guardala fuera del servidor**: sin ella no se puede restaurar un backup (ver sección 3). |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_TLS`, `SMTP_AUTH_METHOD` | Los defaults de `.env.example` apuntan a Mailpit (solo desarrollo). En producción apuntalos a tu servidor SMTP: sin mail no hay reset de contraseña ni invitaciones. |
| `MAIL_SENDER_ADDRESS`, `MAIL_SENDER_NAME` | Remitente de los mails. |

El resto (rate limits, backups, batch) tiene defaults razonables.

## 2. Primer arranque

1. El entrypoint (`docker/entrypoint.sh`) valida `PB_ENCRYPTION_KEY` y `PB_SUPERUSER_PASSWORD` (sin valores de ejemplo, ver arriba) y hace `superuser upsert` con `PB_SUPERUSER_*`.
   El superuser se crea antes de `serve`, así PocketBase no muestra el instalador.
2. `serve` aplica las migraciones de `pb_migrations` (schema, API rules, índices y settings). El volumen vacío queda con
   todo el schema listo; no hay que configurar nada a mano en el dashboard.
3. La migración de settings aplica el entorno (con los defaults de `.env.example` para lo que falte) y deja activados
   batch y rate limiting.
4. Entrá a `APP_URL`. No hay usuarios todavía: creá el primer **admin** desde el dashboard de PocketBase
   (`APP_URL/_/`, con el superuser) en la colección `users`, con `role = admin`. Después ese admin da de alta al resto desde
   la pantalla de usuarios de la app (cada alta dispara un mail de reset de contraseña que sirve de invitación).

> `make seed` es solo para desarrollo: usa los `SEED_*` y crea datos de ejemplo. No lo uses en producción.

## 3. Cambiar SMTP, URL u otros settings

PocketBase aplica los settings de una migración una sola vez. Para que el `.env` siga mandando, el hook
`pb_hooks/settings_from_env.pb.js` los **re-aplica en cada arranque**: nombre y URL de la app, remitente, SMTP,
rate limits, backups, batch y trusted proxy.

- Cambiá la variable en `.env` y recreá el contenedor: `make up` (Compose lo recrea si cambió el entorno).
- Si una variable no está definida (o está vacía, salvo `SMTP_USERNAME`, `SMTP_PASSWORD` y `TRUSTED_PROXY_HEADERS`),
  se conserva lo que haya guardado.
- Un valor mal formado hace que PocketBase no arranque, con un error que nombra la variable.
- El hook solo guarda si algo cambió y loguea nombres de settings, nunca valores.

No cambies settings a mano en el dashboard: el siguiente arranque los pisa si están en el entorno, y los que no, se pierden al rotar la clave (sección 4.5).

## 4. Backups

### 4.1 Automáticos

PocketBase los programa solo, con `BACKUPS_CRON` (default `0 3 * * *`: todos los días a las 03:00, **hora UTC**) y conserva
los últimos `BACKUPS_MAX_KEEP` (default 7). Se llaman `@auto_pb_backup_gantt_pm_AAAAMMDDHHMMSS.zip`. La retención solo
cuenta los automáticos: los manuales y los `pre-restore-*` no se borran solos.

### 4.2 Manual

```sh
make backup-now      # requiere make up
```

Autentica como superuser dentro del contenedor y crea `gantt-pm-manual-AAAAMMDD-HHMMSS.zip` (UTC). Lista los backups al terminar.

### 4.3 Dónde quedan y cómo sacarlos del contenedor

Quedan en `/pb/pb_data/backups` dentro del contenedor, es decir, **en el mismo volumen que los datos**. Un backup que no
sale del volumen no te protege si se pierde el volumen o el servidor: copialos a otro lado (otro disco, otro servidor).

Opciones:

- **Dashboard:** `APP_URL/_/` → Settings → Backups → descargar.
- **Línea de comandos** (el nombre del proyecto es el del directorio del repo, en minúsculas):

  ```sh
  P=$(basename "$PWD" | tr '[:upper:]' '[:lower:]')
  docker compose -p "$P" --env-file .env -f docker/compose.yml cp \
    "app:/pb/pb_data/backups/gantt-pm-manual-20261014-120000.zip" .
  ```

Un backup es un zip con `data.db` (usuarios, proyectos, tareas, links, changesets y los settings **cifrados**),
`auxiliary.db` (logs) y `storage/` (avatares). **No lleva `PB_ENCRYPTION_KEY`.**

### 4.4 Restaurar un backup

Es lo que verifica `tests/integration/backup-restore.test.ts`. Antes, dos advertencias:

> **La clave de cifrado.** Los settings dentro del backup están cifrados con la `PB_ENCRYPTION_KEY` de la instancia que
> lo hizo. Para restaurar hay que arrancar con **esa misma clave**.
> - Con otra clave de 32 caracteres, PocketBase no arranca: `cipher: message authentication failed`.
> - Sin clave: no arranca: `invalid settings db data or missing encryption key "PB_ENCRYPTION_KEY"`.
> - Un fallo así no daña los datos: con la clave correcta sobre el mismo directorio, todo está.
> - Si el backup es de una instancia sin cifrar (clave vacía), PocketBase lo lee igual y vuelve a guardar cifrado con la clave actual.
>
> **Reemplaza todo.** El restore descarta lo que haya en `pb_data` (salvo la carpeta `backups`). Lo ocurrido después del
> backup se pierde.

**Con `make restore`** (producción en Docker):

```sh
make restore BACKUP=./gantt-pm-manual-20261014-120000.zip
```

Pide escribir `restaurar` (o pasá `CONFIRM=1` para no preguntar). Hace, en orden:

1. Para la app (`compose stop app`).
2. En un contenedor descartable de la imagen, con el volumen montado (`docker/restore.sh`):
   valida que el zip tenga `data.db`; **guarda el estado actual** en `pb_data/backups/pre-restore-AAAAMMDD-HHMMSS.tar.gz`;
   vacía `pb_data` (menos `backups`); extrae el zip. Si algo falla después de vaciar, devuelve el estado guardado.
3. Vuelve a levantar la app (`compose up --wait`): corre el entrypoint y el hook de settings, y aplica las migraciones
   pendientes si el backup es de una versión anterior.

Se puede repetir con el mismo backup. Sirve también en un servidor nuevo: el volumen se crea vacío y se llena con el backup
(tenés que tener el mismo `PB_ENCRYPTION_KEY` en el `.env`). Para deshacer, extraé el `pre-restore-*.tar.gz`
(`tar -xzf` en `pb_data`, con la app parada). Cuando ya no los necesites, borrá los `pre-restore-*` (pueden pesar lo que pesa `pb_data`).

**A mano** (por ejemplo, en un servidor sin este repo):

```sh
# 1. Parar PocketBase
docker compose -p "$P" --env-file .env -f docker/compose.yml stop app
# 2. Vaciar pb_data (menos backups) y extraer el zip, dentro de un contenedor con el volumen
docker run --rm --entrypoint sh -u 10001:10001 -v "${P}_pb_data:/pb/pb_data" -v "$PWD:/in:ro" gantt-pm:latest \
  -c 'find /pb/pb_data -mindepth 1 -maxdepth 1 ! -name backups -exec rm -rf {} + \
      && unzip -q /in/gantt-pm-manual-20261014-120000.zip -d /pb/pb_data'
# 3. Arrancar con las MISMAS variables, en particular PB_ENCRYPTION_KEY
docker compose -p "$P" --env-file .env -f docker/compose.yml up -d --wait
```

En el test, el equivalente es: backup por API → descargar → parar → extraer en un directorio vacío → arrancar un PocketBase
nuevo con ese `--dir`. Verifica usuarios (login con las contraseñas de antes), proyectos, tareas con fechas exactas, links,
changesets, el avatar (storage), las API rules, que las migraciones no se re-aplican (los settings del backup se conservan
y el hook solo pisa lo que define el entorno) y los tres casos de clave (igual, distinta, ausente).

**Restore por el dashboard / API** (`POST /api/backups/{key}/restore`, Settings → Backups → Restore): es experimental en
PocketBase 0.40.5 y solo en Unix. Descarta `pb_data`, extrae el zip y **re-ejecuta el proceso** (`execve`, mismo PID, mismos
argumentos). El test de integración lo verifica con el binario (vuelve al estado del backup y sigue sirviendo en el mismo
puerto); **no está probado dentro de la imagen Docker**. Pide espacio libre para 2× el tamaño de `pb_data`. Preferí `make restore`.

### 4.5 Rotar `PB_ENCRYPTION_KEY`

**Qué pasa si simplemente la cambiás:** PocketBase no arranca (`cipher: message authentication failed`), porque los settings
guardados siguen cifrados con la clave vieja. No hay comando de PocketBase para recifrar.

**Cómo se hace** (verificado en PocketBase 0.40.5 y cubierto por `backup-restore.test.ts`): como todos los settings de la
app salen del entorno (migración + hook), se pueden descartar y dejar que se regeneren cifrados con la clave nueva:

1. `make backup-now` y sacá el zip del volumen (sección 4.3). Guardá la clave vieja: sigue siendo necesaria para ese backup.
2. `make down` (para la app; el volumen se conserva).
3. Borrá el registro de settings y el de la migración de settings en `data.db`. La imagen no trae `sqlite3`; usá un
   contenedor aparte (necesita red para `apk add`):

   ```sh
   P=$(basename "$PWD" | tr '[:upper:]' '[:lower:]')
   docker run --rm -v "${P}_pb_data:/data" alpine:3.24.2 sh -c '
     apk add --no-cache sqlite >/dev/null &&
     sqlite3 /data/data.db "DELETE FROM _params WHERE id = '"'"'settings'"'"';
                            DELETE FROM _migrations WHERE file = '"'"'1760400000_settings.js'"'"';" &&
     chown -R 10001:10001 /data'
   ```

4. Poné la clave nueva en `.env` (`PB_ENCRYPTION_KEY`, 32 caracteres) y `make up`. Al arrancar, PocketBase crea los
   settings de fábrica, el hook aplica el entorno y la migración de settings se vuelve a ejecutar (primer arranque otra vez).
5. Verificá: la app responde, un mail de reset sale, `make backup-now` funciona.

En el test, los settings antes y después de rotar son idénticos. **Lo que se pierde** es cualquier setting cambiado a mano
fuera del entorno y la migración (por política no debería haber ninguno). Los usuarios, tareas y demás datos no se tocan.
Un backup anterior a la rotación solo se restaura con la clave vieja.

## 5. Detrás de un proxy inverso (`TRUSTED_PROXY_HEADERS`)

Los rate limits (login, reset de contraseña y API) son **por IP**. Detrás de un proxy (nginx, Caddy, Traefik, un balanceador),
PocketBase ve la IP del proxy: todo el equipo comparte contadores y, a los 10 logins por minuto, se bloquea a todos.

Definí en `.env` los headers con la IP real, por ejemplo `TRUSTED_PROXY_HEADERS=X-Forwarded-For` (varios, separados por coma),
y recreá el contenedor (sección 3). Dos precauciones:

- Solo hacelo si el proxy **pisa** ese header con la IP real del cliente; si no, cualquiera puede falsear su IP y esquivar el límite.
- Que el puerto de PocketBase (`HTTP_PORT`) no quede expuesto directo a internet: que se llegue solo por el proxy.

Sin proxy, dejala vacía. Y `APP_URL` tiene que ser la URL pública (https) con la que entran los usuarios.

## 6. Logs, salud y actualizaciones

- **Healthcheck:** la imagen consulta `GET /api/health` cada 10 s; `make up` espera a que esté sano.
  Desde afuera: `curl -fsS http://localhost:8090/api/health`.
- **Logs del proceso:** `docker compose -p "$P" --env-file .env -f docker/compose.yml logs -f app`. El hook de settings
  loguea qué settings cambió (nombres, no valores). Los logs de requests están en el dashboard (`APP_URL/_/` → Logs).
- **Actualizar la imagen:**
  1. `make backup-now` y sacá el zip (sección 4.3).
  2. `git pull`, revisá `.env.example` por variables nuevas, `make build`, `make up`.
  3. Las migraciones nuevas se aplican solas al arrancar (siempre hacia adelante). El volumen no se toca.
  4. Para volver atrás: no hay migraciones hacia atrás. Volvé a la imagen anterior **y** restaurá el backup del paso 1.
- **Versión de PocketBase:** está fijada en el Dockerfile (`PB_VERSION`, con checksum). Subirla es un cambio dedicado
  (PocketBase 0.x cambia entre versiones): leer el changelog y correr `make test` completo.

## 7. Limpieza del repo (`make repo-clean`)

Deja GitHub y el checkout local en un `main` limpio, para empezar a trabajar (y para que corra
`/gantt-chart-docs-sync`) desde cero. Corre en el host, porque necesita `gh` autenticado y los worktrees reales.

```bash
make repo-clean                  # dry-run: muestra qué haría, no cambia nada
make repo-clean ARGS="--apply"   # aplica
```

La tarea nocturna la corre con `/gantt-chart-repo-cleanup --nightly` antes de sincronizar la documentación.

| Paso | Qué hace | Qué no toca (lo reporta como `HUMAN`) |
|---|---|---|
| PRs abiertos | Mergea con merge commit los listos: base `main`, no es borrador, sin conflictos, CI en verde y sin commits en las últimas 2 h | Borradores, CI en rojo o en curso, conflictos, etiqueta `cleanup:hold`, worktree con cambios sin commitear. El PR de `docs-sync` es de su skill |
| Ramas remotas | Borra las mergeadas (su punta está en `origin/main` o es la de un PR mergeado, incluido squash) | `main`, ramas con PR abierto, ramas sin mergear |
| Worktrees de `.claude/worktrees/` | Borra los limpios y mergeados (`git worktree remove`, sin `--force`) | Cambios sin commitear, commits sin mergear, PR abierto, lock, actividad en las últimas 2 h, el worktree desde el que corre |
| Ramas locales | Borra las mergeadas que no están en ningún worktree | Ramas con commits propios |
| `main` local | Fast-forward a `origin/main` | Checkout principal en otra rama o con cambios, `main` divergido |
| CI de `main` | — | Último commit de `main` en rojo |

- **Para que no mergee un PR:** `gh pr edit <n> --add-label cleanup:hold` (o dejarlo en borrador).
- **Para que no borre un worktree:** `git worktree lock <ruta>`.
- Exit 0 si no queda nada para el humano, 1 si hay ítems `HUMAN`. Nunca hace `push --force`, `stash` ni cierra PRs.
