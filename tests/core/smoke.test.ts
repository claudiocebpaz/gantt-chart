import { describe, expect, it } from 'vitest';

// Smoke de la Fase 0: confirma que el proyecto `core` corre en Node con la TZ de tests.
// La Fase 1 lo reemplaza por los tests de dominio.
describe('core (smoke)', () => {
  it('corre con TZ America/Santiago', () => {
    expect(process.env.TZ).toBe('America/Santiago');
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('America/Santiago');
  });
});
