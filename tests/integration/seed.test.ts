import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { type Change, detectConflicts, revert } from '@core/domain';
import type PocketBase from 'pocketbase';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PbTransport } from '@/pb/transport';
import {
  type ChangesetRecord,
  type LinkRecord,
  type ProjectRecord,
  type TaskRecord,
  type UserRecord,
  login,
  superuserClient,
} from './helpers/fixtures';
import { type EphemeralPocketBase, startPb } from './helpers/pb';
import { domainCtx, stateOf } from './helpers/sync';

const execFileAsync = promisify(execFile);
const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

const ADMIN_EMAIL = 'seed-admin@test.local';
const ADMIN_PASSWORD = 'seed-admin-pass-1';
const MEMBER_PASSWORD = 'seed-member-pass-1';
const MEMBER_EMAILS = ['mateo.rojas@example.com', 'valentina.diaz@example.com'];

describe('seed (scripts/seed.ts)', () => {
  let pb: EphemeralPocketBase;
  let su: PocketBase;

  function runSeed(env: Record<string, string | undefined> = {}) {
    return execFileAsync(process.execPath, ['scripts/seed.ts'], {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        PB_URL: pb.url,
        PB_SUPERUSER_EMAIL: pb.superuserEmail,
        PB_SUPERUSER_PASSWORD: pb.superuserPassword,
        SEED_ADMIN_EMAIL: ADMIN_EMAIL,
        SEED_ADMIN_PASSWORD: ADMIN_PASSWORD,
        SEED_MEMBER_PASSWORD: MEMBER_PASSWORD,
        ...env,
      },
    });
  }

  async function counts() {
    return {
      users: (await su.collection('users').getFullList()).length,
      projects: (await su.collection('projects').getFullList()).length,
      tasks: (await su.collection('tasks').getFullList()).length,
      links: (await su.collection('links').getFullList()).length,
      changesets: (await su.collection('changesets').getFullList()).length,
    };
  }

  beforeAll(async () => {
    pb = await startPb();
    su = await superuserClient(pb);
  });

  afterAll(async () => {
    await pb?.stop();
  });

  it('sin las variables obligatorias falla con un mensaje claro y no crea nada', async () => {
    const stderrOf = (env: Record<string, string>) =>
      runSeed(env).then(
        () => '',
        (e: { stderr: string }) => e.stderr,
      );
    expect(await stderrOf({ SEED_MEMBER_PASSWORD: '' })).toContain('SEED_MEMBER_PASSWORD');
    expect(await stderrOf({ SEED_ADMIN_PASSWORD: 'corta' })).toContain('SEED_ADMIN_PASSWORD');
    expect(await counts()).toMatchObject({ users: 0, projects: 0, tasks: 0 });
  });

  it('crea usuarios, proyecto, tareas, dependencias y changeset; la segunda corrida no duplica nada', async () => {
    await runSeed();
    const first = await counts();
    expect(first).toEqual({ users: 3, projects: 1, tasks: 12, links: 10, changesets: 1 });

    const second = await runSeed();
    expect(second.stdout).toContain('ya existe');
    expect(await counts()).toEqual(first);
  });

  it('usuarios: 1 admin y 2 members con nombres y emails fijos, y pueden loguearse', async () => {
    const users = await su.collection('users').getFullList<UserRecord>({ sort: 'email' });
    expect(users.map((u) => u.email).sort()).toEqual([ADMIN_EMAIL, ...MEMBER_EMAILS].sort());
    expect(users.filter((u) => u.role === 'admin')).toHaveLength(1);
    expect(users.filter((u) => u.role === 'member')).toHaveLength(2);
    expect(users.every((u) => u.name.includes(' ') && !u.disabled)).toBe(true);

    await login(pb.url, ADMIN_EMAIL, ADMIN_PASSWORD);
    for (const email of MEMBER_EMAILS) await login(pb.url, email, MEMBER_PASSWORD);
  });

  it('proyecto: nombre, descripción y los tres usuarios como miembros', async () => {
    const [project] = await su.collection('projects').getFullList<ProjectRecord>();
    expect(project!.name).toBe('Lanzamiento sitio web');
    expect(project!.description.length).toBeGreaterThan(20);
    const users = await su.collection('users').getFullList<UserRecord>();
    expect([...project!.members].sort()).toEqual(users.map((u) => u.id).sort());
    expect(users.find((u) => u.email === ADMIN_EMAIL)!.id).toBe(project!.owner);
  });

  it('tareas: 2 fases, 1 milestone, fechas coherentes con end exclusivo y fechas relativas a hoy', async () => {
    const tasks = await su.collection('tasks').getFullList<TaskRecord>();
    const day = (v: string) => v.slice(0, 10);
    const ms = (v: string) => Date.parse(`${day(v)}T00:00:00Z`);
    const byId = new Map(tasks.map((t) => [t.id, t]));

    expect(tasks.filter((t) => t.type === 'summary')).toHaveLength(2);
    const milestones = tasks.filter((t) => t.type === 'milestone');
    expect(milestones).toHaveLength(1);
    expect(day(milestones[0]!.end)).toBe(day(milestones[0]!.start));

    for (const t of tasks) {
      expect(t.version).toBe(0);
      expect(t.deleted).toBe(false);
      expect(t.progress).toBeGreaterThanOrEqual(0);
      expect(t.progress).toBeLessThanOrEqual(100);
      if (t.type !== 'milestone') expect(ms(t.end)).toBeGreaterThan(ms(t.start));
    }

    // Cada fase cubre exactamente con min/max a sus hijas.
    for (const phase of tasks.filter((t) => t.type === 'summary')) {
      const children = tasks.filter((t) => t.parent === phase.id);
      expect(children.length).toBeGreaterThanOrEqual(3);
      expect(day(phase.start)).toBe(day(new Date(Math.min(...children.map((c) => ms(c.start)))).toISOString()));
      expect(day(phase.end)).toBe(day(new Date(Math.max(...children.map((c) => ms(c.end)))).toISOString()));
    }
    for (const t of tasks.filter((t) => t.parent !== '')) expect(byId.get(t.parent)!.type).toBe('summary');

    // Varios responsables y avances distintos, y el Gantt "vivo": hoy cae dentro del proyecto.
    expect(new Set(tasks.map((t) => t.assignee).filter((a) => a !== '')).size).toBe(3);
    expect(new Set(tasks.map((t) => t.progress)).size).toBeGreaterThanOrEqual(5);
    const today = Date.now();
    const starts = tasks.map((t) => ms(t.start));
    const ends = tasks.map((t) => ms(t.end));
    expect(Math.min(...starts)).toBeLessThan(today);
    expect(Math.max(...ends)).toBeGreaterThan(today);
    expect(tasks.some((t) => t.type === 'task' && ms(t.start) <= today && ms(t.end) > today && t.progress > 0)).toBe(true);
  });

  it('links: finish-to-start, la sucesora arranca en o después del fin de la predecesora, sin ciclos', async () => {
    const tasks = await su.collection('tasks').getFullList<TaskRecord>();
    const links = await su.collection('links').getFullList<LinkRecord>();
    const byId = new Map(tasks.map((t) => [t.id, t]));
    const ms = (v: string) => Date.parse(`${v.slice(0, 10)}T00:00:00Z`);

    expect(new Set(links.map((l) => `${l.source}>${l.target}`)).size).toBe(links.length);
    for (const l of links) {
      expect(l.type).toBe('e2s');
      expect(l.deleted).toBe(false);
      const source = byId.get(l.source)!;
      const target = byId.get(l.target)!;
      expect(source.type).not.toBe('summary');
      expect(target.type).not.toBe('summary');
      expect(ms(target.start)).toBeGreaterThanOrEqual(ms(source.end));
    }

    // Sin ciclos: se pueden eliminar todos los nodos quitando de a uno los que no tienen entrantes.
    const incoming = new Map<string, number>(tasks.map((t) => [t.id, 0]));
    for (const l of links) incoming.set(l.target, (incoming.get(l.target) ?? 0) + 1);
    const queue = [...incoming].filter(([, n]) => n === 0).map(([id]) => id);
    let visited = 0;
    while (queue.length > 0) {
      const id = queue.pop()!;
      visited += 1;
      for (const l of links.filter((x) => x.source === id)) {
        const left = (incoming.get(l.target) ?? 0) - 1;
        incoming.set(l.target, left);
        if (left === 0) queue.push(l.target);
      }
    }
    expect(visited).toBe(tasks.length);
  });

  it('changeset inicial: "Creó el proyecto de ejemplo" del admin, con una entrada por tarea y link', async () => {
    const [changeset] = await su.collection('changesets').getFullList<ChangesetRecord>();
    const admin = (await su.collection('users').getFullList<UserRecord>()).find((u) => u.email === ADMIN_EMAIL)!;
    expect(changeset!.summary).toBe('Creó el proyecto de ejemplo');
    expect(changeset!.user).toBe(admin.id);
    expect(changeset!.reverts).toBe('');
    expect(changeset!.changes).toHaveLength(22);
    expect(changeset!.changes.every((c) => c.op === 'create' && c.before === null && c.after !== null)).toBe(true);
    expect(changeset!.changes.filter((c) => c.entity === 'task')).toHaveLength(12);
    expect(changeset!.changes.filter((c) => c.entity === 'link')).toHaveLength(10);
  });

  it('changeset inicial con el contrato del dominio: revertirlo contra lo recién sembrado no da conflictos', async () => {
    const [stored] = await su.collection('changesets').getFullList<ChangesetRecord>();
    const raw = stored!.changes as unknown as Change[];

    // Lo guardado ya es TaskData / LinkData: sin `version`, relaciones vacías en null, fechas date-only.
    for (const change of raw) {
      expect(change.after).not.toHaveProperty('version');
      if (change.entity !== 'task') continue;
      expect(change.after!.parent === null || change.after!.parent.length === 15).toBe(true);
      expect(change.after!.assignee === null || change.after!.assignee.length === 15).toBe(true);
      expect(change.after!.start).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(change.after!.end).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(raw.some((c) => c.entity === 'task' && c.after!.parent === null)).toBe(true);
    expect(raw.some((c) => c.entity === 'task' && c.after!.assignee === null)).toBe(true);

    const admin = await login(pb.url, ADMIN_EMAIL, ADMIN_PASSWORD);
    const transport = new PbTransport(admin);
    const [project] = await su.collection('projects').getFullList<ProjectRecord>();
    const state = stateOf(await transport.loadProject(project!.id));

    // Tal cual está guardado (sin la normalización de src/pb) y como lo entrega el transport.
    expect(detectConflicts({ ...stored!, changes: raw }, state)).toEqual([]);
    const entry = await transport.getChangeset(stored!.id);
    expect(entry!.changes).toEqual(raw);
    expect(detectConflicts(entry!, state)).toEqual([]);

    // Revertirlo deshace la creación: borra lógicamente las 12 tareas y los 10 links.
    const reverted = revert(entry!, state, domainCtx(admin.authStore.record!.id));
    expect(reverted.ok).toBe(true);
    if (!reverted.ok) return;
    expect(reverted.updated.tasks).toHaveLength(12);
    expect(reverted.updated.links).toHaveLength(10);
    expect([...reverted.updated.tasks, ...reverted.updated.links].every((e) => e.deleted)).toBe(true);
  });

  it('un member del seed ve el proyecto y sus tareas con las API rules reales', async () => {
    const client = await login(pb.url, MEMBER_EMAILS[0]!, MEMBER_PASSWORD);
    expect(await client.collection('projects').getFullList()).toHaveLength(1);
    expect(await client.collection('tasks').getFullList()).toHaveLength(12);
  });
});
