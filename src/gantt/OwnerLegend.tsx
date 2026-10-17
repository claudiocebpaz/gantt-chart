// Leyenda del Gantt coloreado por responsable (docs/ui-ux.md §7.6): el color de cada miembro y cuántas tareas tiene
// (tareas e hitos activos, `countTasksByAssignee` de /core). Lee el store, así que se actualiza sola con cada cambio,
// también los que llegan por realtime.
import { countTasksByAssignee } from '@core/domain';
import { type CSSProperties, type ReactNode, useMemo } from 'react';
import { selectMembers, useProject } from '@/store/project';
import { Avatar } from '@/ui';
import { ownerColors } from './colors';
import type { ProjectStore } from './storeContext';

export interface GanttOwnerLegendProps {
  /** Store del proyecto. Por defecto `useProject`; los tests pasan uno con un transport falso. */
  store?: ProjectStore;
}

function tareas(n: number): string {
  return `${n} ${n === 1 ? 'tarea' : 'tareas'}`;
}

interface EntryProps {
  name: string;
  count: number;
  /** Color de la persona; sin color, la muestra es la de "sin asignar". */
  color?: string;
  avatar?: ReactNode;
}

function Entry({ name, count, color, avatar }: EntryProps) {
  const className = `gantt-legend__item${color ? '' : ' gantt-legend__item--unassigned'}${count === 0 ? ' gantt-legend__item--empty' : ''}`;
  return (
    <li className={className} data-summary={`${name}: ${tareas(count)}`}>
      <span className="gantt-legend__swatch" style={color ? ({ '--gantt-owner': color } as CSSProperties) : undefined} aria-hidden="true" />
      {avatar}
      <span className="gantt-legend__name">{name}</span>
      <span className="gantt-legend__count">
        <span className="app-visually-hidden">: </span>
        {count}
        <span className="app-visually-hidden"> {count === 1 ? 'tarea' : 'tareas'}</span>
      </span>
    </li>
  );
}

/** Miembros en el orden de sus colores, con su cantidad de tareas, y al final "Sin asignar" si hay alguna. */
export function GanttOwnerLegend({ store = useProject }: GanttOwnerLegendProps) {
  const members = store(selectMembers);
  const tasks = store((s) => s.state.tasks);
  const counts = useMemo(() => countTasksByAssignee(tasks.values(), new Set(members.map((m) => m.id))), [tasks, members]);
  const colors = ownerColors(members);

  return (
    <div className="gantt-legend">
      <span className="gantt-legend__title" aria-hidden="true">
        Tareas por persona
      </span>
      <ul className="gantt-legend__list" aria-label="Tareas por persona">
        {members.map((m) => {
          const color = colors.get(m.id);
          return (
            <Entry
              key={m.id}
              name={m.name}
              count={counts.byAssignee.get(m.id) ?? 0}
              color={color}
              avatar={<Avatar user={m} size={20} color={color} decorative />}
            />
          );
        })}
        {counts.unassigned > 0 ? <Entry name="Sin asignar" count={counts.unassigned} /> : null}
      </ul>
    </div>
  );
}
