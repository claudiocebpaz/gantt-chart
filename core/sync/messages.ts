// Textos en español que el sync engine muestra a través del notificador.
import type { CommitError, Notification } from './types';

export const MESSAGES = {
  conflict: 'Otra persona cambió esta tarea recién. Actualizamos la vista con su versión.',
  forbidden: 'No tenés permiso para hacer este cambio. Lo deshicimos.',
  validation: 'El servidor rechazó el cambio porque los datos no son válidos. Lo deshicimos.',
  network: 'No pudimos guardar el cambio por un problema de conexión. Lo deshicimos.',
  unknown: 'No pudimos guardar el cambio. Lo deshicimos.',
  reloadFailed: 'No pudimos recargar los datos. Volvé a abrir el proyecto.',
  realtimeUnavailable: 'No hay conexión en tiempo real: no vas a ver los cambios de otros hasta recargar.',
} as const;

function discardedSuffix(discarded: number): string {
  if (discarded === 0) return '';
  return discarded === 1
    ? ' También se descartó un cambio que hiciste mientras se guardaba.'
    : ` También se descartaron ${discarded} cambios que hiciste mientras se guardaba.`;
}

/** Aviso para un commit rechazado. `discarded`: acciones encoladas que se descartaron con él. */
export function commitErrorNotification(error: CommitError, discarded: number): Notification {
  const suffix = discardedSuffix(discarded);
  switch (error.code) {
    case 'version-conflict':
      return { kind: 'warning', text: MESSAGES.conflict + suffix };
    case 'forbidden':
      return { kind: 'error', text: MESSAGES.forbidden + suffix };
    case 'validation':
      return { kind: 'error', text: MESSAGES.validation + suffix };
    case 'network':
      return { kind: 'error', text: MESSAGES.network + suffix };
    default:
      return { kind: 'error', text: MESSAGES.unknown + suffix };
  }
}
