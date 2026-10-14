import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import type { Tone } from './Tag';

export interface AlertProps {
  children: ReactNode;
  tone?: Exclude<Tone, 'neutral'> | 'info';
  title?: string;
  /** Acción al pie (un link o botón). */
  action?: ReactNode;
}

const ICONS: Record<NonNullable<AlertProps['tone']>, IconName> = {
  info: 'info',
  primary: 'info',
  success: 'check',
  warning: 'warning',
  danger: 'alert',
};

/** Mensaje en línea (errores de formulario, avisos de pantalla). `danger` se anuncia de inmediato (role=alert). */
export function Alert({ children, tone = 'info', title, action }: AlertProps) {
  return (
    <div className={`app-alert app-alert--${tone}`} role={tone === 'danger' ? 'alert' : 'status'}>
      <span className="app-alert__icon">
        <Icon name={ICONS[tone]} size={20} />
      </span>
      <div className="app-alert__body">
        {title ? <p className="app-alert__title">{title}</p> : null}
        <div className="app-alert__text">{children}</div>
        {action ? <div className="app-alert__action">{action}</div> : null}
      </div>
    </div>
  );
}
