/**
 * Convención ruta → pantalla (docs/ui-ux.md §10).
 *
 * - Cada pantalla define sus search params con Zod en `src/features/<pantalla>/search.ts`; la ruta los importa para
 *   `validateSearch`. Las features nunca importan `src/routes`.
 * - La ruta le pasa a la pantalla los path params, `search` (validado, con defaults) y `onSearchChange`.
 * - Para ir a otra pantalla, las features usan `Link` / `useNavigate` de @tanstack/react-router con rutas tipadas.
 */

export interface SearchChangeOptions {
  /**
   * `true` (por defecto): reemplaza la entrada del historial del navegador (filtros, zoom, selección).
   * `false`: agrega una entrada, para cambios que el usuario espera deshacer con "Atrás" (Gantt ↔ Lista).
   */
  replace?: boolean;
}

export interface ScreenProps<Search> {
  /** Search params validados por la ruta. */
  search: Search;
  /** Mezcla `patch` con los search params actuales y navega. `undefined` en una clave la quita de la URL. */
  onSearchChange: (patch: Partial<Search>, options?: SearchChangeOptions) => void;
}
