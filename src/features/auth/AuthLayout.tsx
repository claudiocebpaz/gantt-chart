import type { ReactNode } from 'react';
import { AppLogo, SegmentedControl, useThemePreference, type ThemePreference } from '@/ui';
import './auth.css';

export interface AuthLayoutProps {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  /** Debajo de la tarjeta (por ejemplo "Volver a ingresar"). */
  footer?: ReactNode;
}

/** Marco de las pantallas de acceso: logo, tarjeta centrada y selector de tema (docs/ui-ux.md §6). */
export function AuthLayout({ title, subtitle, children, footer }: AuthLayoutProps) {
  const { preference, setPreference } = useThemePreference();
  return (
    <div className="auth-layout">
      <main className="auth-layout__main" id="contenido">
        <div className="auth-layout__brand">
          <AppLogo size="lg" />
        </div>
        <section className="auth-card" aria-labelledby="auth-title">
          <header className="auth-card__header">
            <h1 className="auth-card__title" id="auth-title">
              {title}
            </h1>
            {subtitle ? <p className="auth-card__subtitle">{subtitle}</p> : null}
          </header>
          {children}
        </section>
        {footer ? <div className="auth-layout__footer">{footer}</div> : null}
      </main>
      <div className="auth-layout__theme">
        <SegmentedControl<ThemePreference>
          ariaLabel="Tema"
          size="sm"
          value={preference}
          options={[
            { value: 'system', label: 'Sistema' },
            { value: 'light', label: 'Claro' },
            { value: 'dark', label: 'Oscuro' },
          ]}
          onChange={setPreference}
        />
      </div>
    </div>
  );
}
