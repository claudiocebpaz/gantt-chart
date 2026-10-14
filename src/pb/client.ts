import PocketBase, { type RecordModel } from 'pocketbase';

/**
 * Cliente único de PocketBase. Mismo origen: en producción PocketBase sirve la app desde pb_public; en desarrollo Vite
 * hace proxy de /api (vite.config.ts). El SDK resuelve '/' contra window.location.origin.
 * La sesión se guarda en localStorage (LocalAuthStore por defecto, sincronizada entre pestañas).
 */
export const pb = new PocketBase('/');

/** Registro de la colección `users` (auth) según el contrato de la Fase 2. */
export interface UserRecord extends RecordModel {
  email: string;
  name: string;
  /** Nombre del archivo de avatar ('' si no tiene). */
  avatar: string;
  role: 'admin' | 'member';
  disabled: boolean;
}
