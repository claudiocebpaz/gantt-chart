// Controles de la vista del Gantt (docs/ui-ux.md §6.6): zoom, colores, "Hoy" y expandir / colapsar las fases. Se
// arman con `/src/ui`. "Nueva tarea / fase / hito" son de la pantalla (6b), que puede sumar estos ítems a su propia
// Toolbar con `useGanttToolbarItems` o montar `GanttToolbar` donde quiera.
import { type RefObject, useMemo } from 'react';
import { SegmentedControl, Toolbar, type ToolbarItem } from '@/ui';
import type { GanttColorBy, GanttViewHandle, GanttZoom } from './types';

const ZOOM_OPTIONS: { value: GanttZoom; label: string }[] = [
  { value: 'day', label: 'Día' },
  { value: 'week', label: 'Semana' },
  { value: 'month', label: 'Mes' },
];

const COLOR_OPTIONS: { value: GanttColorBy; label: string }[] = [
  { value: 'type', label: 'Tipo' },
  { value: 'owner', label: 'Responsable' },
];

export interface GanttToolbarProps {
  /** El `ref` del `GanttView`. */
  gantt: RefObject<GanttViewHandle | null>;
  /** Zoom actual. Con `onZoomChange`, muestra el segmentado Día / Semana / Mes. */
  zoom?: GanttZoom;
  onZoomChange?: (zoom: GanttZoom) => void;
  /** Color de las barras. Con `onColorByChange`, muestra el segmentado Colores: Tipo / Responsable. */
  colorBy?: GanttColorBy;
  onColorByChange?: (colorBy: GanttColorBy) => void;
}

/** Ítems para la `Toolbar` de `/src/ui`: [zoom], [colores], Hoy, Expandir fases, Colapsar fases. */
export function useGanttToolbarItems({
  gantt,
  zoom,
  onZoomChange,
  colorBy,
  onColorByChange,
}: GanttToolbarProps): ToolbarItem[] {
  return useMemo(() => {
    const items: ToolbarItem[] = [];
    if (zoom && onZoomChange) {
      items.push(
        {
          type: 'element',
          id: 'zoom',
          element: <SegmentedControl<GanttZoom> ariaLabel="Zoom" size="sm" value={zoom} options={ZOOM_OPTIONS} onChange={onZoomChange} />,
        },
        { type: 'separator' },
      );
    }
    if (colorBy && onColorByChange) {
      items.push(
        {
          type: 'element',
          id: 'color-by',
          element: (
            <span className="gantt-color-by">
              <span className="gantt-color-by__label" aria-hidden="true">
                Colores
              </span>
              <SegmentedControl<GanttColorBy>
                ariaLabel="Colores de las barras"
                size="sm"
                value={colorBy}
                options={COLOR_OPTIONS}
                onChange={onColorByChange}
              />
            </span>
          ),
        },
        { type: 'separator' },
      );
    }
    items.push(
      { id: 'today', label: 'Hoy', onClick: () => gantt.current?.scrollToToday() },
      { id: 'expand', label: 'Expandir fases', icon: 'expand', iconOnly: true, onClick: () => gantt.current?.expandAll() },
      { id: 'collapse', label: 'Colapsar fases', icon: 'collapse', iconOnly: true, onClick: () => gantt.current?.collapseAll() },
    );
    return items;
  }, [gantt, zoom, onZoomChange, colorBy, onColorByChange]);
}

/** Barra con los controles de la vista del Gantt. */
export function GanttToolbar(props: GanttToolbarProps) {
  const items = useGanttToolbarItems(props);
  return <Toolbar items={items} ariaLabel="Vista del Gantt" />;
}
