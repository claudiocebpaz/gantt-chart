// Seed de desarrollo: usuarios, un proyecto de ejemplo con tareas, dependencias y un changeset.
//
// Uso: `make seed` (corre dentro del contenedor `web` de compose.dev) o, a mano:
//   node scripts/seed.ts
// Node 22.18+ ejecuta TypeScript con type stripping: nada de enums ni sintaxis no borrable.
//
// Variables de entorno:
//   PB_URL                  URL de PocketBase (default http://127.0.0.1:8090)
//   PB_SUPERUSER_EMAIL      superuser con el que se autentica el seed
//   PB_SUPERUSER_PASSWORD
//   SEED_ADMIN_EMAIL        email del admin (obligatoria)
//   SEED_ADMIN_PASSWORD     contraseña del admin, mínimo 8 caracteres (obligatoria)
//   SEED_MEMBER_PASSWORD    contraseña de los dos members, mínimo 8 caracteres (obligatoria)
//
// Idempotente: los usuarios se buscan por email y el proyecto por nombre. Si el proyecto ya tiene
// tareas, no se vuelve a crear nada (no se pisan los cambios hechos a mano).

import { randomBytes } from 'node:crypto';
import PocketBase from 'pocketbase';
import type { RecordModel } from 'pocketbase';

const PROJECT_NAME = 'Lanzamiento sitio web';
const PROJECT_DESCRIPTION =
  'Proyecto de ejemplo: rediseño y lanzamiento del sitio institucional, desde el relevamiento hasta la puesta en producción.';

/** Members fijos del seed (documentados en el README). */
const MEMBERS = [
  { email: 'mateo.rojas@example.com', name: 'Mateo Rojas' },
  { email: 'valentina.diaz@example.com', name: 'Valentina Díaz' },
];
const ADMIN_NAME = 'Laura Gómez';

