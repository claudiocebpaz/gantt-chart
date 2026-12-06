<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.svg">
  <img alt="Gantt PM — collaborative Gantt planning for teams" src=".github/assets/banner-light.svg" width="100%">
</picture>

<p>
  <strong>An internal project-management tool for a team, in the spirit of TeamGantt.</strong><br>
  Gantt chart, list view, “My tasks” and a full change history with revert. Finish-to-start dependencies cascade
  dates automatically, changes sync in realtime, and everything ships as a single Docker image.
</p>

<p>
  <a href="https://github.com/claudiocebpaz/gantt-chart/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/claudiocebpaz/gantt-chart/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="React 19" src="https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white">
  <img alt="TypeScript strict" src="https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white">
  <img alt="Vite" src="https://img.shields.io/badge/Vite-SPA-646cff?logo=vite&logoColor=white">
  <img alt="PocketBase 0.40.5" src="https://img.shields.io/badge/PocketBase-0.40.5-b8dbe4?logo=pocketbase&logoColor=black">
  <img alt="SVAR Gantt (MIT edition)" src="https://img.shields.io/badge/SVAR%20Gantt-MIT%20edition-2f80ed">
  <br>
  <img alt="Docker" src="https://img.shields.io/badge/Docker-single%20image-2496ed?logo=docker&logoColor=white">
  <img alt="Vitest" src="https://img.shields.io/badge/tested%20with-Vitest-6e9f18?logo=vitest&logoColor=white">
  <img alt="Playwright" src="https://img.shields.io/badge/e2e-Playwright-2ead33">
  <img alt="Domain coverage ≥ 90%" src="https://img.shields.io/badge/core%2Fdomain%20coverage-%E2%89%A590%25-brightgreen">
</p>

<p>
  <a href="#features">Features</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#testing">Testing</a> ·
  <a href="#deployment">Deployment</a> ·
  <a href="#documentation">Docs</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/gantt-dark.png">
  <img alt="Gantt view of a sample project with phases, a milestone and dependencies" src=".github/assets/gantt-light.png" width="100%">
</picture>

</div>

## Features

**Planning**
- **Interactive Gantt** — drag to move or resize tasks, draw dependencies, phases (summary tasks) and milestones.
- **Finish-to-start dependencies with automatic cascade** — moving a task pushes its successors forward; a successor
  starts after its *latest* predecessor and keeps its duration. Cycles are rejected when the link is created.
- **Phases recalculate automatically**: their dates are the min/max of their children after every change.
- **List view** and **My tasks** — the same plan as a grid with dates, durations, owners, progress and predecessors, and
  a personal view of everything assigned to you across projects.
- **Color by owner** — switch the Gantt from *Type* to *Owner* colors to see each person's workload at a glance. Each
  member gets one of 10 colors by their position in the project (a new member never shifts the others), unassigned
  tasks show as an empty dashed bar, and a *Tasks per person* legend counts each member's active tasks and milestones,
  updating live with realtime. The mode lives in the URL (`?color=owner`), so the link is shareable.
- **Spanish UI** — the interface, emails and microcopy are written in Rioplatense Spanish.

**Collaboration**
- **Realtime** — changes appear for everyone on the project as they happen.
- **Full change history with revert** — every user action produces exactly one changeset; reverting creates a new
  changeset (history is never rewritten) and warns about conflicts with later changes.
- **Undo / redo** — toolbar buttons and `Ctrl/⌘+Z` / `Ctrl/⌘+Shift+Z` (or `Ctrl+Y`) step back through your own
  changes of the session, cascade included, up to 50 steps. Each step is just another changeset in the history; it
  applies instantly and only asks for confirmation if it would overwrite a later change made by someone else.
- **Optimistic concurrency** — every task and link carries a `version`; the server's API rules reject stale writes, and
  all writes of an action travel in a single atomic batch together with their changeset.
- **Roles and membership** — `admin` and `member` users; every project member sees the whole Gantt and can edit any task.
- **Archived projects are read-only**, enforced by the server's API rules.

