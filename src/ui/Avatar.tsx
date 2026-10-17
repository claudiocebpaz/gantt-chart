import { Avatar as SvarAvatar } from '@svar-ui/react-core';
import { useMemo } from 'react';
import { cx } from './internal/dom';

/** Tonos medios con texto blanco ≥ 4.5:1 (docs/ui-ux.md §2.1). */
const AVATAR_COLORS = ['#4263eb', '#7048e8', '#ae3ec9', '#d6336c', '#c2410c', '#237032', '#0b7285', '#364fc7'];

/**
 * Paleta categórica para distinguir personas entre sí (el Gantt coloreado por responsable, docs/ui-ux.md §2.1).
 * Blanco encima ≥ 4.9:1 y ≥ 3:1 contra la superficie oscura, así que sirve igual en claro y en oscuro. Ordenada para
 * que los primeros colores sean los más distintos entre sí.
 */
export const PERSON_COLORS: readonly string[] = [
  '#2563d9',
  '#c2410c',
  '#237a3b',
  '#c2255c',
  '#0e7c86',
  '#7048e8',
  '#8a6500',
  '#ab37a8',
  '#56649e',
  '#9a4f6a',
];

/** Color estable para las iniciales de un usuario. */
export function avatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length]!;
}

export type AvatarSize = 20 | 24 | 28 | 32 | 40 | 64 | 96;

export interface AvatarUser {
  id: string;
  name: string;
  /** URL de la foto (thumb). Sin foto, iniciales. */
  avatarUrl?: string | null;
}

export interface AvatarProps {
  user: AvatarUser;
  size?: AvatarSize;
  /** Si el nombre ya está escrito al lado, el avatar es decorativo y no se anuncia. */
  decorative?: boolean;
  /** Atenuado (usuario desactivado). */
  muted?: boolean;
  /**
   * Fondo de las iniciales (sin foto), en hex: por ejemplo el color de la persona en `PERSON_COLORS`. Por defecto,
   * uno estable derivado del id (`avatarColor`).
   */
  color?: string;
}

function toSvarUser(user: AvatarUser, color?: string) {
  return {
    id: user.id,
    name: user.name,
    avatar: user.avatarUrl ?? undefined,
    color: color ?? avatarColor(user.id || user.name),
  };
}

export function Avatar({ user, size = 32, decorative = false, muted = false, color }: AvatarProps) {
  const value = useMemo(() => toSvarUser(user, color), [user, color]);
  return (
    <span
      className={cx('app-avatar', muted && 'app-avatar--muted')}
      style={{ width: size, height: size }}
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': user.name, title: user.name })}
    >
      <SvarAvatar value={value} size={size} />
    </span>
  );
}

export interface AvatarGroupProps {
  users: AvatarUser[];
  /** Máximo de avatares visibles; el resto se resume en "+N". Por defecto 5. */
  max?: number;
  size?: AvatarSize;
}

/** Avatares apilados con superposición. Anuncia y muestra en tooltip la lista de nombres. */
export function AvatarGroup({ users, max = 5, size = 28 }: AvatarGroupProps) {
  const value = useMemo(() => users.map((u) => toSvarUser(u)), [users]);
  const label = useMemo(() => describeUsers(users.map((u) => u.name)), [users]);
  if (users.length === 0) return null;
  const visible = Math.min(users.length, max);
  const width = size + (visible - 1) * size * 0.75;
  return (
    <span className="app-avatar-group" role="img" aria-label={label} title={label} style={{ width, height: size }}>
      <SvarAvatar value={value} size={size} limit={max} />
    </span>
  );
}

/** "Ana", "Ana y Juan", "Ana, Juan y 3 más". */
export function describeUsers(names: string[], max = 3): string {
  if (names.length === 0) return '';
  if (names.length === 1) return names[0]!;
  if (names.length <= max) return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;
  return `${names.slice(0, max).join(', ')} y ${names.length - max} más`;
}
