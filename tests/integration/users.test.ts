import { ClientResponseError } from 'pocketbase';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type Fixture,
  type UserRecord,
  createFixture,
  createUser,
  expectStatus,
  login,
} from './helpers/fixtures';
import { type EphemeralPocketBase, startPb } from './helpers/pb';

describe('users: rol y desactivación', () => {
  let pb: EphemeralPocketBase;
  let fx: Fixture;

  beforeAll(async () => {
    pb = await startPb();
    fx = await createFixture(pb);
  });

  afterAll(async () => {
    await pb?.stop();
  });

  it('un member edita su perfil pero no su role ni su disabled (404)', async () => {
    const users = fx.member.client.collection('users');
    const id = fx.member.record.id;

    const renamed = await users.update<UserRecord>(id, { name: 'Miembro renombrado' });
    expect(renamed.name).toBe('Miembro renombrado');

    await expectStatus(users.update(id, { role: 'admin' }), 404);
    await expectStatus(users.update(id, { disabled: true }), 404);
    await expectStatus(users.update(id, { name: 'Con rol', role: 'admin' }), 404);

    // Reenviar el mismo valor no es un cambio (`:changed`): un formulario de perfil completo pasa.
    const same = await users.update<UserRecord>(id, { name: 'Miembro', role: 'member', disabled: false });
    expect(same).toMatchObject({ name: 'Miembro', role: 'member', disabled: false });

    const stored = await fx.superuser.collection('users').getOne<UserRecord>(id);
    expect(stored).toMatchObject({ role: 'member', disabled: false });
  });

  it('un member no edita a otro usuario (404)', async () => {
    await expectStatus(fx.member.client.collection('users').update(fx.nonMember.record.id, { name: 'x' }), 404);
    await expectStatus(fx.member.client.collection('users').update(fx.admin.record.id, { role: 'member' }), 404);
  });

  it('el admin cambia role y disabled de otros', async () => {
    const target = await createUser(pb, fx.superuser, { role: 'member', name: 'Ascendido' });
    const users = fx.admin.client.collection('users');

    const promoted = await users.update<UserRecord>(target.record.id, { role: 'admin' });
    expect(promoted.role).toBe('admin');

    const disabled = await users.update<UserRecord>(target.record.id, { disabled: true });
    expect(disabled.disabled).toBe(true);

    const restored = await users.update<UserRecord>(target.record.id, { role: 'member', disabled: false });
    expect(restored).toMatchObject({ role: 'member', disabled: false });
  });

  it('un usuario deshabilitado no puede loguearse y su token vigente deja de servir', async () => {
    const target = await createUser(pb, fx.superuser, { role: 'member', name: 'Por desactivar' });
    await fx.superuser.collection('projects').update(fx.project.id, { 'members+': target.record.id });
    // Con el token vigente ve el proyecto.
    await target.client.collection('projects').getOne(fx.project.id);

    await fx.admin.client.collection('users').update(target.record.id, { disabled: true });

    // authRule: el login falla.
    await expect(login(pb.url, target.email, target.password)).rejects.toBeInstanceOf(ClientResponseError);
    // El token emitido antes sigue siendo válido para PocketBase, pero las reglas lo frenan.
    await expectStatus(target.client.collection('projects').getOne(fx.project.id), 404);
    const tasks = await target.client.collection('tasks').getList(1, 50);
    expect(tasks.totalItems).toBe(0);
    await expectStatus(
      target.client.collection('tasks').update(fx.tasks.a.id, { text: 'x', version: fx.tasks.a.version + 1 }),
      404,
    );
  });

  it('signup cerrado: ni anónimos ni members crean usuarios; el admin sí', async () => {
    const data = (email: string) => ({
      email,
      password: 'test-password-signup',
      passwordConfirm: 'test-password-signup',
      name: 'Nuevo',
      role: 'member',
    });
    await expectStatus(fx.anon.collection('users').create(data('anon-signup@test.local')), 400);
    await expectStatus(fx.member.client.collection('users').create(data('member-signup@test.local')), 400);
    const created = await fx.admin.client.collection('users').create<UserRecord>(data('admin-signup@test.local'));
    expect(created.role).toBe('member');
  });
});
