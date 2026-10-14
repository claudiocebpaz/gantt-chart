// @ts-check
import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// ---------------------------------------------------------------------------
// Fronteras de arquitectura (AGENTS §7, §8.1, §9, §10).
// Ojo: cuando dos objetos de config setean la misma regla, el último reemplaza al
// anterior entero. Por eso cada bloque de `no-restricted-imports` lleva su lista completa.
// ---------------------------------------------------------------------------

const SVAR = {
  regex: '^@svar-ui/',
  message: 'SVAR solo se importa en src/gantt (Gantt y Grid) y src/ui (Core). AGENTS §8.1.',
};

const CORE_FRAMEWORKS = {
  regex: '^(react|react-dom|pocketbase)(/.*)?$',
  message: '/core es TypeScript puro: no importa React ni el SDK de PocketBase. AGENTS §10.',
};

const CORE_SVAR = {
  regex: '^@svar-ui/',
  message: '/core es TypeScript puro: no importa SVAR. AGENTS §10.',
};

const CORE_TO_SRC = {
  // Alias `@/…` y rutas relativas que salen de /core hacia /src.
  regex: '^(@/|(\\.\\./)+src(/|$))',
  message: '/core no importa nada de /src. AGENTS §7.',
};

const SCREENS_TO_PB = {
  // Alias `@/pb` y relativos que llegan a src/pb desde features/layout.
  regex: '^(@/pb(/|$)|(\\.\\./)+pb(/|$)|(\\.\\./)+src/pb(/|$))',
  message: 'Las pantallas no hablan con PocketBase: usan acciones del store. AGENTS §3.',
};

const SCREENS_SVAR = {
  regex: '^@svar-ui/',
  message: '/features y /layout usan componentes de src/ui y src/gantt, nunca SVAR directo. AGENTS §9.',
};

export default defineConfig(
  globalIgnores([
    'dist/**',
    'pb_public/**',
    'pb_data/**',
    'coverage/**',
    'test-results/**',
    'playwright-report/**',
    'blob-report/**',
    '.claude/**',
    'docs/**',
    // Generado por TanStack Router; se commitea pero no se lintea.
    'src/routeTree.gen.ts',
    // Migraciones y hooks corren en el runtime JS de PocketBase (goja), no en Node ni en el navegador.
    'pb_migrations/**',
    'pb_hooks/**',
  ]),

  // Base: JS recomendado + typescript-eslint con chequeo de tipos.
  {
    files: ['**/*.{ts,tsx,js,mjs,cjs}'],
    extends: [js.configs.recommended, tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },

  // Archivos JS sueltos (este config): sin type checking.
  {
    files: ['**/*.{js,mjs,cjs}'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: {
      globals: globals.node,
    },
  },

  // React: reglas de hooks en la app y en los tests de componentes.
  {
    files: ['src/**/*.{ts,tsx}', 'tests/ui/**/*.{ts,tsx}', 'tests/svar-contract/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
    languageOptions: {
      globals: globals.browser,
    },
  },

  // Frontera global: SVAR fuera de src/gantt y src/ui está prohibido.
  // Los tests de contrato de SVAR sí lo importan (son su razón de ser).
  {
    files: ['**/*.{ts,tsx,js,mjs,cjs}'],
    ignores: ['src/gantt/**', 'src/ui/**', 'tests/svar-contract/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [SVAR] }],
    },
  },

  // /core: TS puro.
  {
    files: ['core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [CORE_FRAMEWORKS, CORE_SVAR, CORE_TO_SRC] },
      ],
    },
  },

  // Pantallas y layout: ni SVAR ni PocketBase directo.
  {
    files: ['src/features/**/*.{ts,tsx}', 'src/layout/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [SCREENS_SVAR, SCREENS_TO_PB] }],
    },
  },
);
