import { cx } from './internal/dom';

export interface ProgressBarProps {
  /** 0 a 100. */
  value: number;
  /** Nombre accesible ("Avance de «Diseño»"). */
  label: string;
  /** Muestra "60%" al lado. */
  showValue?: boolean;
  /** Ancho fijo de la barra en px (por defecto ocupa el espacio disponible). */
  width?: number;
}

export function ProgressBar({ value, label, showValue = false, width }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <span className={cx('app-progress', clamped === 100 && 'app-progress--done')}>
      <span
        className="app-progress__track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped}
        style={width ? { width } : undefined}
      >
        <span className="app-progress__fill" style={{ width: `${clamped}%` }} />
      </span>
      {showValue ? <span className="app-progress__value">{clamped}%</span> : null}
    </span>
  );
}
