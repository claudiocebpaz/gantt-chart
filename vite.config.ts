import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Destino del proxy de desarrollo. En compose.dev es el servicio `pocketbase`.
const pbTarget = process.env.PB_PROXY_TARGET ?? 'http://pocketbase:8090';

export default defineConfig({
  // tanstackRouter tiene que ir antes que react() (genera el árbol y el code splitting).
  plugins: [tanstackRouter({ target: 'react', autoCodeSplitting: true }), react()],
  resolve: {
    // Vite 8 resuelve los `paths` de tsconfig (@core/*, @/*) sin plugin extra.
    tsconfigPaths: true,
  },
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    proxy: {
      // API REST, batch y realtime (SSE) de PocketBase.
      '/api': { target: pbTarget, changeOrigin: true },
      // Admin UI de PocketBase. Regex para no capturar rutas internas de Vite que empiezan con "/__".
      '^/_/': { target: pbTarget, changeOrigin: true },
    },
  },
  preview: {
    host: true,
    port: 4173,
    strictPort: true,
  },
});
