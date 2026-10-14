import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useSession } from '@/store/session';
import { useUsers, type UserAdminRow } from '@/store/users';
import {
  Button,
  ConfirmAction,
  EmptyState,
  Page,
  PageHeader,
  Spinner,
  TextInput,
  useDocumentTitle,
  useNotify,
  type ConfirmActionProps,
} from '@/ui';
import { InviteUserModal } from './InviteUserModal';
import { UsersTable, type UserAction } from './UsersTable';
import './admin-users.css';

type ConfirmKind = Exclude<UserAction, 'enable'>;

/** Sin tildes ni mayúsculas, para buscar "perez" y encontrar "Pérez". */
function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es');
}

function countLabel(users: UserAdminRow[]): string {
  const disabled = users.filter((u) => u.disabled).length;
  const total = users.length === 1 ? '1 usuario' : `${users.length} usuarios`;
  if (disabled === 0) return total;
  return `${total} · ${disabled === 1 ? '1 desactivado' : `${disabled} desactivados`}`;
}

/** Usuarios (/admin/users, solo admin; la ruta muestra "Sin acceso" a los demás). docs/ui-ux.md §6.10. */
export function AdminUsersScreen() {
  useDocumentTitle('Usuarios');
  const viewerId = useSession((s) => s.user?.id ?? null);
  const { items, status, error, load, setRole, setDisabled, resendInvitation } = useUsers(
    useShallow((s) => ({
      items: s.items,
      status: s.status,
      error: s.error,
      load: s.load,
      setRole: s.setRole,
      setDisabled: s.setDisabled,
      resendInvitation: s.resendInvitation,
    })),
  );
  const notify = useNotify();
  const [query, setQuery] = useState('');
  const [inviting, setInviting] = useState(false);
  const [confirm, setConfirm] = useState<{ kind: ConfirmKind; userId: string } | null>(null);

  useEffect(() => {
    void load();
  }, [load]);

  // Mientras recarga se sigue viendo la lista anterior (todos los admins ven a todos los usuarios).
  const phase = status === 'error' ? 'error' : status === 'ready' || items.length > 0 ? 'ready' : 'loading';

  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    if (!q) return items;
    return items.filter((u) => normalize(u.name).includes(q) || normalize(u.email).includes(q));
  }, [items, query]);

  const target = confirm ? items.find((u) => u.id === confirm.userId) : undefined;

  const onAction = async (action: UserAction, user: UserAdminRow) => {
    if (user.id === viewerId) return; // la fila propia no ofrece cambios (docs/ui-ux.md §6.10)
    if (action === 'enable') {
      const result = await setDisabled(user.id, false);
      if (!result.ok) notify.error(result.error);
      return;
    }
    setConfirm({ kind: action, userId: user.id });
  };

  const newUser = (
    <Button variant="primary" icon="plus" onClick={() => setInviting(true)}>
      Nuevo usuario
    </Button>
  );

  return (
    <Page>
      <PageHeader title="Usuarios" description="Quién puede entrar a Gantt PM y con qué rol." actions={newUser} />

      {phase === 'error' ? (
        <EmptyState
          tone="danger"
          icon="alert"
          title="No pudimos cargar los usuarios"
          description={error ?? 'Algo salió mal. Probá de nuevo en un rato.'}
          actions={
            <Button variant="primary" icon="refresh" onClick={() => void load()}>
              Reintentar
            </Button>
          }
        />
      ) : phase === 'loading' ? (
        <Spinner size="lg" centered showLabel delay={300} label="Cargando usuarios…" />
      ) : items.length === 0 ? (
        <EmptyState
          icon="account"
          title="Todavía no hay usuarios"
          description="Sumá a tu equipo: cada persona recibe un mail para elegir su contraseña."
          actions={newUser}
        />
      ) : (
        <>
          <div className="users-toolbar">
            <div className="users-toolbar__search">
              <TextInput
                value={query}
                onChange={setQuery}
                icon="search"
                clearable
                ariaLabel="Buscar usuarios"
                placeholder="Buscar por nombre o email"
              />
            </div>
            <p className="users-toolbar__count" aria-live="polite">
              {query.trim() ? `${filtered.length} de ${items.length}` : countLabel(items)}
            </p>
          </div>
          {filtered.length === 0 ? (
            <EmptyState
              icon="search"
              title="No encontramos a nadie"
              description={`Nadie coincide con «${query.trim()}».`}
              actions={<Button onClick={() => setQuery('')}>Limpiar búsqueda</Button>}
            />
          ) : (
            <UsersTable users={filtered} viewerId={viewerId} onAction={(a, u) => void onAction(a, u)} />
          )}
        </>
      )}

      {inviting ? <InviteUserModal onClose={() => setInviting(false)} /> : null}
      {confirm && target ? (
        <ConfirmAction
          key={`${confirm.kind}-${target.id}`}
          open
          {...confirmCopy(confirm.kind, target)}
          onConfirm={async () => {
            if (confirm.kind === 'resend') {
              const result = await resendInvitation(target.email);
              if (!result.ok) throw new Error(result.error);
              setConfirm(null);
              notify.success(`Invitación reenviada a ${target.email}.`);
              return;
            }
            const result =
              confirm.kind === 'disable'
                ? await setDisabled(target.id, true)
                : await setRole(target.id, confirm.kind === 'promote' ? 'admin' : 'member');
            if (!result.ok) throw new Error(result.error);
            setConfirm(null);
          }}
          onCancel={() => setConfirm(null)}
        />
      ) : null}
    </Page>
  );
}

type ConfirmCopy = Pick<ConfirmActionProps, 'title' | 'message' | 'confirmLabel' | 'confirmingLabel' | 'tone'>;

function confirmCopy(kind: ConfirmKind, user: UserAdminRow): ConfirmCopy {
  switch (kind) {
    case 'promote':
      return {
        title: `¿Hacer admin a ${user.name}?`,
        message: 'Va a ver todos los proyectos, crearlos y archivarlos, y administrar usuarios.',
        confirmLabel: 'Hacer admin',
        confirmingLabel: 'Guardando…',
        tone: 'primary',
      };
    case 'demote':
      return {
        title: `¿Hacer miembro a ${user.name}?`,
        message: 'Deja de administrar proyectos y usuarios. Solo va a ver los proyectos en los que es miembro.',
        confirmLabel: 'Hacer miembro',
        confirmingLabel: 'Guardando…',
        tone: 'danger',
      };
    case 'disable':
      return {
        title: `¿Desactivar a ${user.name}?`,
        message: 'No va a poder ingresar. Sus tareas y su historial se conservan, y la podés reactivar cuando quieras.',
        confirmLabel: 'Desactivar',
        confirmingLabel: 'Desactivando…',
        tone: 'danger',
      };
    case 'resend':
      return {
        title: `¿Reenviar la invitación a ${user.name}?`,
        message: `Le mandamos a ${user.email} un link para elegir su contraseña. Si ya le mandaste uno hace menos de 2 minutos, no sale otro: esperá y probá de nuevo.`,
        confirmLabel: 'Reenviar',
        confirmingLabel: 'Reenviando…',
        tone: 'primary',
      };
  }
}
