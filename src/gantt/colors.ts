// Colores de las barras (docs/ui-ux.md §7.2): por tipo (los tokens de siempre) o por responsable. El color de cada
// persona sale de `PERSON_COLORS` (/src/ui) según su posición en los miembros del proyecto, no de un hash: así no se
// repite hasta pasar la paleta, y un miembro nuevo (va al final) no les cambia el color a los demás. El mismo color
// pinta la barra (variable `--gantt-owner`, gantt.css), las iniciales del avatar y la muestra de la leyenda.
import { PERSON_COLORS } from '@/ui';
import type { GanttColorBy, GanttTaskView } from './types';

/** Cantidad de colores por persona. Después se repiten (el avatar sigue diferenciando a cada una). */
export const OWNER_COLOR_COUNT = PERSON_COLORS.length;

const colorsCache = new WeakMap<readonly { id: string }[], ReadonlyMap<string, string>>();

/** Color (hex) de cada miembro, por orden. Memoizado por identidad del array de miembros. */
export function ownerColors(members: readonly { id: string }[]): ReadonlyMap<string, string> {
  let colors = colorsCache.get(members);
  if (!colors) {
    colors = new Map(members.map((m, index) => [m.id, PERSON_COLORS[index % OWNER_COLOR_COUNT]!]));
    colorsCache.set(members, colors);
  }
  return colors;
}

export interface BarColor {
  /** Clases a sumar a `.gantt-bar` (con espacio adelante, o vacío). */
  className: string;
  /** Color de la persona, si la barra se pinta con él. */
  color?: string;
}

const BY_TYPE: BarColor = { className: '' };
const NEUTRAL: BarColor = { className: ' gantt-bar--neutral' };
const UNASSIGNED: BarColor = { className: ' gantt-bar--owner gantt-bar--unassigned' };

/**
 * Color de una barra. Por tipo no agrega nada. Por responsable, tareas e hitos llevan el color de su responsable (o
 * el de "sin responsable" si no tiene o ya no es miembro) y las fases quedan neutras: agrupan trabajo de varios.
 */
export function barColor(
  colorBy: GanttColorBy,
  task: Pick<GanttTaskView, 'type' | 'assignee'>,
  colors: ReadonlyMap<string, string>,
): BarColor {
  if (colorBy !== 'owner') return BY_TYPE;
  if (task.type === 'summary') return NEUTRAL;
  const color = task.assignee === null ? undefined : colors.get(task.assignee);
  return color === undefined ? UNASSIGNED : { className: ' gantt-bar--owner', color };
}
