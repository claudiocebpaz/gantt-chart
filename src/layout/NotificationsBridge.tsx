import { useEffect, useRef } from 'react';
import { useNotifications } from '@/store/notifications';
import { useNotify } from '@/ui';

/**
 * Puente entre la cola de avisos del store (`useNotifications`, donde empujan el sync engine y las pantallas) y los
 * toasts de `/src/ui` (docs/ui-ux.md §4.2). Va una sola vez en el shell.
 *
 * Cada aviso se muestra y se saca de la cola en el acto: el toast maneja su propia duración. Así, si el shell se
 * vuelve a montar (por ejemplo al cambiar de tema), no se repite ninguno; y lo que llegó sin el shell montado (en
 * /login, por ejemplo) se muestra apenas se monta.
 */
export function NotificationsBridge() {
  const items = useNotifications((s) => s.items);
  const dismiss = useNotifications((s) => s.dismiss);
  const notify = useNotify();
  // En StrictMode el efecto corre dos veces con la misma lista: no se muestra dos veces el mismo aviso.
  const shown = useRef(new Set<string>());

  useEffect(() => {
    for (const item of items) {
      if (shown.current.has(item.id)) continue;
      shown.current.add(item.id);
      notify[item.kind](item.text);
      dismiss(item.id);
    }
  }, [items, notify, dismiss]);

  return null;
}
