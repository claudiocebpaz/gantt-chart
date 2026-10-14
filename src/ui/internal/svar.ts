/**
 * Acceso tipado a la superficie de SVAR Core que está documentada pero no declarada en los tipos instalados.
 *
 * `context` (con `helpers`, `theme`, `i18n` y `fieldId`) se exporta en el JS de @svar-ui/react-core 2.6.1 y está
 * documentado en la skill (`core/globals.md`, `core/locale.md`), pero `types/index.d.ts` no lo declara.
 * El cast describe exactamente la forma del objeto en `src/context.js` del paquete. Registrado en SVAR_SURFACE.md.
 */
import * as SvarCore from '@svar-ui/react-core';
import type { Context } from 'react';

export type SvarNoticeType = '' | 'info' | 'warning' | 'success' | 'danger';

export interface SvarNoticeMessage {
  id?: string | number;
  text?: string;
  type?: SvarNoticeType;
  /** Milisegundos; -1 la deja hasta que se cierre a mano. Por defecto 5100. */
  expire?: number;
}

export interface SvarHelpers {
  showNotice?: (msg: SvarNoticeMessage) => void;
  showModal?: (msg: { title?: string; message?: unknown; buttons?: boolean | string[] }) => Promise<unknown>;
}

interface SvarContexts {
  helpers: Context<SvarHelpers>;
  theme: Context<string>;
  i18n: Context<unknown>;
  fieldId: Context<string | number | null>;
}

export const svarContext = (SvarCore as unknown as { context: SvarContexts }).context;
