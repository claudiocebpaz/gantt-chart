import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// TZ con cambio de horario a medianoche: el peor caso para fechas date-only.
// Se fija acá (proceso principal, antes de crear workers) y además en los scripts de package.json.
const TEST_TZ = 'America/Santiago';
process.env.TZ = TEST_TZ;

// Browser mode compartido por `ui` y `svar-contract`: Chromium headless vía Playwright.
function browserMode(name: string) {
  return {
    enabled: true,
    headless: true,
    provider: playwright({
      contextOptions: { timezoneId: TEST_TZ },
    }),
    // Nombre explícito para que `--project ui` / `--project svar-contract` filtre sin comodines.
    instances: [{ browser: 'chromium' as const, name }],
  };
}

export default defineConfig({
  // En Vitest 5 los proyectos inline heredan plugins y resolve del root.
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
  },
  // Browser mode: pre-bundle de entrada todo lo que importan la app y los tests de ui/svar-contract.
  // Si Vite descubre una dependencia a mitad de la corrida, recarga la página y fallan tests en masa
  // (o quedan dos copias de React). Al agregar un import de un paquete nuevo en src/, sumarlo acá.
  optimizeDeps: {
    include: [
      'react',
      'react/jsx-runtime',
      'react/jsx-dev-runtime',
      'react-dom',
      'react-dom/client',
      '@tanstack/react-router',
      'zustand',
      'zustand/react/shallow',
      'zod',
      'pocketbase',
      '@svar-ui/react-core',
      '@svar-ui/react-menu',
      '@svar-ui/react-toolbar',
      '@svar-ui/react-gantt',
      '@svar-ui/react-grid',
      '@svar-ui/core-locales',
      '@testing-library/react',
    ],
  },
  test: {
    // Sin `include` ni `setupFiles` en el root: cada proyecto define los suyos
    // (en v5 los arrays del root se concatenan con los del proyecto).
    coverage: {
      provider: 'v8',
      include: ['core/**/*.ts'],
      reporter: ['text', 'html'],
      thresholds: {
        // AGENTS §11: mínimo 90% de líneas y ramas en /core/domain. Falla si no se cumple.
        'core/domain/**': {
          lines: 90,
          branches: 90,
        },
      },
    },
    projects: [
      {
        test: {
          name: 'core',
          environment: 'node',
          include: ['tests/core/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'scripts',
          environment: 'node',
          include: ['tests/scripts/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'ui',
          include: ['tests/ui/**/*.test.tsx'],
          setupFiles: ['tests/ui/setup.ts'],
          browser: browserMode('ui'),
        },
      },
      {
        test: {
          name: 'svar-contract',
          include: ['tests/svar-contract/**/*.test.tsx'],
          setupFiles: ['tests/svar-contract/setup.ts'],
          browser: browserMode('svar-contract'),
        },
      },
      {
        test: {
          name: 'integration',
          environment: 'node',
          include: ['tests/integration/**/*.test.ts'],
          // Cada archivo levanta su propio PocketBase efímero: uno a la vez.
          fileParallelism: false,
          // El realtime del SDK de PocketBase usa `EventSource`, que en Node 22 y 24 existe solo
          // detrás de este flag (Node ≥ 22.3). Sin él, los tests de realtime no pueden conectarse.
          execArgv: ['--experimental-eventsource'],
          testTimeout: 60_000,
          hookTimeout: 120_000,
        },
      },
    ],
  },
});
