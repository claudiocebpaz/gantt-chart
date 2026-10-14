import { screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { DateInput, FormField } from '@/ui';
import { formatDisplayDate, isIsoDate, isoToLocalDate, localDateToIso, parseDisplayDate } from '@/ui/internal/dates';
import { renderUi } from './render';

/** Primer día del año en el que la medianoche local no existe (cambio de horario a las 00:00). */
function findDstMidnightGap(year: number): string {
  for (let month = 0; month < 12; month++) {
    for (let day = 1; day <= 31; day++) {
      const date = new Date(year, month, day);
      if (date.getMonth() !== month) break;
      if (date.getHours() !== 0) return localDateToIso(date);
    }
  }
  throw new Error(`No hay salto de horario a medianoche en ${year} para esta TZ`);
}

function Controlled({ initial, onValue, clearable }: { initial: string | null; onValue?: (v: string | null) => void; clearable?: boolean }) {
  const [value, setValue] = useState(initial);
  return (
    <FormField label="Inicio">
      <DateInput
        value={value}
        clearable={clearable}
        onChange={(v) => {
          setValue(v);
          onValue?.(v);
        }}
      />
    </FormField>
  );
}

async function openCalendar(): Promise<HTMLElement> {
  await userEvent.click(screen.getByLabelText('Inicio'));
  return waitFor(() => {
    const el = document.querySelector<HTMLElement>('.wx-popup');
    expect(el).not.toBeNull();
    return el!;
  });
}

describe('conversión date-only (internal/dates)', () => {
  it('los tests corren en America/Santiago', () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('America/Santiago');
  });

  it('ida y vuelta "YYYY-MM-DD" ↔ Date en un día sin medianoche (cambio de horario)', () => {
    const gap = findDstMidnightGap(2026);
    const date = isoToLocalDate(gap)!;
    expect(date.getHours()).not.toBe(0); // el navegador da 01:00 del mismo día
    expect(localDateToIso(date)).toBe(gap);
    expect(parseDisplayDate(formatDisplayDate(date))?.getDate()).toBe(date.getDate());
  });

  it('valida y parsea', () => {
    expect(isIsoDate('2026-02-29')).toBe(false);
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isoToLocalDate('no')).toBeNull();
    expect(localDateToIso(parseDisplayDate('5/3/26')!)).toBe('2026-03-05');
    expect(localDateToIso(parseDisplayDate('05-03-2026')!)).toBe('2026-03-05');
    expect(parseDisplayDate('')).toBeNull();
    expect(Number.isNaN(parseDisplayDate('31/02/2026')!.getTime())).toBe(true);
    expect(Number.isNaN(parseDisplayDate('mañana')!.getTime())).toBe(true);
  });
});

describe('DateInput', () => {
  it('muestra el valor como dd/mm/aaaa y queda asociado a su etiqueta', () => {
    renderUi(<Controlled initial="2026-10-14" />);
    const input = screen.getByLabelText<HTMLInputElement>('Inicio');
    expect(input.value).toBe('14/10/2026');
    expect(input.getAttribute('aria-haspopup')).toBe('dialog');
  });

  it('elegir un día en el calendario devuelve "YYYY-MM-DD"', async () => {
    const onValue = vi.fn();
    renderUi(<Controlled initial="2026-10-14" onValue={onValue} />);
    const popup = await openCalendar();
    const day20 = Array.from(popup.querySelectorAll<HTMLElement>('.wx-day:not(.wx-out)')).find((d) => d.textContent === '20');
    await userEvent.click(day20!);
    expect(onValue).toHaveBeenLastCalledWith('2026-10-20');
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('Inicio').value).toBe('20/10/2026'));
  });

  it('el día del cambio de horario se elige y se devuelve bien', async () => {
    const gap = findDstMidnightGap(2026);
    const [y, m] = gap.split('-');
    const onValue = vi.fn();
    renderUi(<Controlled initial={`${y}-${m}-01`} onValue={onValue} />);
    const popup = await openCalendar();
    const day = Number(gap.slice(8));
    const cell = Array.from(popup.querySelectorAll<HTMLElement>('.wx-day:not(.wx-out)')).find(
      (d) => d.textContent === String(day),
    );
    await userEvent.click(cell!);
    expect(onValue).toHaveBeenLastCalledWith(gap);
  });

  it('se puede tipear la fecha', async () => {
    const onValue = vi.fn();
    renderUi(<Controlled initial="2026-10-14" onValue={onValue} />);
    const input = screen.getByLabelText('Inicio');
    await userEvent.fill(input, '3/11/2026');
    await userEvent.keyboard('{Enter}');
    expect(onValue).toHaveBeenLastCalledWith('2026-11-03');
  });

  it('un texto inválido no cambia el valor', async () => {
    const onValue = vi.fn();
    renderUi(<Controlled initial="2026-10-14" onValue={onValue} />);
    const input = screen.getByLabelText('Inicio');
    await userEvent.fill(input, '31/02/2026');
    await userEvent.keyboard('{Enter}');
    expect(onValue).not.toHaveBeenCalled();
  });

  it('↓ abre el calendario desde el teclado', async () => {
    renderUi(<Controlled initial="2026-10-14" />);
    screen.getByLabelText('Inicio').focus();
    expect(document.querySelector('.wx-popup')).toBeNull();
    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() => expect(document.querySelector('.wx-popup')).not.toBeNull());
  });

  it('clearable permite vaciarla (null)', async () => {
    const onValue = vi.fn();
    renderUi(<Controlled initial="2026-10-14" onValue={onValue} clearable />);
    const popup = await openCalendar();
    const clear = Array.from(popup.querySelectorAll('button')).find((b) => b.textContent === 'Borrar');
    expect(clear).toBeTruthy();
    await userEvent.click(clear!);
    expect(onValue).toHaveBeenLastCalledWith(null);
  });

  it('sin clearable, el calendario no ofrece Borrar', async () => {
    renderUi(<Controlled initial="2026-10-14" />);
    const popup = await openCalendar();
    const labels = Array.from(popup.querySelectorAll('button')).map((b) => b.textContent);
    expect(labels).toContain('Hoy');
    expect(labels).not.toContain('Borrar');
  });
});
