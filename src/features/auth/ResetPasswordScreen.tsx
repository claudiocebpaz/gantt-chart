import { Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useSession, type AuthError } from '@/store/session';
import { Alert, Button, EmptyState, FormField, TextInput, useDocumentTitle } from '@/ui';
import { AuthLayout } from './AuthLayout';
import { AUTH_MESSAGES, MIN_PASSWORD_LENGTH, authErrorMessage, validateNewPassword } from './messages';
import type { ResetPasswordSearch } from './search';

export interface ResetPasswordScreenProps {
  search: ResetPasswordSearch;
  /** Contraseña cambiada: la ruta navega a /login?reset=ok (no inicia sesión). */
  onPasswordChanged: () => void;
}

const PASSWORD_ID = 'reset-password';
const CONFIRM_ID = 'reset-password-confirm';

/**
 * Elegir una contraseña nueva desde el link del mail (docs/ui-ux.md §6.3). Es también la invitación de un usuario nuevo.
 */
export function ResetPasswordScreen({ search, onPasswordChanged }: ResetPasswordScreenProps) {
  useDocumentTitle('Nueva contraseña');
  const confirmPasswordReset = useSession((s) => s.confirmPasswordReset);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [pending, setPending] = useState(false);
  const [serverError, setServerError] = useState<AuthError | null>(null);

  if (!search.token) {
    return (
      <AuthLayout title="Este link no es válido">
        <EmptyState
          compact
          icon="alert"
          title="Falta el código del link"
          description="Pedí uno nuevo desde «¿Olvidaste tu contraseña?»."
          actions={
            <Link to="/forgot-password" className="app-link-button app-link-button--primary">
              Pedir un link nuevo
            </Link>
          }
        />
      </AuthLayout>
    );
  }

  const token = search.token;
  const errors = {
    password: validateNewPassword(password),
    confirm: !confirm ? AUTH_MESSAGES.passwordRequired : confirm !== password ? AUTH_MESSAGES.passwordMismatch : null,
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setSubmitted(true);
    setServerError(null);
    if (errors.password || errors.confirm) {
      document.getElementById(errors.password ? PASSWORD_ID : CONFIRM_ID)?.focus();
      return;
    }
    setPending(true);
    const result = await confirmPasswordReset(token, password, confirm);
    setPending(false);
    if (result.ok) {
      onPasswordChanged();
      return;
    }
    setServerError(result.error);
  }

  const serverMessage =
    serverError?.code === 'validation' ? 'Revisá la contraseña: no cumple los requisitos.' : serverError ? authErrorMessage(serverError) : null;

  return (
    <AuthLayout
      title="Elegí una contraseña nueva"
      subtitle="La vas a usar para ingresar a Gantt PM."
      footer={<Link to="/login">Volver a ingresar</Link>}
    >
      <form className="auth-form" noValidate onSubmit={(event) => void submit(event)}>
        {serverMessage ? (
          <Alert
            tone="danger"
            action={serverError?.code === 'invalid-token' ? <Link to="/forgot-password">Pedir un link nuevo</Link> : undefined}
          >
            {serverMessage}
          </Alert>
        ) : null}
        <FormField
          label="Contraseña nueva"
          id={PASSWORD_ID}
          hint={`Mínimo ${MIN_PASSWORD_LENGTH} caracteres.`}
          error={submitted ? errors.password : null}
          required
        >
          <TextInput
            type="password"
            size="lg"
            revealable
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            name="password"
            autoFocus
          />
        </FormField>
        <FormField label="Repetí la contraseña" id={CONFIRM_ID} error={submitted ? errors.confirm : null} required>
          <TextInput
            type="password"
            size="lg"
            value={confirm}
            onChange={setConfirm}
            autoComplete="new-password"
            name="passwordConfirm"
          />
        </FormField>
        <div className="auth-form__submit">
          <Button type="submit" variant="primary" size="lg" block loading={pending} loadingLabel="Guardando…">
            Guardar contraseña
          </Button>
        </div>
      </form>
    </AuthLayout>
  );
}
