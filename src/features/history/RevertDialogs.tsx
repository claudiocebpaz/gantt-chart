import type { ChangesetEntry } from '@core/sync';
import { Alert, Avatar, Button, ConfirmAction, Modal } from '@/ui';
import { authorName, type ConflictRow, type ConflictSummary, lowerFirst, toIsoTimestamp } from './model';

const whenFormat = new Intl.DateTimeFormat('es-AR', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** El cambio sobre el que se pregunta: autor, resumen y cuándo. */
function ChangeQuote({ entry }: { entry: ChangesetEntry }) {
  const user = entry.author ?? { id: entry.user, name: authorName(entry) };
  return (
    <figure className="history-quote">
      <Avatar user={user} size={24} decorative />
      <figcaption className="history-quote__text">
        <strong>{authorName(entry)}</strong> {lowerFirst(entry.summary)}
        {entry.created ? (
          <span className="history-quote__when">{whenFormat.format(new Date(toIsoTimestamp(entry.created)))}</span>
        ) : null}
      </figcaption>
    </figure>
  );
}

function ConflictList({ rows }: { rows: ConflictRow[] }) {
  return (
    <ul className="history-conflicts">
      {rows.map((c) => (
        <li key={c.key}>
          <strong>{c.title}</strong>: {c.what}
          {c.by ? (
            <span className="history-conflicts__by">
              {' '}
              ({c.by.name}, {c.by.date})
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export interface RevertConfirmProps {
  entry: ChangesetEntry;
  conflicts: ConflictSummary;
  onConfirm: () => Promise<void>;
  onCancel: () => void;
}

/**
 * Confirmación de revertir (docs/ui-ux.md §6.8). Sin conflictos es una confirmación simple. Si algo cambió después,
 * lo explica: lo que revertir va a pisar (el botón pasa a "Revertir igual", danger, con el foco en Cancelar) y lo que
 * se conserva.
 */
export function RevertConfirm({ entry, conflicts, onConfirm, onCancel }: RevertConfirmProps) {
  const risky = conflicts.overwritten.length > 0;
  const changedAfter = risky || conflicts.kept.length > 0;
  return (
    <ConfirmAction
      open
      title="¿Revertir este cambio?"
      message={
        <div className="history-dialog">
          <ChangeQuote entry={entry} />
          <p>Las tareas vuelven a como estaban antes de este cambio. La reversión queda en el historial.</p>
        </div>
      }
      confirmLabel={risky ? 'Revertir igual' : 'Revertir'}
      confirmingLabel="Revirtiendo…"
      tone={risky ? 'danger' : 'primary'}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      {changedAfter ? (
        <Alert tone={risky ? 'warning' : 'info'} title="Algunas tareas cambiaron después de este cambio">
          {risky ? (
            <div className="history-conflicts__group">
              <p>Si revertís, vas a pisar estos cambios:</p>
              <ConflictList rows={conflicts.overwritten} />
            </div>
          ) : null}
          {conflicts.kept.length > 0 ? (
            <div className="history-conflicts__group">
              <p>
                {risky
                  ? 'Estos otros se conservan:'
                  : 'Esos cambios se conservan: solo vuelve atrás lo que cambió este.'}
              </p>
              <ConflictList rows={conflicts.kept} />
            </div>
          ) : null}
        </Alert>
      ) : null}
    </ConfirmAction>
  );
}

export interface RevertBlockedProps {
  entry: ChangesetEntry;
  message: string;
  onClose: () => void;
}

/** Un cambio que /core no deja revertir (o que ya no cambiaría nada): el motivo, en una frase. */
export function RevertBlocked({ entry, message, onClose }: RevertBlockedProps) {
  return (
    <Modal
      open
      title="No se puede revertir este cambio"
      size="sm"
      onClose={onClose}
      initialFocus="footer-last"
      footer={
        <Button variant="primary" onClick={onClose}>
          Entendido
        </Button>
      }
    >
      <div className="history-dialog">
        <ChangeQuote entry={entry} />
        <p className="history-dialog__reason">{message}</p>
      </div>
    </Modal>
  );
}
