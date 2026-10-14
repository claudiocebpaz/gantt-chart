// Cola de avisos para el usuario. El sync engine empuja acá los errores de guardado; las pantallas,
// lo que necesiten. El layout la muestra con el `Notify` de /src/ui (cableado de la Fase 6).
import type { Notification, NotificationKind } from '@core/sync';
import { create } from 'zustand';

export type { NotificationKind };

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  /** Texto en español, listo para mostrar. */
  text: string;
}

export interface NotificationsState {
  /** Del más viejo al más nuevo. */
  items: AppNotification[];
  /** Agrega un aviso y devuelve su id. */
  push: (notification: Notification) => string;
  dismiss: (id: string) => void;
  clear: () => void;
}

let sequence = 0;

export const useNotifications = create<NotificationsState>()((set) => ({
  items: [],
  push: (notification) => {
    sequence += 1;
    const id = `n${sequence}`;
    set((s) => ({ items: [...s.items, { id, kind: notification.kind, text: notification.text }] }));
    return id;
  },
  dismiss: (id) => set((s) => ({ items: s.items.filter((n) => n.id !== id) })),
  clear: () => set({ items: [] }),
}));

/** Atajo para empujar un aviso desde fuera de React (lo usa el sync engine como `Notifier`). */
export function pushNotification(notification: Notification): string {
  return useNotifications.getState().push(notification);
}
