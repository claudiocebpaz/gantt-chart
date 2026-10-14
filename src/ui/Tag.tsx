import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger';

export interface TagProps {
  children: ReactNode;
  tone?: Tone;
  icon?: IconName;
}

/** Pill de estado ("Archivado", "Admin", "Vencida"). Siempre con texto: el color no es la única señal. */
export function Tag({ children, tone = 'neutral', icon }: TagProps) {
  return (
    <span className={`app-tag app-tag--${tone}`}>
      {icon ? <Icon name={icon} size={16} /> : null}
      {children}
    </span>
  );
}
