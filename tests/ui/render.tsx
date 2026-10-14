import { render, type RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';
import { AppProviders, type ResolvedTheme } from '@/ui';

/** Renderiza dentro de AppProviders (tema de SVAR, Globals, locale es). */
export function renderUi(ui: ReactElement, options: { theme?: ResolvedTheme } = {}): RenderResult {
  return render(<AppProviders forceTheme={options.theme ?? 'light'}>{ui}</AppProviders>);
}

/** Espera un frame de animación (los componentes que enfocan o esperan al Portal lo usan). */
export function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

/** Espera n frames. */
export async function frames(n: number): Promise<void> {
  for (let i = 0; i < n; i++) await nextFrame();
}
