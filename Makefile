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
.PHONY: help dev down seed test test-unit test-integration test-e2e build up backup-now logs shell-pb lint typecheck

help: ## Lista los targets disponibles
	@echo "Uso: make <target>"
	@grep -E '^[a-zA-Z0-9_-]+:.*## ' $(MAKEFILE_LIST) | \
	  sed -E 's/^([a-zA-Z0-9_-]+):.*## (.*)$$/\1|\2/' | \
	  while IFS='|' read -r target desc; do printf '  %-18s %s\n' "$$target" "$$desc"; done

.env:
	cp .env.example .env
	@echo "Se creó .env desde .env.example: revisá puertos y secretos antes de usarlo en serio."

# --- Desarrollo ---------------------------------------------------------------

dev: .env ## Levanta el entorno de desarrollo (PocketBase, Vite con hot reload y Mailpit)
	$(DEV) up -d --build --wait --wait-timeout 180
	@$(DEV) ps

down: .env ## Baja el entorno de desarrollo y el de producción local (conserva los datos)
	$(DEV) down --remove-orphans
	$(PROD) down --remove-orphans

seed: .env ## Carga los datos de ejemplo en el PocketBase de desarrollo (lo completa la Fase 2)
	@test -f scripts/seed.ts || { echo "scripts/seed.ts todavía no existe: lo agrega la Fase 2." >&2; exit 1; }
	$(DEV) exec web node scripts/seed.ts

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

test-unit: ## Vitest: core (con cobertura) + ui + svar-contract (browser mode)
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

# --- Producción -----------------------------------------------------------------

build: ## Construye la imagen de producción gantt-pm:latest
	docker build -f docker/Dockerfile --target runtime -t $(IMAGE) .

up: .env ## Levanta la imagen de producción en local con docker/compose.yml (puerto HTTP_PORT)
	$(PROD) up -d --no-build --wait --wait-timeout 120
	@$(PROD) ps

backup-now: ## Backup inmediato de producción vía POST /api/backups (lo completan las Fases 2/7)
	@echo "Pendiente: la Fase 2/7 implementa este target con POST /api/backups" >&2
	@echo "(autentica como superuser con PB_SUPERUSER_* y usa curl + jq dentro del contenedor app)." >&2
	@exit 1
