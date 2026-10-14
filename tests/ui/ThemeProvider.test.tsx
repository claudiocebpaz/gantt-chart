import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cdp } from 'vitest/browser';
import { AppProviders, ThemeProvider, useThemePreference } from '@/ui';
import { THEME_STORAGE_KEY, readStoredPreference, resolveTheme, setThemePreference } from '@/ui/theme';

function ThemeProbe() {
  const { preference, resolved, setPreference } = useThemePreference();
  return (
    <div>
      <p data-testid="probe">
        {preference}:{resolved}
      </p>
      <button type="button" onClick={() => setPreference('dark')}>
        oscuro
      </button>
      <button type="button" onClick={() => setPreference('light')}>
        claro
      </button>
      <button type="button" onClick={() => setPreference('system')}>
        sistema
      </button>
    </div>
  );
}

/** Sesión CDP de Chromium (la API está documentada en Vitest; el tipo base de CDPSession viene vacío). */
type Cdp = { send: (method: string, params: unknown) => Promise<unknown> };

async function emulateSystemScheme(scheme: 'light' | 'dark') {
  await (cdp() as unknown as Cdp).send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
}

afterEach(async () => {
  act(() => setThemePreference('system'));
  window.localStorage.removeItem(THEME_STORAGE_KEY);
  await emulateSystemScheme('light');
  vi.restoreAllMocks();
});

describe('ThemeProvider', () => {
  it('forceTheme="dark" usa WillowDark y marca <html data-theme="dark">', () => {
    render(
      <ThemeProvider forceTheme="dark">
        <p>hola</p>
      </ThemeProvider>,
    );
    expect(screen.getByText('hola').closest('.wx-willow-dark-theme')).not.toBeNull();
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(getComputedStyle(document.documentElement).colorScheme).toBe('dark');
  });

  it('forceTheme="light" usa Willow', () => {
    render(
      <ThemeProvider forceTheme="light">
        <p>hola</p>
      </ThemeProvider>,
    );
    expect(screen.getByText('hola').closest('.wx-willow-theme')).not.toBeNull();
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('las variables --app-* cambian con el tema', () => {
    render(
      <ThemeProvider forceTheme="dark">
        <p>hola</p>
      </ThemeProvider>,
    );
    expect(getComputedStyle(document.documentElement).getPropertyValue('--app-color-surface').trim()).toBe('#161a21');
  });

  it('nunca inyecta los <link> del CDN de SVAR (fonts={false})', () => {
    render(
      <AppProviders>
        <p>hola</p>
      </AppProviders>,
    );
    expect(document.querySelector('link[href*="svar.dev"]')).toBeNull();
  });
});

describe('preferencia de tema', () => {
  it('por defecto sigue al sistema, y en vivo', async () => {
    await emulateSystemScheme('dark');
    render(
      <AppProviders>
        <ThemeProbe />
      </AppProviders>,
    );
    expect(screen.getByTestId('probe').textContent).toBe('system:dark');
    expect(document.documentElement.dataset.theme).toBe('dark');

    await emulateSystemScheme('light');
    await vi.waitFor(() => {
      expect(screen.getByTestId('probe').textContent).toBe('system:light');
      expect(document.documentElement.dataset.theme).toBe('light');
    });
  });

  it('el toggle manual se aplica y se guarda en localStorage', () => {
    render(
      <AppProviders>
        <ThemeProbe />
      </AppProviders>,
    );
    act(() => screen.getByText('oscuro').click());
    expect(screen.getByTestId('probe').textContent).toBe('dark:dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');

    act(() => screen.getByText('claro').click());
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('si localStorage falla, la preferencia funciona igual en memoria', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    render(
      <AppProviders>
        <ThemeProbe />
      </AppProviders>,
    );
    act(() => screen.getByText('oscuro').click());
    expect(screen.getByTestId('probe').textContent).toBe('dark:dark');
    expect(readStoredPreference()).toBe('system');
  });

  it('resolveTheme combina preferencia y sistema', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });
});
