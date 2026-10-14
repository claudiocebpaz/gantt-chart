import { Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useSession, type AuthError } from '@/store/session';
import { Alert, Button, FormField, TextInput, useDocumentTitle } from '@/ui';
import { AuthLayout } from './AuthLayout';
import { AUTH_MESSAGES, authErrorMessage, validateEmail } from './messages';
import type { LoginSearch } from './search';

export interface LoginScreenProps {
  search: LoginSearch;
  /** Login correcto: la ruta invalida el router y navega a `redirect` o a /projects. */
  onAuthenticated: () => void;
}

const EMAIL_ID = 'login-email';
const PASSWORD_ID = 'login-password';

/** Ingresar (docs/ui-ux.md §6.1). */
export function LoginScreen({ search, onAuthenticated }: LoginScreenProps) {
  useDocumentTitle('Ingresar');
  const login = useSession((s) => s.login);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [pending, setPending] = useState(false);
  const [serverError, setServerError] = useState<AuthError | null>(null);

  const errors = {
    email: validateEmail(email),
    password: password ? null : AUTH_MESSAGES.passwordRequired,
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setSubmitted(true);
    setServerError(null);
    if (errors.email || errors.password) {
      document.getElementById(errors.email ? EMAIL_ID : PASSWORD_ID)?.focus();
      return;
    }
    setPending(true);
    const result = await login(email, password);
    setPending(false);
    if (result.ok) {
      onAuthenticated();
      return;
    }
    setServerError(result.error);
    if (result.error.code === 'invalid-credentials') {
      setPassword('');
      document.getElementById(PASSWORD_ID)?.focus();
    }
  }

  return (
    <AuthLayout title="Ingresá a Gantt PM" subtitle="Usá el email y la contraseña de tu cuenta.">
      <form className="auth-form" noValidate onSubmit={(event) => void submit(event)}>
        {search.reset === 'ok' && !serverError ? (
          <Alert tone="success">Listo, ya podés ingresar con tu nueva contraseña.</Alert>
        ) : null}
        {serverError ? <Alert tone="danger">{authErrorMessage(serverError)}</Alert> : null}
        <FormField label="Email" id={EMAIL_ID} error={submitted ? errors.email : null} required>
          <TextInput
            type="email"
            size="lg"
            value={email}
            onChange={setEmail}
            autoComplete="username"
            name="email"
            autoFocus
          />
        </FormField>
        <FormField
          label="Contraseña"
          id={PASSWORD_ID}
          error={submitted ? errors.password : null}
          required
        >
          <TextInput
            type="password"
            size="lg"
            revealable
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
            name="password"
          />
        </FormField>
        <div className="auth-form__submit">
          <Button type="submit" variant="primary" size="lg" block loading={pending} loadingLabel="Ingresando…">
            Ingresar
          </Button>
        </div>
        <p className="auth-form__aside">
          <Link to="/forgot-password">¿Olvidaste tu contraseña?</Link>
        </p>
      </form>
    </AuthLayout>
  );
}
