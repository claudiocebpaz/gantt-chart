import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert } from './Alert';
import { Button } from './Button';
import { Modal } from './Modal';

export interface ConfirmActionProps {
  open: boolean;
  /** Pregunta con el objeto: "¿Desactivar a Ana Pérez?". */
  title: string;
  /** Consecuencia en una o dos frases. */
  message?: ReactNode;
  /** Verbo de la acción: "Desactivar", "Revertir". */
  confirmLabel: string;
  /** Texto mientras confirma ("Desactivando…"). */
  confirmingLabel?: string;
  cancelLabel?: string;
  /** `danger` si destruye o quita acceso: el foco inicial va a Cancelar. */
  tone?: 'primary' | 'danger';
  /** Si devuelve una promesa, el botón muestra `loading` hasta que termine; si falla, el error queda en el modal. */
  onConfirm: () => void | Promise<unknown>;
  onCancel: () => void;
  /** Contenido extra (por ejemplo la lista de conflictos al revertir). */
  children?: ReactNode;
  /** Error a mostrar (si lo maneja la pantalla). */
  error?: string | null;
}

const GENERIC_ERROR = 'Algo salió mal. Probá de nuevo en un rato.';

/** Confirmación de acciones irreversibles o con impacto en otros (docs/ui-ux.md §4.3). */
export function ConfirmAction({
  open,
  title,
  message,
  confirmLabel,
  confirmingLabel,
  cancelLabel = 'Cancelar',
  tone = 'primary',
  onConfirm,
  onCancel,
  children,
  error,
}: ConfirmActionProps) {
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function confirm() {
    setFailure(null);
    const result = onConfirm();
    if (!(result instanceof Promise)) return;
    setPending(true);
    try {
      await result;
    } catch (err) {
      setFailure(err instanceof Error && err.message ? err.message : GENERIC_ERROR);
    } finally {
      setPending(false);
    }
  }

  const shownError = error ?? failure;

  // Cancelar, ×, Esc: el error de un intento anterior no tiene que reaparecer al volver a abrir.
  const cancel = () => {
    if (pending) return;
    setFailure(null);
    onCancel();
  };

  return (
    <Modal
      open={open}
      title={title}
      size="sm"
      onClose={cancel}
      hideClose={pending}
      initialFocus={tone === 'danger' ? 'footer-first' : 'footer-last'}
      footer={
        <>
          <Button variant="secondary" disabled={pending} onClick={cancel}>
            {cancelLabel}
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            loading={pending}
            loadingLabel={confirmingLabel}
            onClick={() => void confirm()}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {message ? <div className="app-confirm__message">{message}</div> : null}
      {children}
      {shownError ? <Alert tone="danger">{shownError}</Alert> : null}
    </Modal>
  );
}

/* ------------------------------------------------------------------------- */
/* useConfirm: confirmación imperativa                                        */
/* ------------------------------------------------------------------------- */

export interface ConfirmOptions {
  title: string;
  message?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

/** Lo instala AppProviders. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((value: boolean) => void) | null>(null);

  const confirm = useCallback<ConfirmFn>((options) => {
    resolver.current?.(false);
    setRequest(options);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const settle = useCallback((value: boolean) => {
    resolver.current?.(value);
    resolver.current = null;
    setRequest(null);
  }, []);

  const value = useMemo(() => confirm, [confirm]);

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      <ConfirmAction
        open={request !== null}
        title={request?.title ?? ''}
        message={request?.message}
        confirmLabel={request?.confirmLabel ?? ''}
        cancelLabel={request?.cancelLabel}
        tone={request?.tone}
        onConfirm={() => settle(true)}
        onCancel={() => settle(false)}
      />
    </ConfirmContext.Provider>
  );
}

/**
 * `const confirm = useConfirm(); if (await confirm({...})) …` — resuelve true al confirmar y false al cancelar.
 * Para confirmaciones con contenido propio o que esperan al servidor, usar <ConfirmAction>.
 */
export function useConfirm(): ConfirmFn {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error('useConfirm necesita <AppProviders>.');
  return confirm;
}