**Operations**
- **Single Docker image** — PocketBase + migrations + frontend, non-root, healthcheck, data on a volume.
- **Scheduled backups** with retention, one-command restore.
- **Rate limiting** on the API, login and password reset.
- **Password reset by email** with a customized Spanish template; the admin creates users and the reset email doubles
  as the invitation.
- **User avatars** with native thumbnails.
- **Schema, API rules and settings as code** — everything lives in versioned migrations; nothing is configured by hand.

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/assets/list-dark.png">
        <img alt="List view" src=".github/assets/list-light.png">
      </picture>
      <p align="center"><sub><b>List view</b></sub></p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/assets/my-tasks-dark.png">
        <img alt="My tasks" src=".github/assets/my-tasks-light.png">
      </picture>
      <p align="center"><sub><b>My tasks</b></sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/assets/history-dark.png">
        <img alt="Change history with revert" src=".github/assets/history-light.png">
      </picture>
      <p align="center"><sub><b>Change history with revert</b></sub></p>
    </td>
    <td width="50%">
      <img alt="Dragging a task cascades its successors" src=".github/assets/cascade.gif">
      <p align="center"><sub><b>Automatic date cascade</b></sub></p>
    </td>
  </tr>
</table>

## Architecture

```mermaid
flowchart LR
  subgraph client["Browser: React 19 SPA"]
    UI["Screens<br/>src/features"] --> DS["Design system<br/>src/ui"]
    UI --> GA["Gantt adapter<br/>src/gantt"]
    UI --> ST["Zustand store<br/>src/store"]
    GA -->|"intercept, dispatch, re-emit"| ST
    ST --> SYNC["Sync engine<br/>core/sync"]
    SYNC -->|"applyAction / revert"| CORE["Domain<br/>core/domain<br/>cascade, cycles, phases<br/>changesets, revert, conflicts"]
    SYNC --> TR["Transport<br/>src/pb"]
  end

  subgraph server["Single Docker image"]
    PB["PocketBase 0.40.5<br/>auth, API rules, realtime<br/>batch, files, mail, backups"]
    MIG[("pb_migrations<br/>schema, rules, settings")] --> PB
    PUB["pb_public<br/>compiled frontend"] --> PB
  end

  TR -->|"atomic batch + changeset"| PB
  PB -->|"realtime events"| TR
```

The design follows a few strict principles (the full set lives in [`AGENTS.md`](AGENTS.md)):

1. **Business logic runs in the client.** How tasks, dates, dependencies and history behave (cascade, cycle detection,
   phase recalculation, changesets, revert, conflicts) lives in `/core` — pure TypeScript with no React, SVAR or
   PocketBase imports, tested first, with date-only arithmetic behind a pluggable `Calendar`.
2. **PocketBase is the platform.** Everything that is infrastructure — auth, permissions, realtime, files, mail,
   backups, rate limiting, logs — uses PocketBase's native features. The server decides *who* can do *what* through API
   rules; the change log is append-only, and tasks and links are soft-deleted.
3. **SVAR is consumed, never modified.** The Gantt is wrapped by an adapter that intercepts SVAR actions, hands them to
   `/core` (through the store and sync engine) for the decision, and re-emits the result. Every extension is registered with its retirement criterion in
   [`EXTENSIONS.md`](EXTENSIONS.md), and the used surface in [`SVAR_SURFACE.md`](SVAR_SURFACE.md). Only the MIT edition is used.
4. **The UI is decoupled from the component library.** Screens use an in-house design system (`/src/ui`) with its own
   domain-level API and `--app-*` CSS tokens, so the underlying library can be swapped by rewriting one folder.
5. **Self-contained and dockerized.** Fonts and icons ship inside the image; nothing is downloaded at runtime.

## Tech stack

