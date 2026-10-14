import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

function Hello({ name }: { name: string }) {
  return <p>Hola, {name}</p>;
}

// Smoke de la Fase 0: React + Testing Library en Vitest browser mode (Chromium real).
// La Fase 3 lo reemplaza por los tests de /src/ui.
describe('ui (smoke)', () => {
  it('renderiza un componente en el navegador', () => {
    render(<Hello name="equipo" />);
    expect(screen.getByText('Hola, equipo')).toBeTruthy();
  });

  it('desmonta lo renderizado entre tests (cleanup del setup)', () => {
    expect(screen.queryByText('Hola, equipo')).toBeNull();
  });

  it('el navegador usa la TZ de tests', () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('America/Santiago');
  });
});
