# Gantt PM — punto de entrada único. Todo corre dentro de Docker.
# Compatible con GNU Make 3.81 (sin .ONESHELL ni otras features de Make 4).

SHELL := /bin/sh

# Nombre de proyecto de Compose derivado del directorio: dos worktrees no chocan entre sí.
PROJECT := $(shell basename "$(CURDIR)" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9_-]/-/g')
IMAGE   := gantt-pm:latest

# Override opcional de Compose por stack, para necesidades del host que no van al repo
# (p. ej. una subnet fija si Docker responde "all predefined address pools have been fully subnetted"):
#   make test TEST_OVERRIDE=/ruta/a/override.yml
# Si existen, se toman solos los de docker/local/ (gitignored): compose.dev.override.yml,
# compose.test.override.yml y compose.override.yml.
DEV_OVERRIDE  ?= $(wildcard docker/local/compose.dev.override.yml)
TEST_OVERRIDE ?= $(wildcard docker/local/compose.test.override.yml)
PROD_OVERRIDE ?= $(wildcard docker/local/compose.override.yml)

DC   := docker compose
DEV  := $(DC) -p $(PROJECT)-dev --env-file .env -f docker/compose.dev.yml $(if $(DEV_OVERRIDE),-f $(DEV_OVERRIDE))
PROD := $(DC) -p $(PROJECT) --env-file .env -f docker/compose.yml $(if $(PROD_OVERRIDE),-f $(PROD_OVERRIDE))
# compose.test no lee .env: CI y local corren con el mismo env fijo.
TEST := $(DC) -p $(PROJECT)-test -f docker/compose.test.yml $(if $(TEST_OVERRIDE),-f $(TEST_OVERRIDE))

# Runner de tests: lint, typecheck y Vitest. --no-deps: no levanta mailpit si no hace falta.
RUNNER      := $(TEST) run --rm --no-deps runner
RUNNER_DEPS := $(TEST) run --rm runner
TEST_CLEAN  := $(TEST) down -v --remove-orphans

.DEFAULT_GOAL := help
.PHONY: help dev down seed test test-unit test-integration test-e2e build up backup-now restore logs shell-pb lint typecheck docs-sync docs-check repo-clean

help: ## Lista los targets disponibles
	@echo "Uso: make <target>"
	@grep -E '^[a-zA-Z0-9_-]+:.*## ' $(MAKEFILE_LIST) | \
	  sed -E 's/^([a-zA-Z0-9_-]+):.*## (.*)$$/\1|\2/' | \
	  while IFS='|' read -r target desc; do printf '  %-18s %s\n' "$$target" "$$desc"; done

# Solo para desarrollo: .env se crea solo con los valores de ejemplo. Los targets de producción
# (up, backup-now, restore) NO lo crean: usan require-env y fallan si falta.
.env:
	cp .env.example .env
	@echo "Se creó .env desde .env.example (valores de ejemplo, solo para desarrollo)."

.PHONY: require-env
require-env:
	@test -f .env || { \
	  echo "ERROR: falta .env. Producción no arranca con los valores de ejemplo." >&2; \
	  echo "Creá uno con: cp .env.example .env" >&2; \
	  echo "y definí PB_SUPERUSER_PASSWORD (12+ caracteres), PB_ENCRYPTION_KEY (openssl rand -hex 16), APP_URL y SMTP_*." >&2; \
	  echo "Ver docs/operacion.md." >&2; \
	  exit 1; }

# --- Desarrollo ---------------------------------------------------------------

dev: .env ## Levanta el entorno de desarrollo (PocketBase, Vite con hot reload y Mailpit)
	$(DEV) up -d --build --wait --wait-timeout 180
	@$(DEV) ps

down: .env ## Baja el entorno de desarrollo y el de producción local (conserva los datos)
	$(DEV) down --remove-orphans
	$(PROD) down --remove-orphans

seed: .env ## Carga los datos de ejemplo en el PocketBase de desarrollo (idempotente; requiere make dev)
	$(DEV) exec -T web node scripts/seed.ts

logs: .env ## Sigue los logs del entorno de desarrollo
	$(DEV) logs -f --tail=100

shell-pb: .env ## Abre una shell en el contenedor de PocketBase de desarrollo
	$(DEV) exec pocketbase sh

# --- Calidad y tests (siempre dentro del runner de compose.test) -------------
# Cada target limpia antes (por si quedó algo de una corrida abortada) y después con
# `down -v`, aunque falle, y sale con el código del comando que falló.

lint: ## ESLint con las fronteras de imports + chequeo de variables --wx- en features/layout
	@$(TEST_CLEAN) >/dev/null 2>&1; $(TEST) build runner
	@s=0; $(RUNNER) pnpm lint || s=$$?; $(TEST_CLEAN) >/dev/null 2>&1; exit $$s

