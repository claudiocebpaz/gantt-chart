// Template de barra del Gantt (docs/ui-ux.md §7.2). SVAR pone la caja de la barra (posición, arrastre, manijas de
// dependencia y el marcador de avance); el dibujo es nuestro (overrides.css le saca el relleno a la caja de SVAR):
//
// - Tarea: barra de 24 px con el avance más oscuro, el nombre en blanco y el avatar del responsable a la derecha. Si
//   el nombre no entra, nombre y avatar van a la derecha de la barra, en el color del texto.
// - Fase: corchete de 12 px con las puntas hacia abajo, avance más oscuro y el nombre a la derecha (600).
// - Hito: rombo con el nombre y el avatar del responsable a la derecha.
//
// Colores: por tipo, los `--app-gantt-*` (gantt.css). Por responsable (`GanttColorContext`, colors.ts), el color de
// la persona va en la variable `--gantt-owner` y en las iniciales del avatar. Hover, selección y foco: overrides.css
// sobre `.wx-bar`.
import type { CSSProperties } from 'react';
import { type DateOnly, toDisplayEnd } from '@core/domain';
import { Avatar, formatDateRange } from '@/ui';
import { durationDays } from '../columns';
import { useBarColor, useIsSelected, useMember } from '../storeContext';
import type { GanttBarProps, GanttTaskView } from '../types';

/** Ancho mínimo de una barra para escribir adentro (spec §7.2). */
export const MIN_INSIDE_WIDTH = 72;
const PADDING = 8;
const AVATAR = 20;
const GAP = 6;

const TYPE_LABEL: Record<GanttTaskView['type'], string> = { task: 'Tarea', summary: 'Fase', milestone: 'Hito' };

// Medición del nombre con la tipografía de la barra (12 px 500). Sin canvas (tests sin layout), una estimación.
let context: CanvasRenderingContext2D | null | undefined;
const widths = new Map<string, number>();

export function measureLabel(text: string): number {
  const cached = widths.get(text);
  if (cached !== undefined) return cached;
  if (context === undefined) {
    context = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  }
  let width = text.length * 6.6;
  if (context) {
    const family = getComputedStyle(document.documentElement).getPropertyValue('--app-font-family') || 'sans-serif';
    context.font = `500 12px ${family}`;
    width = context.measureText(text).width;
  }
  if (widths.size > 2000) widths.clear();
  widths.set(text, width);
  return width;
}

/** ¿El nombre (y el avatar, si hay) entra adentro de una barra de `width` px? */
export function labelFitsInside(text: string, width: number, withAvatar: boolean): boolean {
  if (width < MIN_INSIDE_WIDTH) return false;
  const needed = PADDING + measureLabel(text) + (withAvatar ? GAP + AVATAR + 2 : PADDING);
  return needed <= width;
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Texto del tooltip nativo de la barra: nombre, fechas inclusivas, duración, responsable y avance. */
export function describeBar(task: GanttTaskView, assignee: string | null, today?: DateOnly): string {
  const lines = [task.text];
  if (task.type === 'milestone') {
    lines.push(`Hito · ${formatDateRange(task.start, task.start, today)}`);
  } else {
    const range = formatDateRange(task.start, toDisplayEnd(task), today);
    lines.push(`${TYPE_LABEL[task.type]} · ${range} · ${plural(durationDays(task), 'día', 'días')}`);
  }
  lines.push(`Responsable: ${assignee ?? 'sin asignar'}`);
  if (task.type !== 'milestone') lines.push(`Avance: ${task.progress}%`);
  return lines.join('\n');
}

export function TaskBar({ task, width }: GanttBarProps) {
  const member = useMember(task.assignee);
  const selected = useIsSelected(task.id) ? ' gantt-bar--selected' : '';
  const { className: color, color: ownerColor } = useBarColor(task);
  const style = ownerColor ? ({ '--gantt-owner': ownerColor } as CSSProperties) : undefined;
  const title = describeBar(task, member?.name ?? null);
  const avatar = member ? (
    <span className="gantt-bar__avatar">
      <Avatar user={member} size={20} color={ownerColor} decorative />
    </span>
  ) : null;

  if (task.type === 'milestone') {
    return (
      <div className={`gantt-bar gantt-bar--milestone${color}${selected}`} style={style} title={title}>
        <span className="gantt-bar__diamond" />
        <span className="gantt-bar__outside">
          <span className="gantt-bar__name">{task.text}</span>
          {avatar}
        </span>
      </div>
    );
  }

  if (task.type === 'summary') {
    return (
      <div className={`gantt-bar gantt-bar--summary${color}${selected}`} title={title}>
        <span className="gantt-bar__bracket">
          <span className="gantt-bar__progress" style={{ width: `${task.progress}%` }} />
        </span>
        <span className="gantt-bar__outside">
          <span className="gantt-bar__name">{task.text}</span>
        </span>
      </div>
    );
  }

  const inside = labelFitsInside(task.text, width, member !== null);
  return (
    <div
      className={`gantt-bar gantt-bar--task${color}${inside ? '' : ' gantt-bar--label-out'}${selected}`}
      style={style}
      title={title}
    >
      <span className="gantt-bar__body">
        <span className="gantt-bar__progress" style={{ width: `${task.progress}%` }} />
        {inside ? (
          <span className="gantt-bar__inside">
            <span className="gantt-bar__name">{task.text}</span>
            {avatar}
          </span>
        ) : null}
      </span>
      {inside ? null : (
        <span className="gantt-bar__outside">
          <span className="gantt-bar__name">{task.text}</span>
          {avatar}
        </span>
      )}
    </div>
  );
}
