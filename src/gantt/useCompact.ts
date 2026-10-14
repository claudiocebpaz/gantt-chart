import { type RefObject, useLayoutEffect, useState } from 'react';

/**
 * Ancho del Gantt o la Lista por debajo del cual se muestran solo las columnas esenciales (docs/ui-ux.md §7.1: en
 * celular, solo el nombre). Se mide el contenedor y no la ventana: con la barra lateral abierta, una tablet chica
 * deja menos lugar que el ancho de la pantalla.
 */
export const COMPACT_WIDTH = 600;

/** ¿El contenedor mide menos de `COMPACT_WIDTH`? Se actualiza al cambiar de tamaño. */
export function useCompact(ref: RefObject<HTMLElement | null>): boolean {
  const [compact, setCompact] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const width = el.getBoundingClientRect().width;
      if (width > 0) setCompact(width < COMPACT_WIDTH);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return compact;
}
