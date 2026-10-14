import type { Change } from '@core/domain';
import { useMemo } from 'react';
import { Tag, type Tone } from '@/ui';
import { type ChangeRow, type ChangeStatus, describeChanges, type NameResolver } from './model';

/** Cuántas filas se muestran como máximo (un changeset puede crear un proyecto entero). */
const MAX_ROWS = 40;

const STATUS: Record<ChangeRow['entity'], Partial<Record<ChangeStatus, { label: string; tone: Tone }>>> = {
  task: {
    created: { label: 'Nueva', tone: 'success' },
    deleted: { label: 'Eliminada', tone: 'danger' },
    restored: { label: 'Restaurada', tone: 'primary' },
  },
  link: {
    created: { label: 'Nueva', tone: 'success' },
    deleted: { label: 'Quitada', tone: 'danger' },
    restored: { label: 'Restaurada', tone: 'primary' },
  },
};

export interface ChangeListProps {
  changes: readonly Change[];
  names: NameResolver;
}

/** Detalle de un cambio: por tarea o dependencia, qué campos cambiaron (antes → después, fechas inclusivas). */
export function ChangeList({ changes, names }: ChangeListProps) {
  const rows = useMemo(() => describeChanges(changes, names), [changes, names]);
  if (rows.length === 0) return <p className="history-changes__empty">Este cambio no tiene detalle para mostrar.</p>;
  const shown = rows.slice(0, MAX_ROWS);
  const hidden = rows.length - shown.length;

  return (
    <>
      <ul className="history-changes">
        {shown.map((row) => {
          const status = STATUS[row.entity][row.status];
          return (
            <li key={row.key} className="history-change">
              <div className="history-change__head">
                <span className="history-change__title">{row.title}</span>
                {status ? <Tag tone={status.tone}>{status.label}</Tag> : null}
              </div>
              {row.fields.length > 0 ? (
                <dl className="history-change__fields">
                  {row.fields.map((field) => (
                    <div key={field.label} className="history-change__field">
                      <dt>{field.label}</dt>
                      <dd>
                        {field.before !== null ? (
                          <>
                            <span className="history-change__before">{field.before}</span>
                            <span className="history-change__arrow" aria-hidden="true">
                              →
                            </span>
                            <span className="app-visually-hidden"> pasó a </span>
                          </>
                        ) : null}
                        <span className="history-change__after">{field.after ?? '—'}</span>
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </li>
          );
        })}
      </ul>
      {hidden > 0 ? (
        <p className="history-changes__more">
          Y {hidden} {hidden === 1 ? 'cambio más' : 'cambios más'}.
        </p>
      ) : null}
    </>
  );
}
