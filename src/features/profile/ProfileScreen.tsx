import { useState, type FormEvent } from 'react';
import { useSession, type AuthError, type SessionUser } from '@/store/session';
import {
  Alert,
  AvatarUpload,
  Button,
  Card,
  FormField,
  Page,
  PageHeader,
  Tag,
  TextInput,
  useDocumentTitle,
  useNotify,
  type AvatarChange,
} from '@/ui';
import './profile.css';

const NAME_ID = 'profile-name';
const NAME_MAX = 80;

function errorMessage(error: AuthError): string {
  switch (error.code) {
    case 'network':
      return 'No pudimos conectarnos con el servidor. Revisá tu conexión.';
    case 'rate-limited':
      return 'Hiciste muchos intentos seguidos. Esperá un minuto y probá de nuevo.';
    case 'validation':
      if (error.fields?.avatar) return 'No pudimos guardar la foto. Elegí una imagen JPG, PNG, WEBP o GIF de hasta 5 MB.';
      return 'Revisá los datos e intentá de nuevo.';
    case 'forbidden':
      return 'Tu sesión venció. Ingresá de nuevo para seguir.';
    default:
      return 'Algo salió mal. Probá de nuevo en un rato.';
  }
}

/** Mi perfil: nombre y foto (docs/ui-ux.md §6.4). */
export function ProfileScreen() {
  useDocumentTitle('Mi perfil');
  const user = useSession((s) => s.user);
  if (!user) return null; // la ruta autenticada garantiza la sesión
  return <ProfileForm key={user.id} user={user} />;
}

function ProfileForm({ user }: { user: SessionUser }) {
  const updateProfile = useSession((s) => s.updateProfile);
  const notify = useNotify();
  const [name, setName] = useState(user.name);
  const [avatar, setAvatar] = useState<AvatarChange>({ kind: 'keep' });
  const [submitted, setSubmitted] = useState(false);
  const [pending, setPending] = useState(false);
  const [serverError, setServerError] = useState<AuthError | null>(null);

  const trimmed = name.trim();
  const nameError = !trimmed ? 'Ingresá tu nombre.' : trimmed.length > NAME_MAX ? `Hasta ${NAME_MAX} caracteres.` : null;
  const avatarChanged = avatar.kind === 'set' || (avatar.kind === 'remove' && user.avatarUrl !== null);
  const dirty = trimmed !== user.name || avatarChanged;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || !dirty) return;
    setSubmitted(true);
    setServerError(null);
    if (nameError) {
      document.getElementById(NAME_ID)?.focus();
      return;
    }
    setPending(true);
    const result = await updateProfile({
      name: trimmed !== user.name ? trimmed : undefined,
      avatar: avatar.kind === 'set' ? avatar.file : avatar.kind === 'remove' ? null : undefined,
    });
    setPending(false);
    if (!result.ok) {
      setServerError(result.error);
      return;
    }
    setAvatar({ kind: 'keep' });
    setSubmitted(false);
    setName(trimmed);
    notify.success('Perfil actualizado.');
  }

  return (
    <Page width="narrow">
      <PageHeader title="Mi perfil" description="Tu nombre y tu foto se ven en los proyectos y en el historial." />
      <Card padding="lg" ariaLabel="Datos del perfil">
        <form className="profile-form" noValidate onSubmit={(event) => void submit(event)}>
          {serverError ? <Alert tone="danger">{errorMessage(serverError)}</Alert> : null}
          <div className="profile-form__photo">
            <AvatarUpload
              user={{ id: user.id, name: trimmed || user.name }}
              currentUrl={user.avatarUrl}
              value={avatar}
              onChange={setAvatar}
              disabled={pending}
            />
          </div>
          <div className="profile-form__fields">
            <FormField label="Nombre" id={NAME_ID} error={submitted ? nameError : null} required>
              <TextInput value={name} onChange={setName} autoComplete="name" name="name" maxLength={NAME_MAX} />
            </FormField>
            <FormField label="Email" hint="Para cambiar tu email, hablá con un administrador.">
              <TextInput value={user.email} onChange={() => {}} readOnly type="email" />
            </FormField>
            <div className="profile-form__role">
              <span className="profile-form__role-label">Rol</span>
              <Tag tone={user.role === 'admin' ? 'primary' : 'neutral'}>{user.role === 'admin' ? 'Admin' : 'Miembro'}</Tag>
            </div>
          </div>
          <div className="profile-form__actions">
            <Button type="submit" variant="primary" disabled={!dirty} loading={pending} loadingLabel="Guardando…">
              Guardar cambios
            </Button>
          </div>
        </form>
      </Card>
    </Page>
  );
}