typecheck: ## Chequeo de tipos de todo el repo (tsc -b)
	@$(TEST_CLEAN) >/dev/null 2>&1; $(TEST) build runner
	@s=0; $(RUNNER) pnpm typecheck || s=$$?; $(TEST_CLEAN) >/dev/null 2>&1; exit $$s

test-unit: ## Vitest: core (con cobertura) + scripts + ui + svar-contract (browser mode)
	@$(TEST_CLEAN) >/dev/null 2>&1; $(TEST) build runner
	@s=0; $(RUNNER) pnpm test:unit || s=$$?; $(TEST_CLEAN) >/dev/null 2>&1; exit $$s

test-integration: ## Vitest de integración contra PocketBase efímeros (uno por suite) + Mailpit
	@$(TEST_CLEAN) >/dev/null 2>&1; $(TEST) build runner
	@s=0; $(RUNNER_DEPS) pnpm test:integration || s=$$?; $(TEST_CLEAN) >/dev/null 2>&1; exit $$s

test-e2e: ## Playwright contra la imagen de producción (servicio gantt-pm de compose.test)
	@$(TEST_CLEAN) >/dev/null 2>&1; $(TEST) build runner gantt-pm
	@s=0; \
	  $(TEST) up -d --wait --wait-timeout 120 gantt-pm && $(RUNNER_DEPS) pnpm test:e2e || s=$$?; \
	  if [ $$s -ne 0 ]; then $(TEST) logs --no-color --tail=50 gantt-pm; fi; \
	  $(TEST_CLEAN) >/dev/null 2>&1; exit $$s

test: test-unit test-integration test-e2e ## Todo: unit + integración + e2e (lo mismo que corre CI)

# --- Documentación ---------------------------------------------------------------

docs-check: ## Chequeo mecánico de la documentación contra el código (targets, variables, links, versiones, capturas)
	@$(TEST_CLEAN) >/dev/null 2>&1; $(TEST) build runner
	@s=0; $(RUNNER) node scripts/docs-check.mjs || s=$$?; $(TEST_CLEAN) >/dev/null 2>&1; exit $$s

docs-sync: ## Sincroniza la documentación con el código y abre el PR (corre en el host con Claude Code; ARGS="--dry-run" o "--full")
	@command -v claude >/dev/null || { echo "Falta la CLI de Claude Code (claude) en el host." >&2; exit 1; }
	claude "/gantt-chart-docs-sync $(ARGS)"

# --- Repo -----------------------------------------------------------------------

repo-clean: ## Deja GitHub y el checkout local en un main limpio (corre en el host con git y gh; dry-run, ARGS="--apply" aplica)
	@command -v gh >/dev/null || { echo "Falta la CLI de GitHub (gh) en el host." >&2; exit 1; }
	node scripts/repo-cleanup.mjs --root "$$(cd "$$(git rev-parse --path-format=absolute --git-common-dir)/.." && pwd)" $(ARGS)

# --- Producción -----------------------------------------------------------------

build: ## Construye la imagen de producción gantt-pm:latest
	docker build -f docker/Dockerfile --target runtime -t $(IMAGE) .

up: require-env ## Levanta la imagen de producción en local con docker/compose.yml (puerto HTTP_PORT)
	$(PROD) up -d --no-build --wait --wait-timeout 120
	@$(PROD) ps

backup-now: require-env ## Backup inmediato de producción vía POST /api/backups (requiere make up)
	$(PROD) exec -T app /pb/backup-now.sh

# Restore de producción. Para el stack, guarda el estado actual en pb_data/backups/pre-restore-*.tar.gz,
# reemplaza pb_data por el contenido del zip y vuelve a levantar. Ver docs/operacion.md.
restore: require-env ## Restaura un backup en producción: make restore BACKUP=archivo.zip [CONFIRM=1]
	@test -n "$(BACKUP)" || { echo "Uso: make restore BACKUP=ruta/al/backup.zip [CONFIRM=1]" >&2; exit 1; }
	@test -f "$(BACKUP)" || { echo "ERROR: no existe el archivo $(BACKUP)" >&2; exit 1; }
	@if [ "$(CONFIRM)" != "1" ]; then \
	  echo "Esto REEMPLAZA todos los datos de producción por los de $(BACKUP)."; \
	  echo "El estado actual se guarda antes en pb_data/backups/pre-restore-*.tar.gz."; \
	  printf 'Escribí "restaurar" para continuar: '; read answer; \
	  [ "$$answer" = "restaurar" ] || { echo "Cancelado."; exit 1; }; \
	fi
	$(PROD) stop app
	@$(PROD) run --rm --no-deps -T --entrypoint /bin/sh \
	  -v "$(abspath $(BACKUP)):/restore/backup.zip:ro" \
	  -v "$(CURDIR)/docker/restore.sh:/restore/restore.sh:ro" \
	  app /restore/restore.sh \
	  || { echo "ERROR: el restore falló; la app sigue parada. Revisá el mensaje de arriba." >&2; exit 1; }
	$(PROD) up -d --no-build --wait --wait-timeout 120
	@$(PROD) ps
