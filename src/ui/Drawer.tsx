import { Portal, SideArea } from '@svar-ui/react-core';
import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';
import { IconButton } from './IconButton';
import { focusableWithin, svarListOpen } from './internal/dom';

export interface DrawerProps {
  open: boolean;
  title: string;
  /** Cerrar: botón ×, Esc con el foco adentro o clic afuera. */
  onClose: () => void;
  children: ReactNode;
  /** Pie fijo (acciones). */
  footer?: ReactNode;
  /** Junto al título (por ejemplo un Tag con el tipo de tarea). */
  headerExtra?: ReactNode;
  /** Ancho en px en escritorio (por defecto 440). En < 600 px ocupa todo el ancho. */
  width?: number;
  /** Si es false, el foco no se mueve al abrir (por ejemplo al cambiar de tarea con el drawer abierto). */
  autoFocus?: boolean;
}

/**
 * Panel lateral derecho no modal (el contenido de atrás sigue usable) sobre el SideArea de SVAR.
 * Va en Portal dentro de una capa fija propia, así ocupa el alto de la ventana.
 */
export function Drawer(props: DrawerProps) {
  if (!props.open) return null;
  return <OpenDrawer {...props} />;
}

function OpenDrawer({ title, onClose, children, footer, headerExtra, width = 440, autoFocus = true }: DrawerProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      // Devuelve el foco solo si quedó "perdido" (estaba adentro del drawer, que ya no existe). Si el usuario hizo
      // clic en otro lado de la pantalla, el foco se queda ahí.
      const active = document.activeElement;
      const lost = !active || active === document.body || !active.isConnected;
      if (previous?.isConnected && lost) previous.focus();
    };
  }, []);

  // El clic afuera de SideArea también llega desde un modal abierto encima (por ejemplo "¿Descartar cambios?"):
  // en ese caso no se cierra el drawer.
  const handleOutside = () => {
    if (document.querySelector('[aria-modal="true"]')) return;
    onCloseRef.current();
  };

  return (
    <Portal>
      <div className="app-drawer-layer" style={{ ['--app-drawer-width' as string]: `${width}px` }}>
        <SideArea onCancel={handleOutside}>
          <div
            ref={panelRef}
            className="app-drawer"
            role="dialog"
            aria-modal="false"
            aria-labelledby={titleId}
            tabIndex={-1}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && !event.defaultPrevented && !svarListOpen()) {
                event.stopPropagation();
                onCloseRef.current();
              }
            }}
          >
            <div className="app-drawer__header">
              <div className="app-drawer__heading">
                {headerExtra}
                <h2 className="app-drawer__title" id={titleId}>
                  {title}
                </h2>
              </div>
              <IconButton icon="close" label="Cerrar panel" size="sm" onClick={() => onCloseRef.current()} />
            </div>
            <div className="app-drawer__body">{children}</div>
            {footer ? <div className="app-drawer__footer">{footer}</div> : null}
            {autoFocus ? <DrawerInitialFocus panelRef={panelRef} /> : null}
          </div>
        </SideArea>
      </div>
    </Portal>
  );
}

/** Foco inicial en el primer control del cuerpo; se monta con el panel (el Portal lo monta un render después). */
function DrawerInitialFocus({ panelRef }: { panelRef: RefObject<HTMLDivElement | null> }) {
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const body = panel.querySelector<HTMLElement>('.app-drawer__body');
      (focusableWithin(body ?? panel)[0] ?? panel).focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [panelRef]);
  return null;
}
