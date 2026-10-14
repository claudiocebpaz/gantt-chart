// Controles de la vista del Gantt (docs/ui-ux.md §6.6): zoom, "Hoy" y expandir / colapsar las fases. Se arman con
// `/src/ui`. "Nueva tarea / fase / hito" son de la pantalla (6b), que puede sumar estos ítems a su propia Toolbar con
// `useGanttToolbarItems` o montar `GanttToolbar` donde quiera.
import { type RefObject, useMemo } from 'react';
import { SegmentedControl, Toolbar, type ToolbarItem } from '@/ui';
import type { GanttViewHandle, GanttZoom } from './types';

const ZOOM_OPTIONS: { value: GanttZoom; label: string }[] = [
  { value: 'day', label: 'Día' },
  { value: 'week', label: 'Semana' },
  { value: 'month', label: 'Mes' },
];

export interface GanttToolbarProps {
  /** El `ref` del `GanttView`. */
  gantt: RefObject<GanttViewHandle | null>;
  /** Zoom actual. Con `onZoomChange`, muestra el segmentado Día / Semana / Mes. */
  zoom?: GanttZoom;
  onZoomChange?: (zoom: GanttZoom) => void;
}

/** Ítems para la `Toolbar` de `/src/ui`: [zoom], Hoy, Expandir fases, Colapsar fases. */
export function useGanttToolbarItems({ gantt, zoom, onZoomChange }: GanttToolbarProps): ToolbarItem[] {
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
    items.push(
      { id: 'today', label: 'Hoy', onClick: () => gantt.current?.scrollToToday() },
      { id: 'expand', label: 'Expandir fases', icon: 'expand', iconOnly: true, onClick: () => gantt.current?.expandAll() },
      { id: 'collapse', label: 'Colapsar fases', icon: 'collapse', iconOnly: true, onClick: () => gantt.current?.collapseAll() },
    );
    return items;
  }, [gantt, zoom, onZoomChange]);
}

/** Barra con los controles de la vista del Gantt. */
export function GanttToolbar(props: GanttToolbarProps) {
  const items = useGanttToolbarItems(props);
  return <Toolbar items={items} ariaLabel="Vista del Gantt" />;
}