function requireEnv(name: string, minLength = 1): string {
  const value = process.env[name];
  if (value === undefined || value.length < minLength) {
    const detail = minLength > 1 ? ` (mínimo ${minLength} caracteres)` : '';
    throw new Error(`Falta la variable de entorno ${name}${detail}. Revisá .env.example.`);
  }
  return value;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Fecha date-only de hoy en UTC como milisegundos del día (sin hora). */
function todayUtc(): number {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

/** Lunes de la semana de `ms` (UTC). */
function mondayOf(ms: number): number {
  const weekday = new Date(ms).getUTCDay(); // 0 = domingo
  return ms - ((weekday + 6) % 7) * DAY_MS;
}

/** "YYYY-MM-DD": la fecha date-only del dominio. */
function dateOnly(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** "YYYY-MM-DD 00:00:00.000Z": el formato en que PocketBase guarda los campos date. */
function pbDate(ms: number): string {
  return `${dateOnly(ms)} 00:00:00.000Z`;
}

/** Id de 15 caracteres [a-z0-9], como los que genera PocketBase (el cliente puede mandar el suyo). */
function newId(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = randomBytes(15);
  let id = '';
  for (const byte of bytes) id += alphabet[byte % alphabet.length];
  return id;
}

type TaskType = 'task' | 'summary' | 'milestone';

interface TaskPlan {
  key: string;
  text: string;
  type: TaskType;
  /** Offsets en días desde el inicio del proyecto; `end` exclusivo (milestone: end = start). */
  start: number;
  end: number;
  progress: number;
  assignee: 'admin' | 0 | 1 | null;
  parent: string | null;
}

// Plan del proyecto. Las fases (summary) cubren con min/max a sus hijas, y cada sucesora
// arranca en o después del fin de su predecesora.
const PLAN: TaskPlan[] = [
  { key: 'diseno', text: 'Diseño', type: 'summary', start: 0, end: 15, progress: 90, assignee: null, parent: null },
  { key: 'relevamiento', text: 'Relevamiento de requisitos', type: 'task', start: 0, end: 5, progress: 100, assignee: 'admin', parent: 'diseno' },
  { key: 'wireframes', text: 'Wireframes', type: 'task', start: 5, end: 9, progress: 100, assignee: 0, parent: 'diseno' },
  { key: 'visual', text: 'Diseño visual', type: 'task', start: 9, end: 15, progress: 75, assignee: 'admin', parent: 'diseno' },
  { key: 'desarrollo', text: 'Desarrollo', type: 'summary', start: 15, end: 33, progress: 20, assignee: null, parent: null },
  { key: 'maqueta', text: 'Maqueta HTML y CSS', type: 'task', start: 15, end: 21, progress: 40, assignee: 0, parent: 'desarrollo' },
  { key: 'formulario', text: 'Formulario de contacto', type: 'task', start: 15, end: 19, progress: 60, assignee: 1, parent: 'desarrollo' },
  { key: 'contenidos', text: 'Carga de contenidos', type: 'task', start: 19, end: 26, progress: 20, assignee: 1, parent: 'desarrollo' },
  { key: 'cms', text: 'Integración del CMS', type: 'task', start: 21, end: 28, progress: 0, assignee: 0, parent: 'desarrollo' },
  { key: 'pruebas', text: 'Pruebas y correcciones', type: 'task', start: 28, end: 33, progress: 0, assignee: 1, parent: 'desarrollo' },
  { key: 'capacitacion', text: 'Capacitación al equipo', type: 'task', start: 33, end: 36, progress: 0, assignee: 'admin', parent: null },
  { key: 'lanzamiento', text: 'Lanzamiento', type: 'milestone', start: 36, end: 36, progress: 0, assignee: null, parent: null },
];

/** Dependencias finish-to-start [predecesora, sucesora]. Sin ciclos, sin tocar las fases. */
const LINKS: [string, string][] = [
  ['relevamiento', 'wireframes'],
  ['wireframes', 'visual'],
  ['visual', 'maqueta'],
  ['visual', 'formulario'],
  ['maqueta', 'cms'],
  ['formulario', 'contenidos'],
  ['cms', 'pruebas'],
  ['contenidos', 'pruebas'],
  ['pruebas', 'capacitacion'],
  ['capacitacion', 'lanzamiento'],
];

async function findUser(pb: PocketBase, email: string): Promise<RecordModel | null> {
  const found = await pb.collection('users').getList(1, 1, { filter: pb.filter('email = {:email}', { email }) });
  return found.items[0] ?? null;
}

async function ensureUser(
  pb: PocketBase,
  data: { email: string; name: string; password: string; role: 'admin' | 'member' },
): Promise<RecordModel> {
  const existing = await findUser(pb, data.email);
  if (existing) {
    console.log(`  usuario ya existe: ${data.email}`);
    return existing;
  }
  const created = await pb.collection('users').create({
    email: data.email,
    emailVisibility: true,
    password: data.password,
    passwordConfirm: data.password,
    name: data.name,
    role: data.role,
    disabled: false,
  });
  console.log(`  usuario creado: ${data.email} (${data.role})`);
  return created;
}

async function main(): Promise<void> {
  const pbUrl = process.env.PB_URL ?? 'http://127.0.0.1:8090';
  const superEmail = requireEnv('PB_SUPERUSER_EMAIL');
  const superPassword = requireEnv('PB_SUPERUSER_PASSWORD');
  const adminEmail = requireEnv('SEED_ADMIN_EMAIL');
  const adminPassword = requireEnv('SEED_ADMIN_PASSWORD', 8);
  const memberPassword = requireEnv('SEED_MEMBER_PASSWORD', 8);

  const pb = new PocketBase(pbUrl);
  pb.autoCancellation(false);
  await pb.collection('_superusers').authWithPassword(superEmail, superPassword);
  console.log(`Seed contra ${pbUrl}`);

  // Usuarios.
  const admin = await ensureUser(pb, { email: adminEmail, name: ADMIN_NAME, password: adminPassword, role: 'admin' });
  const members: RecordModel[] = [];
  for (const m of MEMBERS) {
    members.push(await ensureUser(pb, { ...m, password: memberPassword, role: 'member' }));
  }
  const memberIds = [admin.id, ...members.map((m) => m.id)];

  // Proyecto: se busca por nombre y se asegura que los tres usuarios sean miembros.
  const existingProject = (
    await pb.collection('projects').getList(1, 1, { filter: pb.filter('name = {:name}', { name: PROJECT_NAME }) })
  ).items[0];
  let project: RecordModel;
  if (existingProject) {
    const current = (existingProject.members as string[] | undefined) ?? [];
    const missing = memberIds.filter((id) => !current.includes(id));
    project = missing.length > 0 ? await pb.collection('projects').update(existingProject.id, { 'members+': missing }) : existingProject;
    console.log(`  proyecto ya existe: ${PROJECT_NAME}`);
  } else {
    project = await pb.collection('projects').create({
      name: PROJECT_NAME,
      description: PROJECT_DESCRIPTION,
      owner: admin.id,
      members: memberIds,
      archived: false,
    });
    console.log(`  proyecto creado: ${PROJECT_NAME}`);
  }

  // Contenido del proyecto: solo si todavía no tiene tareas.
  const existingTasks = await pb.collection('tasks').getList(1, 1, {
    filter: pb.filter('project = {:project}', { project: project.id }),
  });
  if (existingTasks.totalItems > 0) {
    console.log(`  el proyecto ya tiene ${existingTasks.totalItems} tareas: no se crea nada más.`);
    console.log('Listo.');
    return;
  }

  const base = mondayOf(todayUtc()) - 14 * DAY_MS; // arranca hace dos semanas: el Gantt se ve "vivo"
  const ids = new Map<string, string>(PLAN.map((t) => [t.key, newId()]));
  const assigneeId = (a: TaskPlan['assignee']): string | null => {
    if (a === null) return null;
    if (a === 'admin') return admin.id;
    return members[a]?.id ?? null;
  };

  // El changeset guarda los snapshots con el contrato del dominio (`TaskData` / `LinkData` de
  // core/domain/types.ts): fechas date-only, relaciones vacías como `null` y **sin** `version`.
  // Con el formato de PocketBase, `detectConflicts` marcaría conflictos falsos al revertirlo.
  const changes: unknown[] = [];
  const batch = pb.createBatch();

  PLAN.forEach((t, index) => {
    const start = base + t.start * DAY_MS;
    const end = base + t.end * DAY_MS;
    const after = {
      id: ids.get(t.key)!,
      project: project.id,
      text: t.text,
      start: dateOnly(start),
      end: dateOnly(end),
      progress: t.progress,
      type: t.type,
      parent: t.parent ? ids.get(t.parent)! : null,
      assignee: assigneeId(t.assignee),
      sort: index,
      deleted: false,
    };
    // En PocketBase: fecha completa, `''` para una relación vacía y la versión inicial.
    batch.collection('tasks').create({
      ...after,
      start: pbDate(start),
      end: pbDate(end),
      parent: after.parent ?? '',
      assignee: after.assignee ?? '',
      version: 0,
    });
    changes.push({ entity: 'task', id: after.id, op: 'create', before: null, after });
  });

  for (const [source, target] of LINKS) {
    const after = {
      id: newId(),
      project: project.id,
      source: ids.get(source)!,
      target: ids.get(target)!,
      type: 'e2s',
      deleted: false,
    };
    batch.collection('links').create({ ...after, version: 0 });
    changes.push({ entity: 'link', id: after.id, op: 'create', before: null, after });
  }

  batch.collection('changesets').create({
    project: project.id,
    user: admin.id,
    summary: 'Creó el proyecto de ejemplo',
    changes,
  });

  await batch.send();
  console.log(`  creadas ${PLAN.length} tareas, ${LINKS.length} dependencias y 1 changeset.`);
  console.log('Listo.');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  const response = (error as { response?: unknown } | null)?.response;
  if (response) console.error(JSON.stringify(response));
  process.exit(1);
});
