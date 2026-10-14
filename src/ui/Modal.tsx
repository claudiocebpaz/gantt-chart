import { Modal as SvarModal, Portal } from '@svar-ui/react-core';
import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';
import { IconButton } from './IconButton';
import { cx, focusableWithin, svarListOpen, trapTab } from './internal/dom';

export interface ModalProps {
  open: boolean;
  title: string;
  /** Cerrar: botón ×, Esc o Cancelar. */
  onClose: () => void;
  children: ReactNode;
  /** Acciones al pie (Cancelar a la izquierda del primario). */
  footer?: ReactNode;
  /** sm 400 px, md 480 px (por defecto), lg 640 px. */
  size?: 'sm' | 'md' | 'lg';
  /** Texto bajo el título, conectado con aria-describedby. */
  description?: ReactNode;
  /**
   * Dónde va el foco al abrir: `first` (primer control, por defecto), `footer-first` (primer botón del pie, por
   * ejemplo Cancelar en confirmaciones destructivas) o `footer-last` (botón de confirmación).
   */
  initialFocus?: 'first' | 'footer-first' | 'footer-last';
  /** Oculta el botón × (por ejemplo mientras se envía). */
  hideClose?: boolean;
}

/**
 * Modal centrado sobre el Modal de SVAR (fondo, ventana y Esc), renderizado en Portal (hereda tema y locale).
 * Agrega rol dialog, aria-modal, título conectado, foco inicial, foco atrapado y devolución del foco al cerrar.
 */
export function Modal(props: ModalProps) {
  if (!props.open) return null;
  return <OpenModal {...props} />;
}

function OpenModal({
  title,
  onClose,
  children,
  footer,
  size = 'md',
  description,
  initialFocus = 'first',
  hideClose = false,
}: ModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  return (
    <Portal>
      <SvarModal
        buttons={false}
        onCancel={() => {
          // Esc con una lista desplegable abierta cierra la lista, no el modal.
          if (!svarListOpen()) onCloseRef.current();
        }}
      >
        <div
          ref={dialogRef}
          className={cx('app-modal', `app-modal--${size}`)}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={description ? descriptionId : undefined}
          tabIndex={-1}
          onKeyDown={(event) => {
            if (dialogRef.current) trapTab(dialogRef.current, event);
          }}
        >
          <div className="app-modal__header">
            <h2 className="app-modal__title" id={titleId}>
              {title}
            </h2>
            {hideClose ? null : <IconButton icon="close" label="Cerrar" size="sm" onClick={() => onCloseRef.current()} />}
          </div>
          {description ? (
            <p className="app-modal__description" id={descriptionId}>
              {description}
            </p>
          ) : null}
          <div className="app-modal__body">{children}</div>
          {footer ? <div className="app-modal__footer">{footer}</div> : null}
          <InitialFocus dialogRef={dialogRef} initialFocus={initialFocus} />
        </div>
      </SvarModal>
    </Portal>
  );
}

/**
 * Foco inicial. Va adentro del Modal de SVAR para montarse junto con él (el Portal monta su contenido un render
 * después), y espera un frame porque SVAR enfoca su fondo en un efecto al montar.
 */
function InitialFocus({
  dialogRef,
  initialFocus,
}: {
  dialogRef: RefObject<HTMLDivElement | null>;
  initialFocus: NonNullable<ModalProps['initialFocus']>;
}) {
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      const footerButtons = Array.from(
        dialog.querySelectorAll<HTMLElement>('.app-modal__footer button:not([disabled])'),
      );
      const bodyFirst = focusableWithin(dialog.querySelector<HTMLElement>('.app-modal__body') ?? dialog)[0];
      const target =
        initialFocus === 'footer-first'
          ? footerButtons[0]
          : initialFocus === 'footer-last'
            ? footerButtons[footerButtons.length - 1]
            : (bodyFirst ?? footerButtons[footerButtons.length - 1]);
      (target ?? dialog).focus();
    });
    return () => cancelAnimationFrame(frame);
    // Solo al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
