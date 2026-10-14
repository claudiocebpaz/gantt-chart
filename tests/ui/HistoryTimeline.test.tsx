import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { HistoryTimeline, formatDayHeading, type HistoryEntry } from '@/ui';
import { renderUi } from './render';

const NOW = new Date(2026, 9, 14, 15, 0); // miércoles 14/10/2026 15:00

function at(day: number, hour: number, minute = 0, year = 2026, month = 9): string {
  return new Date(year, month, day, hour, minute).toISOString();
}

const ENTRIES: HistoryEntry[] = [
  {
    id: 'c3',
    user: { id: 'u1', name: 'Ana Pérez' },
    summary: 'movió «Diseño» y 3 tareas más',
    at: at(14, 14, 32),
    canRevert: true,
    details: <ul><li>«Diseño»: inicio 12/10 → 14/10</li></ul>,
  },
  {
    id: 'c2',
    user: { id: 'u2', name: 'Juan Gómez' },
    summary: 'revirtió un cambio de Ana',
    at: at(13, 9, 5),
    tags: [{ label: 'Reversión', tone: 'primary' }],
  },
  {
    id: 'c1',
    user: { id: 'u1', name: 'Ana Pérez' },
    summary: 'creó «Lanzamiento»',
    at: at(12, 18, 0),
    tags: [{ label: 'Revertido' }],
  },
  {
    id: 'c0',
    user: { id: 'u1', name: 'Ana Pérez' },
    summary: 'creó el proyecto',
    at: at(30, 10, 0, 2025, 11),
  },
];

describe('HistoryTimeline', () => {
  it('agrupa por día: Hoy, Ayer, fecha larga y con año si no es el actual', () => {
    renderUi(<HistoryTimeline entries={ENTRIES} now={NOW} />);
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(['Hoy', 'Ayer', 'lunes, 12 de octubre', 'martes, 30 de diciembre de 2025']);
    const today = screen.getByRole('region', { name: 'Hoy' });
    expect(within(today).getByText('Ana Pérez')).toBeTruthy();
    expect(within(today).getByText(/movió «Diseño»/)).toBeTruthy();
    expect(within(today).getByText('14:32')).toBeTruthy();
  });

  it('Revertir solo donde se puede, y avisa con el id', async () => {
    const onRevert = vi.fn();
    renderUi(<HistoryTimeline entries={ENTRIES} now={NOW} onRevert={onRevert} />);
    const buttons = screen.getAllByRole('button', { name: 'Revertir' });
    expect(buttons).toHaveLength(1);
    await userEvent.click(buttons[0]!);
    expect(onRevert).toHaveBeenCalledWith('c3');
  });

  it('revertingId muestra loading en esa entrada', () => {
    renderUi(<HistoryTimeline entries={ENTRIES} now={NOW} onRevert={() => {}} revertingId="c3" />);
    expect(screen.getByRole('button', { name: 'Revirtiendo…' }).getAttribute('aria-busy')).toBe('true');
  });

  it('Ver detalle despliega con aria-expanded', async () => {
    renderUi(<HistoryTimeline entries={ENTRIES} now={NOW} />);
    const toggle = screen.getByRole('button', { name: 'Ver detalle' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await userEvent.click(toggle);
    expect(screen.getByText('«Diseño»: inicio 12/10 → 14/10')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ocultar detalle' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('muestra tags y Cargar más', async () => {
    const onLoadMore = vi.fn();
    renderUi(<HistoryTimeline entries={ENTRIES} now={NOW} hasMore onLoadMore={onLoadMore} />);
    expect(screen.getByText('Reversión')).toBeTruthy();
    expect(screen.getByText('Revertido')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Cargar más' }));
    expect(onLoadMore).toHaveBeenCalledOnce();
  });

  it('anchorId y highlighted: la entrada se puede enlazar, enfocar y resaltar', () => {
    const linked = ENTRIES.map((e) => ({ ...e, anchorId: `cambio-${e.id}`, highlighted: e.id === 'c1' }));
    renderUi(<HistoryTimeline entries={linked} now={NOW} />);
    const target = document.getElementById('cambio-c1');
    expect(target?.tagName).toBe('LI');
    expect(target?.getAttribute('tabindex')).toBe('-1');
    expect(target?.className).toContain('app-timeline__entry--highlighted');
    expect(document.getElementById('cambio-c3')?.className).not.toContain('app-timeline__entry--highlighted');
  });

  it('la hora tiene la fecha completa como tooltip', () => {
    renderUi(<HistoryTimeline entries={ENTRIES} now={NOW} />);
    const time = screen.getByText('14:32');
    expect(time.tagName).toBe('TIME');
    expect(time.getAttribute('title')).toMatch(/miércoles, 14 de octubre de 2026.*14:32/);
  });

  it('formatDayHeading', () => {
    expect(formatDayHeading(new Date(2026, 9, 14, 1), NOW)).toBe('Hoy');
    expect(formatDayHeading(new Date(2026, 9, 13, 23), NOW)).toBe('Ayer');
  });
});
