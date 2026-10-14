import { Gantt, Willow, type IApi } from '@svar-ui/react-gantt';
import '@svar-ui/react-gantt/style.css';
import { render, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

// Smoke de la Fase 0: monta el Gantt MIT dentro de su tema Willow (sin fuentes del CDN)
// y verifica que `init` entrega la API pública. La Fase 5 agrega los contratos reales.
describe('svar-contract (smoke)', () => {
  it('init entrega un api con getState', async () => {
    let api: IApi | undefined;

    render(
      <div style={{ height: 400 }}>
        <Willow fonts={false}>
          <Gantt
            tasks={[]}
            links={[]}
            init={(a) => {
              api = a;
            }}
          />
        </Willow>
      </div>,
    );

    await waitFor(() => {
      expect(api).toBeDefined();
    });
    expect(typeof api?.getState).toBe('function');
    expect(api?.getState()).toBeTypeOf('object');
  });
});
