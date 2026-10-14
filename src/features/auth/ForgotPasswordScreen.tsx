import { Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useSession, type AuthError } from '@/store/session';
import { Alert, Button, FormField, Icon, TextInput, useDocumentTitle } from '@/ui';
import { AuthLayout } from './AuthLayout';
import { authErrorMessage, validateEmail } from './messages';

const EMAIL_ID = 'forgot-email';

/**
 * Pedir el link para elegir una contraseña nueva (docs/ui-ux.md §6.2). PocketBase responde igual exista o no el email:
 * la confirmación nunca revela si hay una cuenta.
 */
export function ForgotPasswordScreen() {
  useDocumentTitle('Recuperar contraseña');
  const requestPasswordReset = useSession((s) => s.requestPasswordReset);
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [pending, setPending] = useState(false);
  const [serverError, setServerError] = useState<AuthError | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const emailError = validateEmail(email);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setSubmitted(true);
    setServerError(null);
    if (emailError) {
      document.getElementById(EMAIL_ID)?.focus();
      return;
    }
    setPending(true);
    const result = await requestPasswordReset(email);
    setPending(false);
    // Un error de validación del servidor (formato) se trata igual que un envío: no se revela nada.
    if (result.ok || result.error.code === 'validation') {
      setSentTo(email.trim());
      return;
    }
    setServerError(result.error);
  }

  if (sentTo) {
    return (
      <AuthLayout title="Revisá tu correo">
        <div className="auth-sent" role="status">
          <span className="auth-sent__icon">
            <Icon name="mail" size={24} />
          </span>
          <p className="auth-sent__text">
            Si hay una cuenta con <strong>{sentTo}</strong>, en unos minutos te llega un link para elegir una contraseña
            nueva. Revisá también la carpeta de spam.
          </p>
          <div className="auth-sent__actions">
            <Link to="/login" className="app-link-button app-link-button--primary">
              Volver a ingresar
            </Link>
            <Button
              variant="ghost"
              onClick={() => {
                setSentTo(null);
                setSubmitted(false);
              }}
            >
              Usar otro email
            </Button>
          </div>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Recuperá tu contraseña"
      subtitle="Te mandamos un link para que elijas una nueva."
      footer={<Link to="/login">Volver a ingresar</Link>}
    >
      <form className="auth-form" noValidate onSubmit={(event) => void submit(event)}>
        {serverError ? <Alert tone="danger">{authErrorMessage(serverError)}</Alert> : null}
        <FormField label="Email" id={EMAIL_ID} error={submitted ? emailError : null} required>
          <TextInput type="email" size="lg" value={email} onChange={setEmail} autoComplete="email" name="email" autoFocus />
        </FormField>
        <div className="auth-form__submit">
          <Button type="submit" variant="primary" size="lg" block loading={pending} loadingLabel="Enviando…">
            Enviar link
          </Button>
        </div>
      </form>
    </AuthLayout>
  );
}
