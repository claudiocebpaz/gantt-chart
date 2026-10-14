import { Globals, Locale, Willow, WillowDark } from '@svar-ui/react-core';
import { useLayoutEffect, useSyncExternalStore, type ReactNode } from 'react';
import { ConfirmProvider } from './ConfirmAction';
import { esCoreWords } from './locale';
import './styles';
import {
  applyThemeToDocument,
  getThemeSnapshot,
  setThemePreference,
  subscribeTheme,
  type ResolvedTheme,
  type ThemePreference,
} from './theme';

export type { ResolvedTheme, ThemePreference } from './theme';

/** Preferencia de tema actual (sistema/claro/oscuro), el tema resuelto y cómo cambiarla. */
export function useThemePreference(): {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  setPreference: (next: ThemePreference) => void;
} {
  const snapshot = useSyncExternalStore(subscribeTheme, getThemeSnapshot, getThemeSnapshot);
  const [preference, resolved] = snapshot.split(':') as [ThemePreference, ResolvedTheme];
  return { preference, resolved, setPreference: setThemePreference };
}

export interface ThemeProviderProps {
  children: ReactNode;
  /** Fija el tema e ignora la preferencia guardada (tests, capturas). */
  forceTheme?: ResolvedTheme;
}

/**
 * Tema de SVAR (Willow / WillowDark, siempre con `fonts={false}`: nada se pide a cdn.svar.dev) y `data-theme` en
 * <html> para las variables --app-*. Cambiar de tema re-monta el subárbol (docs/ui-ux.md §2.5).
 */
export function ThemeProvider({ children, forceTheme }: ThemeProviderProps) {
  const { resolved: preferred } = useThemePreference();
  const theme = forceTheme ?? preferred;

  useLayoutEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  return theme === 'dark' ? (
    <WillowDark fonts={false}>{children}</WillowDark>
  ) : (
    <Willow fonts={false}>{children}</Willow>
  );
}

export interface AppProvidersProps {
  children: ReactNode;
  forceTheme?: ResolvedTheme;
}

/**
 * Todo lo que necesita la UI alrededor de la app: locale es de SVAR, tema, `Globals` (toasts) y confirmaciones.
 * Va una sola vez en la raíz (main.tsx) y en cada test de componente.
 */
export function AppProviders({ children, forceTheme }: AppProvidersProps) {
  return (
    <Locale words={esCoreWords}>
      <ThemeProvider forceTheme={forceTheme}>
        <Globals>
          <ConfirmProvider>{children}</ConfirmProvider>
        </Globals>
      </ThemeProvider>
    </Locale>
  );
}
