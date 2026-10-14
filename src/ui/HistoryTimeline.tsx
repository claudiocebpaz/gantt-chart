import { useId, useMemo, useState, type ReactNode } from 'react';
import { Avatar, type AvatarUser } from './Avatar';
import { Button } from './Button';
import { cx } from './internal/dom';
import { Tag, type Tone } from './Tag';

export interface HistoryEntry {
  id: string;
  user: AvatarUser;
  /** Resumen legible que arma /core ("movió «Diseño» y 3 tareas más"). Va después del nombre. */
  summary: ReactNode;
  /** Fecha y hora ISO del cambio. */
  at: string;
  /** Detalle desplegable (lista de cambios antes → después). */
  details?: ReactNode;
  tags?: { label: string; tone?: Tone }[];
  /** Muestra el botón Revertir. */
  canRevert?: boolean;
  /** `id` del elemento, para enlazar la entrada desde otra (por ejemplo, una reversión a su original). */
  anchorId?: string;
  /** Resalta la entrada (fondo `primary-soft`): por ejemplo, al llegar desde un enlace. */
  highlighted?: boolean;
}

export interface HistoryTimelineProps {
  entries: HistoryEntry[];
  onRevert?: (id: string) => void;
  /** Id de la entrada que se está revirtiendo (su botón muestra loading). */
  revertingId?: string | null;
  /** "Ahora" para agrupar en Hoy/Ayer (por defecto, el momento del primer render). */
  now?: Date;
  /** Hay más entradas para cargar. */
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
}

const dayFormat = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
const dayWithYearFormat = new Intl.DateTimeFormat('es-AR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const timeFormat = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
const fullFormat = new Intl.DateTimeFormat('es-AR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

/** "Hoy", "Ayer", "lunes 12 de octubre" (con año si no es el actual). */
export function formatDayHeading(date: Date, now: Date): string {
  if (dayKey(date) === dayKey(now)) return 'Hoy';
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (dayKey(date) === dayKey(yesterday)) return 'Ayer';
  return (date.getFullYear() === now.getFullYear() ? dayFormat : dayWithYearFormat).format(date);
}

interface DayGroup {
  key: string;
  heading: string;
  entries: (HistoryEntry & { date: Date })[];
}

/** Línea de tiempo del historial agrupada por día (docs/ui-ux.md §6.8). Las entradas llegan de la más nueva a la más vieja. */
export function HistoryTimeline({
  entries,
  onRevert,
  revertingId = null,
  now: nowProp,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
}: HistoryTimelineProps) {
  const [initialNow] = useState(() => new Date());
  const now = nowProp ?? initialNow;

  const groups = useMemo<DayGroup[]>(() => {
    const result: DayGroup[] = [];
    for (const entry of entries) {
      const date = new Date(entry.at);
      const key = dayKey(date);
      let group = result[result.length - 1];
      if (!group || group.key !== key) {
        group = { key, heading: formatDayHeading(date, now), entries: [] };
        result.push(group);
      }
      group.entries.push({ ...entry, date });
    }
    return result;
  }, [entries, now]);

  return (
    <div className="app-timeline">
      {groups.map((group) => (
        <section key={group.key} className="app-timeline__day" aria-label={group.heading}>
          <h2 className="app-timeline__day-heading">{group.heading}</h2>
          <ol className="app-timeline__list">
            {group.entries.map((entry) => (
              <TimelineEntry
                key={entry.id}
                entry={entry}
                onRevert={onRevert}
                reverting={revertingId === entry.id}
                revertDisabled={revertingId !== null && revertingId !== entry.id}
              />
            ))}
          </ol>
        </section>
      ))}
      {hasMore ? (
        <div className="app-timeline__more">
          <Button variant="secondary" loading={loadingMore} loadingLabel="Cargando…" onClick={() => onLoadMore?.()}>
            Cargar más
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function TimelineEntry({
  entry,
  onRevert,
  reverting,
  revertDisabled,
}: {
  entry: HistoryEntry & { date: Date };
  onRevert?: (id: string) => void;
  reverting: boolean;
  revertDisabled: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  return (
    <li
      className={cx('app-timeline__entry', entry.highlighted && 'app-timeline__entry--highlighted')}
      id={entry.anchorId}
      tabIndex={entry.anchorId ? -1 : undefined}
    >
      <Avatar user={entry.user} size={28} decorative />
      <div className="app-timeline__content">
        <p className="app-timeline__summary">
          <strong>{entry.user.name}</strong> {entry.summary}
        </p>
        <div className="app-timeline__meta">
          <time dateTime={entry.at} title={fullFormat.format(entry.date)}>
            {timeFormat.format(entry.date)}
          </time>
          {entry.tags?.map((tag) => (
            <Tag key={tag.label} tone={tag.tone}>
              {tag.label}
            </Tag>
          ))}
          {entry.details ? (
            <button
              type="button"
              className="app-timeline__toggle"
              aria-expanded={expanded}
              aria-controls={detailsId}
              onClick={() => setExpanded((e) => !e)}
            >
              {expanded ? 'Ocultar detalle' : 'Ver detalle'}
            </button>
          ) : null}
        </div>
        {entry.details && expanded ? (
          <div className="app-timeline__details" id={detailsId}>
            {entry.details}
          </div>
        ) : null}
      </div>
      {entry.canRevert && onRevert ? (
        <div className="app-timeline__actions">
          <Button
            variant="ghost"
            icon="undo"
            loading={reverting}
            loadingLabel="Revirtiendo…"
            disabled={revertDisabled}
            onClick={() => onRevert(entry.id)}
          >
            Revertir
          </Button>
        </div>
      ) : null}
    </li>
  );
}