| Area | Tools |
|---|---|
| Frontend | React 19, Vite, TypeScript (strict), TanStack Router (Zod-validated search params), Zustand |
| Gantt & grid | SVAR React Gantt + DataGrid (MIT edition), SVAR Core behind an in-house design system |
| Backend | PocketBase 0.40.5 (pinned, checksum-verified): auth, API rules, realtime, batch API, files, SMTP, backups |
| Testing | Vitest (unit, browser mode in real Chromium), integration against ephemeral PocketBase, Playwright e2e, Mailpit |
| Delivery | Multi-stage Docker, Docker Compose (dev / test / prod), Makefile, GitHub Actions |

## Quick start

**Requirements:** Docker with Compose v2 (BuildKit) and GNU Make (macOS's 3.81 is enough). Optionally, for your editor
and for running tests on the host: Node 22.12+ and pnpm 10.34.6 (`pnpm install --frozen-lockfile`). Nothing that
`make` runs uses the host's Node.

```sh
make dev     # creates .env from .env.example if missing; starts PocketBase, Vite (hot reload) and Mailpit
make seed    # sample data (idempotent; requires make dev)
make down    # stops everything, keeps the data
```

| Service | URL (defaults) | Port variable |
|---|---|---|
| Dev app (Vite; proxies `/api` and `/_/` to PocketBase) | http://localhost:5173 | `DEV_WEB_PORT` |
| PocketBase (API and dashboard at `/_/`) | http://localhost:8091 | `DEV_PB_PORT` |
| Mailpit (captured emails: password reset, invitations) | http://localhost:8025 | `DEV_MAILPIT_PORT` |
| Production image (`make up`) | http://localhost:8090 | `HTTP_PORT` |

The `.env` created by `make dev` carries the example values (`compose.dev.yml` sets `APP_ENV=development`).
**Production refuses to start with them** — see [Deployment](#deployment).

### Sample data

`make seed` runs `scripts/seed.ts`, which authenticates as the superuser (`PB_SUPERUSER_EMAIL` /
`PB_SUPERUSER_PASSWORD`) and creates, if missing:

| User | Role | Email | Password (`.env.example` defaults) |
|---|---|---|---|
| Laura Gómez | admin | `SEED_ADMIN_EMAIL` (`admin@example.com`) | `SEED_ADMIN_PASSWORD` (`admin-dev-1234`) |
| Mateo Rojas | member | `mateo.rojas@example.com` | `SEED_MEMBER_PASSWORD` (`member-dev-1234`) |
| Valentina Díaz | member | `valentina.diaz@example.com` | `SEED_MEMBER_PASSWORD` |

Plus the project “Lanzamiento sitio web” with all three as members, 12 tasks (2 phases, 1 milestone, dates relative to
today), 10 dependencies and an initial changeset. If the project already has tasks, nothing is touched. These are
**development** credentials: do not run the seed in production.

<details>
<summary><b>All Makefile targets</b></summary>

<br>

Everything runs inside Docker. `make help` lists the same.

| Target | What it does |
|---|---|
| `make help` | Lists the targets. |
| `make dev` | Creates `.env` if missing and starts the dev environment (PocketBase, Vite with hot reload, Mailpit). |
| `make down` | Stops the dev environment and the local production one. Keeps the data. |
| `make seed` | Loads the sample project into the dev PocketBase (requires `make dev`). Idempotent. |
| `make logs` | Follows the dev environment logs. |
| `make shell-pb` | Shell inside the dev PocketBase container. |
| `make lint` | ESLint (with the import boundaries from AGENTS.md) + check for `--wx-` in `src/features` and `src/layout`. |
| `make typecheck` | `tsc -b` over the whole repo. |
| `make test-unit` | Vitest: `core` (with coverage, 90% threshold on `core/domain`), `scripts`, `ui` and `svar-contract` (browser mode, Chromium). |
| `make test-integration` | Vitest against one ephemeral PocketBase per suite (plus Mailpit). |
| `make test-e2e` | Playwright against the production image (`gantt-pm` service in `compose.test`). |
| `make test` | `test-unit` + `test-integration` + `test-e2e`. CI runs `make lint typecheck docs-check test`. |
| `make docs-check` | Mechanical check of the docs against the code (Makefile targets, env vars, SVAR surface, `src/ui` inventory, pinned versions, links, stale screenshots). Fails on errors; warnings don't. Used by `make docs-sync`. |
| `make docs-sync` | Runs the documentation sync (`/gantt-chart-docs-sync`) with Claude Code on the host. It first checks whether any file outside its allowlist changed since the last sync (`scripts/docs-sync-needed.sh`) and stops if none did; otherwise it updates the docs from the code and opens a PR. `ARGS="--dry-run"` shows the diff without a PR; `ARGS="--full"` runs even if nothing changed and audits every document in full. |
| `make repo-clean` | Leaves GitHub and the local checkout on a clean `main`: merges ready PRs, deletes merged branches and worktrees, fast-forwards `main`, and reports what needs a human. Dry-run by default; `ARGS="--apply"` applies. Runs on the host (needs `gh`). |
| `make build` | Builds the production image `gantt-pm:latest`. |
| `make up` | Starts the production image (`docker/compose.yml`, port `HTTP_PORT`). Requires `make build` and your own `.env`: it **does not create it** and fails if missing. |
| `make backup-now` | Immediate production backup (`POST /api/backups`) via `docker/backup-now.sh` in the `app` container. Requires `make up`. |
| `make restore BACKUP=file.zip` | Restores a production backup: stops the app, saves the current state to `pb_data/backups/pre-restore-*.tar.gz`, replaces `pb_data` and starts again. Asks for confirmation (or `CONFIRM=1`). See [`docs/operacion.md`](docs/operacion.md). |

The quality and test targets use `docker/compose.test.yml`, which publishes no ports and does not read `.env`, and they
clean up with `down -v` when they finish, even on failure.

</details>

## Testing

Every layer is tested automatically, inside Docker. CI runs `make lint typecheck docs-check test`, the same targets you run locally.

| Layer | Where | What it covers | How |
|---|---|---|---|
| Domain & sync (`/core`) | `tests/core` | Cascade, cycles, phases, changesets, revert, conflicts, sync engine. ≥ 90% line and branch coverage on `core/domain`, run under a DST timezone. | `make test-unit` |
| Components (`/src/ui`) | `tests/ui` | Every design-system component through its public API, in real Chromium (not jsdom). | `make test-unit` |
| SVAR contract | `tests/svar-contract` | Every intercepted action and every SVAR method we use (browser mode). | `make test-unit` |
| Integration | `tests/integration` | Against a real ephemeral PocketBase: full permission matrix, `version` concurrency, batch atomicity, append-only log, backups and restore, password reset via Mailpit, settings applied by migration. | `make test-integration` |
| End-to-end | `tests/e2e` | Playwright against the production Docker image: full flows, realtime with two browsers, revert, undo / redo, color by owner. | `make test-e2e` |

**Iterating on the host**, without building images (Docker disk is usually the bottleneck):

```sh
pnpm install --frozen-lockfile
sh scripts/fetch-pb.sh                                   # downloads PocketBase 0.40.5 (pinned sha256) to .cache/pocketbase/
PB_BIN=.cache/pocketbase/pocketbase pnpm test:integration
pnpm test:unit                                           # core, ui and svar-contract (needs Playwright's Chromium)
pnpm lint && pnpm typecheck
```

Password-reset tests need Mailpit: without `MAILPIT_URL` they are skipped with a warning (in Docker, `compose.test`
provides it). The restore test (`tests/integration/backup-restore.test.ts`) uses `node:sqlite` for key rotation.

## Deployment

```sh
cp .env.example .env     # required, by hand: make up does NOT create it. Edit APP_URL, PB_SUPERUSER_*, PB_ENCRYPTION_KEY and SMTP_*
make build && make up
```

**First-start safety.** The `.env.example` values are public, so the image entrypoint **exits with an error** if
`PB_SUPERUSER_PASSWORD` is the example one or shorter than 12 characters, or if `PB_ENCRYPTION_KEY` is the example one
(generate one with `openssl rand -hex 16`). The check depends on `APP_ENV` (`production` by default): `compose.yml`
forces `production`, `compose.dev.yml` sets `development` (accepts the examples) and `compose.test.yml` sets `test`
(strict, with its own non-placeholder values).

The single image bundles PocketBase (pinned version and checksum), the migrations, the settings hook and the frontend.
It runs as a non-root user, exposes a healthcheck at `/api/health` and keeps data in the `pb_data` volume. It also
runs scheduled backups with retention, enforces per-IP rate limits and sends password-reset emails. The full operations guide (in Spanish)
is **[`docs/operacion.md`](docs/operacion.md)**:

- required variables and first start (superuser, migrations, first admin);
- changing SMTP or the URL (the hook re-applies the environment on every start);
- backups: automatic, `make backup-now`, getting them out of the volume, and **step-by-step restore** (with the `PB_ENCRYPTION_KEY` caveat);
- rotating `PB_ENCRYPTION_KEY`;
- running behind a reverse proxy (`TRUSTED_PROXY_HEADERS`), logs, healthcheck and upgrading the image.

<details>
<summary><b>Environment variables</b></summary>

<br>

Defined in [`.env.example`](.env.example) (which `make dev` copies to `.env` if missing; `make up` does not).
`compose.test.yml` does not read `.env`: tests have their own fixed environment.

| Variable | Default | Purpose |
|---|---|---|
| `APP_NAME` | `"Gantt PM"` | App name in PocketBase, emails and sender (the UI title is fixed in code). |
| `APP_URL` | `http://localhost:8090` | Public URL, used in email links. `make dev` forces it to `http://localhost:$DEV_WEB_PORT`. |
| `HTTP_PORT` | `8090` | Host port of the production image (`make up`). |
| `DEV_PB_PORT` | `8091` | Host port of the dev PocketBase. |
| `DEV_WEB_PORT` | `5173` | Host port of Vite. |
| `DEV_MAILPIT_PORT` | `8025` | Host port of the Mailpit UI. |
| `PB_SUPERUSER_EMAIL` | `superuser@example.com` | PocketBase superuser; the entrypoint creates or updates it on every start (if both variables are set). |
| `PB_SUPERUSER_PASSWORD` | `cambiar-esta-clave` | Superuser password. In production, at least 12 characters and different from the example, or the container won't start. |
| `PB_ENCRYPTION_KEY` | `cambiar-por-32-caracteres-xxxxxx` | Encrypts PocketBase settings (including the SMTP password). Exactly 32 characters; the example is rejected outside development. Empty: unencrypted. Losing or changing it with already-encrypted data prevents starting and restoring backups. |
| `SMTP_ENABLED` | `true` | Enables sending via SMTP. |
| `SMTP_HOST` | `mailpit` | SMTP server. |
| `SMTP_PORT` | `1025` | SMTP port (Mailpit 1025; in production 587 or 465). |
| `SMTP_USERNAME` | empty | SMTP user. |
| `SMTP_PASSWORD` | empty | SMTP password. |
| `SMTP_TLS` | `false` | Implicit TLS (port 465). With `false`, STARTTLS if the server offers it. |
| `SMTP_AUTH_METHOD` | `PLAIN` | `PLAIN` or `LOGIN`. |
| `MAIL_SENDER_NAME` | `"Gantt PM"` | Sender name. |
| `MAIL_SENDER_ADDRESS` | `no-reply@example.com` | Sender address. |
| `BACKUPS_CRON` | `"0 3 * * *"` | Cron (UTC) for automatic backups. |
| `BACKUPS_MAX_KEEP` | `7` | Automatic backups to keep. |
| `RATE_LIMIT_API_MAX` | `300` | General API limit, requests per window per IP. |
| `RATE_LIMIT_API_DURATION` | `10` | General limit window, in seconds. |
| `RATE_LIMIT_AUTH_MAX` | `10` | Login attempts per window per IP. |
| `RATE_LIMIT_AUTH_DURATION` | `60` | Login limit window, in seconds. |
| `RATE_LIMIT_RESET_MAX` | `10` | Password-reset requests per window per IP (also limits admin invitations). |
| `RATE_LIMIT_RESET_DURATION` | `300` | Reset limit window, in seconds. |
| `TRUSTED_PROXY_HEADERS` | empty | Real-IP headers from a reverse proxy (e.g. `X-Forwarded-For`), comma-separated. |
| `BATCH_MAX_REQUESTS` | `200` | Maximum operations per `/api/batch` request. |
| `BATCH_TIMEOUT` | `10` | Maximum batch duration, in seconds. |
| `SEED_ADMIN_EMAIL` | `admin@example.com` | Email of the admin created by `make seed`. |
| `SEED_ADMIN_PASSWORD` | `admin-dev-1234` | Password of the seed admin (min. 8). |
| `SEED_MEMBER_PASSWORD` | `member-dev-1234` | Password of the seed members (min. 8). |

Internal variables set by the compose files or scripts (documented at the end of `.env.example`): `APP_ENV`
(`production`/`development`/`test`, placeholder check in the entrypoint), `PB_URL` (PocketBase for `scripts/seed.ts`),
`PB_PROXY_TARGET` (Vite proxy target), `PB_BACKUP_URL` (`docker/backup-now.sh`), `PB_BIN` (PocketBase binary for
integration tests), `MAILPIT_URL` (Mailpit API for reset tests), `PB_DATA_DIR` and `RESTORE_ZIP` (`docker/restore.sh` during
`make restore`) and `E2E_BASE_URL` (Playwright).

</details>

<details>
<summary><b>Troubleshooting</b></summary>

<br>

- **`all predefined address pools have been fully subnetted`** — Docker ran out of ranges for new networks. Remove
  networks you don't use (`docker network ls`) or pass a Compose override with a fixed subnet, without touching the
  repo: `make test TEST_OVERRIDE=/path/override.yml` (also `DEV_OVERRIDE` and `PROD_OVERRIDE`), where the override
  defines `networks.default.ipam.config[0].subnet`.
- **Local overrides** — the Makefile picks up, if present, `docker/local/compose.dev.override.yml`,
  `docker/local/compose.test.override.yml` and `docker/local/compose.override.yml` (production). `docker/local/` is
  git-ignored: that's where your machine-specific needs go (subnets, etc.).
- **Disk full** — the test and production images are heavy; clean up with `docker system prune` before building.

</details>

## Project structure

```
core/                 Pure TS (no React, SVAR or PocketBase): domain/ (cascade, cycles, phases, changesets, revert) and sync/
src/
  pb/                 PocketBase client and Transport
  store/              Zustand stores
  gantt/              SVAR Gantt + Grid adapter (the only place that imports them)
  ui/                 In-house design system (the only place that imports SVAR Core)
  layout/             App shell
  features/           Screens (project, my tasks, history, user admin, ...)
  routes/             TanStack Router
pb_migrations/        Versioned schema, API rules and settings
pb_hooks/             settings_from_env.pb.js (the only v1 hook) and lib/
docker/               Dockerfile, dev/test/prod compose files, entrypoint, backup-now.sh, restore.sh
scripts/              seed.ts, fetch-pb.sh, check-css-vars.sh, docs-check.mjs, docs-sync-needed.sh, docs-sync-gate.sh, repo-cleanup.mjs
tests/                core, ui, svar-contract, scripts, integration, e2e
docs/                 Plan, decisions, UI/UX, permissions, operations, v2 backlog, SVAR context packs (ai/svar)
.claude/skills/       gantt-chart-svar-react, gantt-chart-docs-sync and gantt-chart-repo-cleanup skills
.claude/agents/       Sub-agents used by the docs sync (pre-check, product writer, tech writer, verifier)
.mcp.json             Project MCP servers (context7, svar-mcp)
```

## Built with AI agents

This project was built by directing AI coding agents, with the engineering discipline written down rather than left
to chance:

- **[`AGENTS.md`](AGENTS.md) is the project's permanent memory.** Every agent session reads it first: architecture
  principles, a decision map of *where* each kind of change belongs, scope boundaries (v1 vs v2), the SVAR extension
  ladder, testing requirements and a definition of done.
- **Decisions are recorded, not remembered.** Design decisions not covered by the rules go to
  [`docs/decisiones.md`](docs/decisiones.md) with date and rationale; out-of-scope requests go to
  [`docs/v2-backlog.md`](docs/v2-backlog.md).
- **No API from memory.** Library usage is verified against the installed version through MCP servers (Context7 and
  SVAR's docs server, configured in [`.mcp.json`](.mcp.json)), a committed `gantt-chart-svar-react` skill and offline context packs.
- **Orchestrated sub-agents.** Work is split by type and model: the most capable model for domain logic, permissions,
  concurrency and all UI/UX; a mid-tier model for implementation against an agreed contract; a fast model only for
  read-only, verifiable chores. The final QA is always done by an agent that did not write the code.
- **Guardrails enforced by tooling.** ESLint import boundaries, a CSS-token check, coverage thresholds and the full
  Docker test suite in CI keep the rules honest.
- **Documentation that keeps itself current.** A nightly `/gantt-chart-docs-sync` skill first runs a deterministic
  check and stops if no file outside its allowed paths changed since the last sync (a change to the rulebook or the
  decision log still counts). Otherwise it compares the documents with the code and the merged PRs, has the changes
  checked by an independent verifier agent, and merges them only through a deterministic gate (allowed paths,
  mechanical checks, CI). The rulebook and the decision log stay human-owned.

## Roadmap

The v1 scope described above is implemented and passes the full Docker test suite in CI. Planned for v2 (tracked in [`docs/v2-backlog.md`](docs/v2-backlog.md)), with v1 designed not
to block any of it:

- Working days and holidays (pluggable through the `Calendar` interface in `core/domain/calendar.ts`).
- Dependency types other than finish-to-start, and lag (`links.type` is already a `select` field).
- Comments and attachments on tasks.
- Notifications (email or in-app).
- Per-project statistics via view collections.
- OAuth, MFA / OTP and email verification.
- Invitation and welcome emails with hooks.

## Documentation

The in-depth documentation is written in Spanish.

- [`AGENTS.md`](AGENTS.md) — project rules and architecture.
- [`docs/estado.md`](docs/estado.md) — live project status: plan phases, what shipped since, the state of every decision, open debt. Regenerated nightly.
- [`docs/plan-v1.md`](docs/plan-v1.md) — v1 plan by phases.
- [`docs/decisiones.md`](docs/decisiones.md) — design decisions with date and rationale.
- [`docs/operacion.md`](docs/operacion.md) — deployment, backups, restore, key rotation, reverse proxy.
- [`docs/ui-ux.md`](docs/ui-ux.md) — UI/UX specification.
- [`docs/permisos.md`](docs/permisos.md) — permission matrix and API rules.
- [`docs/v2-backlog.md`](docs/v2-backlog.md) — what is out of v1.
- [`core/README.md`](core/README.md) and [`core/sync/README.md`](core/sync/README.md) — domain and sync engine API.
- [`src/store/README.md`](src/store/README.md), [`src/ui/README.md`](src/ui/README.md), [`src/gantt/README.md`](src/gantt/README.md).
- [`SVAR_SURFACE.md`](SVAR_SURFACE.md) and [`EXTENSIONS.md`](EXTENSIONS.md) — the SVAR surface we use and our extensions on top of it.

## Acknowledgements

- [SVAR](https://svar.dev) for the open-source (MIT) React Gantt, DataGrid and Core components.
- [PocketBase](https://pocketbase.io) for the backend platform.
- [Inter](https://rsms.me/inter/) by Rasmus Andersson, self-hosted via Fontsource.

## License

No license has been chosen yet. Until one is added, all rights are reserved.
