import PocketBase, { type RecordModel } from 'pocketbase';
import { BASE_URL, SUPERUSER } from './env';

/** Cliente autenticado como superuser. */
export async function superuserClient(): Promise<PocketBase> {
  const pb = new PocketBase(BASE_URL);
  pb.autoCancellation(false);
  await pb.collection('_superusers').authWithPassword(SUPERUSER.email, SUPERUSER.password);
  return pb;
}

/** Id de un proyecto por nombre (los specs necesitan su URL directa). */
export async function projectIdByName(name: string): Promise<string> {
  const pb = await superuserClient();
  const found = await pb.collection('projects').getFirstListItem(pb.filter('name = {:name}', { name }));
  return found.id;
}

/** Crea un usuario member, o devuelve el existente si ya hay uno con ese email. */
export async function createUser(
  pb: PocketBase,
  user: { email: string; password: string; name: string },
): Promise<RecordModel> {
  const found = await pb.collection('users').getList(1, 1, { filter: pb.filter('email = {:email}', { email: user.email }) });
  return (
    found.items[0] ??
    pb.collection('users').create({
      email: user.email,
      emailVisibility: true,
      password: user.password,
      passwordConfirm: user.password,
      name: user.name,
      role: 'member',
      disabled: false,
    })
  );
}
