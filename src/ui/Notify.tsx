import { useContext, useMemo } from 'react';
import { svarContext, type SvarNoticeType } from './internal/svar';

export type NotifyKind = 'success' | 'info' | 'warning' | 'error';

export interface Notify {
  success: (text: string) => void;
  info: (text: string) => void;
  warning: (text: string) => void;
  error: (text: string) => void;
}

/** Duraciones de docs/ui-ux.md §4.2. */
export const NOTIFY_DURATIONS: Record<NotifyKind, number> = {
  success: 3500,
  info: 5000,
  warning: 7000,
  error: 8000,
};

const SVAR_TYPE: Record<NotifyKind, SvarNoticeType> = {
  success: 'success',
  info: 'info',
  warning: 'warning',
  error: 'danger',
};

/**
 * Toasts (arriba a la derecha, debajo del header). Usa `showNotice` de los Globals de SVAR, que instala AppProviders.
 * Lo que ya se ve en pantalla no se notifica; los errores de un formulario abierto van a su Alert.
 */
export function useNotify(): Notify {
  const helpers = useContext(svarContext.helpers);
  return useMemo(() => {
    const show = (kind: NotifyKind) => (text: string) => {
      if (!helpers.showNotice) {
        if (import.meta.env.DEV) console.warn('useNotify fuera de <AppProviders>:', text);
        return;
      }
      helpers.showNotice({ type: SVAR_TYPE[kind], text, expire: NOTIFY_DURATIONS[kind] });
    };
    return { success: show('success'), info: show('info'), warning: show('warning'), error: show('error') };
  }, [helpers]);
}
