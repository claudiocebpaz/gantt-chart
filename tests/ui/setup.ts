import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Con `globals: false`, @testing-library/react no registra su limpieza automática
// (necesita un `afterEach` global). Se registra acá para cada test de browser mode.
afterEach(() => {
  cleanup();
});
