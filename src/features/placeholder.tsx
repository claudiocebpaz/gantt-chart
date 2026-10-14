import type { ReactNode } from 'react';
import { EmptyState } from '@/ui';

/** Marcador de las pantallas que implementa la Fase 6. Se borra cuando no quede ninguna. */
export function UnderConstruction({ children }: { children: ReactNode }) {
  return (
    <EmptyState
      icon="info"
      title="Esta pantalla está en construcción"
      description={children}
    />
  );
}
