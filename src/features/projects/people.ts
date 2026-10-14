import { useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { ProjectSummary } from '@/store/projects';
import type { LoadStatus } from '@/store/result';
import { useUsers, type UserAdminRow } from '@/store/users';
import type { UserPickerOption } from '@/ui';

type Member = ProjectSummary['members'][number];

/**
 * Personas para elegir como miembros: la lista del admin de usuarios (`useUsers`, solo admins). Se recarga al abrir el
 * modal, así un usuario recién dado de alta ya aparece.
 */
export function usePeople(): { users: UserAdminRow[]; status: LoadStatus; reload: () => void } {
  const { users, status, load } = useUsers(useShallow((s) => ({ users: s.items, status: s.status, load: s.load })));
  useEffect(() => {
    void load();
  }, [load]);
  return { users, status, reload: () => void load() };
}

/**
 * Opciones del selector: los usuarios activos y, además, los que ya están elegidos aunque estén desactivados (si no,
 * el chip desaparecería y se perderían al guardar). El email va como detalle para distinguir homónimos.
 */
export function peopleOptions(users: UserAdminRow[], selected: readonly string[], members: readonly Member[] = []): UserPickerOption[] {
  const chosen = new Set(selected);
  const options: UserPickerOption[] = [];
  const seen = new Set<string>();
  for (const user of users) {
    if (user.disabled && !chosen.has(user.id)) continue;
    seen.add(user.id);
    options.push({
      id: user.id,
      name: user.name,
      avatarUrl: user.avatarUrl,
      detail: user.disabled ? `${user.email} · Desactivado` : user.email,
    });
  }
  // Miembros que la lista no trae (por ejemplo, si todavía está cargando): que no se pierdan sus chips.
  for (const member of members) {
    if (seen.has(member.id)) continue;
    options.push({ id: member.id, name: member.name, avatarUrl: member.avatarUrl });
  }
  return options;
}
