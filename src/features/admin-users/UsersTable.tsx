import { useMemo } from 'react';
import type { UserAdminRow } from '@/store/users';
import { Avatar, Card, Menu, Tag, type MenuEntry } from '@/ui';

export type UserAction = 'promote' | 'demote' | 'resend' | 'disable' | 'enable';

export interface UsersTableProps {
  users: UserAdminRow[];
  /** El admin logueado: su fila no se puede cambiar. */
  viewerId: string | null;
  onAction: (action: UserAction, user: UserAdminRow) => void;
}

/**
 * Tabla de usuarios (docs/ui-ux.md §6.10). Es una tabla ARIA sobre CSS grid: en escritorio se ve como tabla y en
 * celular cada fila se apila como tarjeta, sin perder la semántica de filas y celdas.
 */
export function UsersTable({ users, viewerId, onAction }: UsersTableProps) {
  return (
    <Card padding="none" as="div">
      <div role="table" aria-label="Usuarios" aria-rowcount={users.length + 1} className="users-table">
        <div role="rowgroup" className="users-table__head">
          <div role="row" className="users-row users-row--head">
            <span role="columnheader" className="users-row__user">
              Usuario
            </span>
            <span role="columnheader" className="users-row__role">
              Rol
            </span>
            <span role="columnheader" className="users-row__status">
              Estado
            </span>
            <span role="columnheader" className="users-row__actions">
              <span className="app-visually-hidden">Acciones</span>
            </span>
          </div>
        </div>
        <div role="rowgroup">
          {users.map((user) => (
            <UserRow key={user.id} user={user} isSelf={user.id === viewerId} onAction={onAction} />
          ))}
        </div>
      </div>
    </Card>
  );
}

function menuItems(user: UserAdminRow, isSelf: boolean): MenuEntry[] {
  const role: MenuEntry =
    user.role === 'admin' ? { id: 'demote', label: 'Hacer miembro' } : { id: 'promote', label: 'Hacer admin' };
  if (isSelf) {
    return [
      { type: 'label', label: 'No podés cambiar tu propia cuenta' },
      { ...role, disabled: true },
      { type: 'separator' },
      { id: 'disable', label: 'Desactivar', tone: 'danger', disabled: true },
    ];
  }
  if (user.disabled) return [role, { type: 'separator' }, { id: 'enable', label: 'Reactivar' }];
  return [
    role,
    { id: 'resend', label: 'Reenviar invitación' },
    { type: 'separator' },
    { id: 'disable', label: 'Desactivar', tone: 'danger' },
  ];
}

function UserRow({
  user,
  isSelf,
  onAction,
}: {
  user: UserAdminRow;
  isSelf: boolean;
  onAction: UsersTableProps['onAction'];
}) {
  const items = useMemo(() => menuItems(user, isSelf), [user, isSelf]);
  return (
    <div role="row" className={`users-row${user.disabled ? ' users-row--disabled' : ''}`}>
      <div role="cell" className="users-row__user">
        <Avatar user={user} size={32} decorative muted={user.disabled} />
        <div className="users-row__identity">
          <span className="users-row__name">
            <span className="users-row__name-text">{user.name}</span>
            {isSelf ? <Tag tone="primary">Vos</Tag> : null}
          </span>
          <span className="users-row__email">{user.email}</span>
        </div>
      </div>
      <div role="cell" className="users-row__role">
        <Tag tone={user.role === 'admin' ? 'primary' : 'neutral'}>{user.role === 'admin' ? 'Admin' : 'Miembro'}</Tag>
      </div>
      <div role="cell" className="users-row__status">
        <Tag tone={user.disabled ? 'neutral' : 'success'}>{user.disabled ? 'Desactivado' : 'Activo'}</Tag>
      </div>
      <div role="cell" className="users-row__actions">
        <Menu
          label={`Acciones para ${user.name}`}
          triggerIcon="dots-h"
          align="end"
          items={items}
          onSelect={(id) => onAction(id as UserAction, user)}
        />
      </div>
    </div>
  );
}
