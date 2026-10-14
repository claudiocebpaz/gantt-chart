import { useId, useRef, useState, type FormEvent } from 'react';
import { useUsers, type Role, type UserAdminRow } from '@/store/users';
import { Alert, Button, FormField, Modal, Select, TextInput, useNotify } from '@/ui';
import { emailFieldError, splitMutationError, validateEmail } from './errors';

export const USER_NAME_MAX = 80;

type Field = 'name' | 'email' | 'role';

const ROLE_OPTIONS = [
  { value: 'member', label: 'Miembro' },
  { value: 'admin', label: 'Administrador' },
];

const ROLE_HINTS: Record<Role, string> = {
  member: 'Ve los proyectos en los que lo sumes y puede editar sus tareas.',
  admin: 'Ve todos los proyectos, los crea y archiva, y administra usuarios.',
};

export interface InviteUserModalProps {
  onClose: () => void;
}

/**
 * Alta de usuario con invitación (docs/ui-ux.md §6.10): crea la cuenta y manda el mail de reset, que es la invitación.
 * Si la cuenta se creó pero el mail no salió (por ejemplo, por el límite de envíos), el modal pasa a ofrecer el reenvío.
 */
export function InviteUserModal({ onClose }: InviteUserModalProps) {
  const [notSent, setNotSent] = useState<UserAdminRow | null>(null);
  return notSent ? (
    <InvitationNotSent user={notSent} onClose={onClose} />
  ) : (
    <InviteForm onClose={onClose} onNotSent={setNotSent} />
  );
}

function InviteForm({ onClose, onNotSent }: { onClose: () => void; onNotSent: (user: UserAdminRow) => void }) {
  const invite = useUsers((s) => s.invite);
  const notify = useNotify();
  const ids = useId();
  const nameId = `${ids}-name`;
  const emailId = `${ids}-email`;
  const roleId = `${ids}-role`;
  const formRef = useRef<HTMLFormElement>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('member');
  const [submitted, setSubmitted] = useState(false);
  const [pending, setPending] = useState(false);
  const [serverFields, setServerFields] = useState<Partial<Record<Field, string>>>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const local = {
    name: name.trim() ? null : 'Ingresá el nombre.',
    email: validateEmail(email),
  };
  const errors = {
    name: (submitted ? local.name : null) ?? serverFields.name ?? null,
    email: (submitted ? local.email : null) ?? emailFieldError(serverFields.email),
    role: serverFields.role ?? null,
  };

  const clearServerField = (field: Field) =>
    setServerFields((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setSubmitted(true);
    setServerError(null);
    setServerFields({});
    if (local.name || local.email) {
      document.getElementById(local.name ? nameId : emailId)?.focus();
      return;
    }
    setPending(true);
    const result = await invite({ name: name.trim(), email: email.trim(), role });
    setPending(false);
    if (result.ok) {
      if (result.value.invitationSent) {
        notify.success(`Invitación enviada a ${result.value.user.email}.`);
        onClose();
      } else {
        onNotSent(result.value.user);
      }
      return;
    }
    const { fields, general } = splitMutationError<Field>(result, ['name', 'email', 'role']);
    setServerFields(fields);
    setServerError(general);
    const firstInvalid = fields.name ? nameId : fields.email ? emailId : fields.role ? roleId : null;
    if (firstInvalid) document.getElementById(firstInvalid)?.focus();
  }

  const close = () => {
    if (!pending) onClose();
  };

  return (
    <Modal
      open
      title="Nuevo usuario"
      description="Le mandamos un mail para que elija su contraseña. El link vale 24 horas: si vence, reenviá la invitación."
      onClose={close}
      hideClose={pending}
      footer={
        <>
          <Button variant="secondary" disabled={pending} onClick={close}>
            Cancelar
          </Button>
          <Button variant="primary" loading={pending} loadingLabel="Creando…" onClick={() => formRef.current?.requestSubmit()}>
            Crear y enviar invitación
          </Button>
        </>
      }
    >
      <form ref={formRef} className="users-form" noValidate onSubmit={(event) => void submit(event)}>
        {serverError ? <Alert tone="danger">{serverError}</Alert> : null}
        <FormField label="Nombre" id={nameId} required error={errors.name}>
          <TextInput
            value={name}
            onChange={(value) => {
              setName(value);
              clearServerField('name');
            }}
            name="name"
            autoComplete="off"
            maxLength={USER_NAME_MAX}
            placeholder="Por ejemplo, Ana Pérez"
          />
        </FormField>
        <FormField label="Email" id={emailId} required error={errors.email}>
          <TextInput
            type="email"
            value={email}
            onChange={(value) => {
              setEmail(value);
              clearServerField('email');
            }}
            name="email"
            autoComplete="off"
            placeholder="ana@empresa.com"
          />
        </FormField>
        <FormField label="Rol" id={roleId} hint={ROLE_HINTS[role]} error={errors.role}>
          <Select
            value={role}
            options={ROLE_OPTIONS}
            onChange={(value) => {
              setRole(value === 'admin' ? 'admin' : 'member');
              clearServerField('role');
            }}
            name="role"
          />
        </FormField>
        {/* Enter en un campo envía el formulario (el botón visible está en el pie del modal, fuera del <form>). */}
        <button type="submit" className="app-visually-hidden" tabIndex={-1} aria-hidden="true" />
      </form>
    </Modal>
  );
}

/** La cuenta quedó creada pero el mail no salió: se ofrece reenviarlo ahí mismo. */
function InvitationNotSent({ user, onClose }: { user: UserAdminRow; onClose: () => void }) {
  const resend = useUsers((s) => s.resendInvitation);
  const notify = useNotify();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function retry() {
    if (pending) return;
    setPending(true);
    setError(null);
    const result = await resend(user.email);
    setPending(false);
    if (result.ok) {
      notify.success(`Invitación enviada a ${user.email}.`);
      onClose();
    } else {
      setError(result.error);
    }
  }

  const close = () => {
    if (!pending) onClose();
  };

  return (
    <Modal
      open
      title={`Creamos la cuenta de ${user.name}`}
      onClose={close}
      hideClose={pending}
      initialFocus="footer-last"
      footer={
        <>
          <Button variant="secondary" disabled={pending} onClick={close}>
            Cerrar
          </Button>
          <Button variant="primary" loading={pending} loadingLabel="Reenviando…" onClick={() => void retry()}>
            Reenviar invitación
          </Button>
        </>
      }
    >
      <Alert tone="warning" title="No pudimos mandar la invitación">
        Puede pasar si se mandaron muchos mails seguidos. Esperá unos minutos y reenviala: hasta que le llegue, no
        puede ingresar. También la podés reenviar más tarde desde el menú del usuario.
      </Alert>
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </Modal>
  );
}
