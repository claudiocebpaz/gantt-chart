/**
 * Preferencia de tema (sistema / claro / oscuro) como store externo: se lee con useSyncExternalStore, se guarda en
 * localStorage y sigue a `prefers-color-scheme` cuando la preferencia es "system".
 * El script inline de index.html aplica el mismo cálculo antes de pintar, para que no haya destello.
 */

export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'gantt-pm:theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';

function isPreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function readStoredPreference(): ThemePreference {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isPreference(value) ? value : 'system';
  } catch {
    return 'system';
  }
}

function systemPrefersDark(): boolean {
  try {
    return window.matchMedia(DARK_QUERY).matches;
  } catch {
    return false;
  }
}

export function resolveTheme(preference: ThemePreference, systemDark: boolean): ResolvedTheme {
  if (preference === 'system') return systemDark ? 'dark' : 'light';
  return preference;
}

let preference: ThemePreference = typeof window === 'undefined' ? 'system' : readStoredPreference();
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function setThemePreference(next: ThemePreference): void {
  preference = next;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // Sin almacenamiento (modo privado, bloqueado): la preferencia vale para esta sesión.
  }
  emit();
}

export function getThemePreference(): ThemePreference {
  return preference;
}

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  let mql: MediaQueryList | null = null;
  try {
    mql = window.matchMedia(DARK_QUERY);
    mql.addEventListener('change', listener);
  } catch {
    mql = null;
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === THEME_STORAGE_KEY) {
      preference = readStoredPreference();
      emit();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    mql?.removeEventListener('change', listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** Snapshot primitivo para useSyncExternalStore: "<preferencia>:<resuelto>". */
export function getThemeSnapshot(): `${ThemePreference}:${ResolvedTheme}` {
  return `${preference}:${resolveTheme(preference, systemPrefersDark())}`;
}

/** Aplica el tema al documento: lo leen las variables --app-* de theme.css. */
export function applyThemeToDocument(theme: ResolvedTheme): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
}
