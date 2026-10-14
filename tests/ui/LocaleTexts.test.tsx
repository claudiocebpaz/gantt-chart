import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { LocaleTexts, UserPicker } from '@/ui';
import { renderUi } from './render';

const TEXTS = { core: { 'No data': 'Nadie con ese nombre' } } as const;

async function openEmptyPicker(): Promise<HTMLElement> {
  await userEvent.click(screen.getByRole('combobox', { name: 'Responsable' }));
  return waitFor(() => {
    const el = document.querySelector<HTMLElement>('.wx-popup');
    expect(el).not.toBeNull();
    return el!;
  });
}

describe('LocaleTexts', () => {
  it('reemplaza los textos que recibe para su subárbol (también en lo que va a un Portal)', async () => {
    renderUi(
      <LocaleTexts texts={TEXTS}>
        <UserPicker users={[]} value={null} onChange={() => {}} ariaLabel="Responsable" />
      </LocaleTexts>,
    );
    const popup = await openEmptyPicker();
    expect(popup.textContent).toContain('Nadie con ese nombre');
  });

  it('lo que no recibe sigue con el locale es de AppProviders', async () => {
    renderUi(
      <LocaleTexts texts={{ gantt: { 'New task': 'Nueva tarea' } }}>
        <UserPicker users={[]} value={null} onChange={() => {}} ariaLabel="Responsable" />
      </LocaleTexts>,
    );
    const popup = await openEmptyPicker();
    expect(popup.textContent).toContain('Sin resultados');
  });
});
