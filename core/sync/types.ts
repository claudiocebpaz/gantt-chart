// Contrato del sync engine: el Transport (lo implementa src/pb con el SDK de PocketBase), el
// StoreAdapter (lo implementa src/store con Zustand) y los resultados que ven el adapter de SVAR
// y las pantallas. TypeScript puro: no importa PocketBase, React ni nada de src/.
import type {
  ActionResult,
  ChangesetDraft,
  Conflict,
  DomainError,
  Link,
  LinkData,
  ProjectState,
  Task,
  TaskData,
} from '../domain';

// ---------------------------------------------------------------------------
// Datos que entrega el transport
// ---------------------------------------------------------------------------

/** Un usuario tal como lo muestra la UI (miembro de un proyecto, autor de un changeset). */
export interface UserSummary {
  id: string;
  name: string;
  /** Thumb 40x40 del avatar, o `null` si no tiene. */
  avatarUrl: string | null;
  /** Thumb 100x100 del avatar, o `null` si no tiene. */
  avatarLargeUrl: string | null;
}

export interface ProjectInfo {
  id: string;
  name: string;
  description: string;
  /** Id del usuario dueño, o `null`. */
  owner: string | null;
  archived: boolean;
}

/** Un changeset guardado (o propio todavía en vuelo, con `created: ''`). */
export interface ChangesetEntry extends ChangesetDraft {
  /** Fecha y hora UTC como la devuelve PocketBase (`"YYYY-MM-DD HH:MM:SS.sssZ"`). `''` si está en vuelo. */
  created: string;
  /** Autor expandido, o `null` si el transport no lo pudo resolver. */
  author: UserSummary | null;
}

/** Lo que carga `Transport.loadProject`. */
export interface ProjectSnapshot {
  project: ProjectInfo;
  members: UserSummary[];
  /** Todas las tareas del proyecto, **incluidas las borradas** (el dominio las necesita para revertir). */
  tasks: Task[];
  /** Todos los links del proyecto, incluidos los borrados. */
  links: Link[];
  /** Los changesets más recientes, del más nuevo al más viejo. */
  history: ChangesetEntry[];
}

export interface Page<T> {
  items: T[];
  page: number;
  perPage: number;
  totalItems: number;
  hasMore: boolean;
}

export interface ChangesetQuery {
  /** Solo los changesets de este usuario. */
  user?: string | null;
  /** Página (desde 1). Por defecto 1. */
  page?: number;
  /** Por defecto 30. */
  perPage?: number;
}

// ---------------------------------------------------------------------------
// Escrituras
// ---------------------------------------------------------------------------

/**
 * Una escritura del batch. El borrado es lógico: viaja como `update` con `deleted: true`.
 * - `create`: el registro completo con `version: 0`.
 * - `update`: solo los campos que cambiaron, más `version = versión_leída + 1`.
 */
export type Write =
  | { entity: 'task'; op: 'create'; record: Task }
  | { entity: 'task'; op: 'update'; id: string; version: number; fields: Partial<TaskData> }
  | { entity: 'link'; op: 'create'; record: Link }
  | { entity: 'link'; op: 'update'; id: string; version: number; fields: Partial<LinkData> };

/** Una acción del usuario: sus escrituras (en el orden del changeset) y el changeset, en un batch atómico. */
export interface CommitBatch {
  writes: Write[];
  changeset: ChangesetDraft;
}

export type CommitErrorCode =
  /** Otro cliente escribió antes: la `version` enviada ya no es mayor que la guardada (404 en un update). */
  | 'version-conflict'
  /** Las API rules no lo permiten, o la sesión no es válida (403, 401). */
  | 'forbidden'
  /** Datos rechazados por el servidor (400): campo inválido, índice único, rule de create. */
  | 'validation'
  /** No hubo respuesta del servidor (sin conexión, abortado). */
  | 'network'
  /** Cualquier otra respuesta (5xx, 429…). */
  | 'unknown';

export interface CommitError {
  code: CommitErrorCode;
  /** Detalle técnico (del servidor o del transport). La UI muestra los textos de `messages.ts`. */
  message: string;
  /** Status HTTP de la sub-request que falló (o del batch), si lo hubo. */
  status?: number;
  /** Índice de la escritura que falló; `writes.length` si fue el changeset. */
  index?: number;
}

export type CommitResult = { ok: true; changeset: ChangesetEntry } | { ok: false; error: CommitError };

// ---------------------------------------------------------------------------
// Realtime
// ---------------------------------------------------------------------------

export type RealtimeAction = 'create' | 'update' | 'delete';

export interface RealtimeEvent<T> {
  action: RealtimeAction;
  record: T;
}

export interface RealtimeHandlers {
  task(event: RealtimeEvent<Task>): void;
  link(event: RealtimeEvent<Link>): void;
  changeset(event: RealtimeEvent<ChangesetEntry>): void;
  /** La conexión se restableció después de un corte: pudo haber eventos perdidos. */
  reconnect?(): void;
}

export type Unsubscribe = () => Promise<void>;

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------

export type EntityKind = 'task' | 'link';
export interface EntityOf {
  task: Task;
  link: Link;
}

/** Acceso a datos del sync engine. Lo implementa `src/pb/transport.ts` (`PbTransport`). */
export interface Transport {
  /** Proyecto, miembros, tareas y links (con los borrados) e historial reciente. */
  loadProject(projectId: string): Promise<ProjectSnapshot>;
  /** Manda las escrituras y el changeset en **un batch atómico**. No tira: los errores vuelven tipados. */
  commit(batch: CommitBatch): Promise<CommitResult>;
  /** Recarga entidades por id (las que no existan o no se puedan ver no vuelven). */
  fetch<E extends EntityKind>(entity: E, ids: readonly string[]): Promise<EntityOf[E][]>;
  /** Un changeset por id, o `null` si no existe o no se puede ver. */
  getChangeset(id: string): Promise<ChangesetEntry | null>;
  /** Historial del proyecto, del más nuevo al más viejo, con filtro por usuario y paginado. */
  loadChangesets(projectId: string, query?: ChangesetQuery): Promise<Page<ChangesetEntry>>;
  /** Eventos realtime de tasks, links y changesets del proyecto. Devuelve cómo desuscribirse. */
  subscribe(projectId: string, handlers: RealtimeHandlers): Promise<Unsubscribe>;
}

// ---------------------------------------------------------------------------
// Store y notificaciones
// ---------------------------------------------------------------------------

/**
 * Por qué cambió el estado:
 * - `load`: carga inicial o resincronización;
 * - `local`: acción del usuario aplicada en forma optimista (el adapter de SVAR ya la mostró);
 * - `remote`: evento realtime de otro usuario;
 * - `rollback`: se deshizo lo optimista porque el commit falló;
 * - `reload`: datos recargados del servidor después de un conflicto.
 */
export type StateChangeOrigin = 'load' | 'local' | 'remote' | 'rollback' | 'reload';

export interface StateChange {
  origin: StateChangeOrigin;
  /** Ids de las tareas que cambiaron (nuevas, modificadas o quitadas). */
  tasks: string[];
  /** Ids de los links que cambiaron. */
  links: string[];
}

export interface SyncStatus {
  /** Commits en vuelo o en cola. */
  pending: number;
}

/** Lo que el engine necesita del store. Así `/core` no depende de Zustand. */
export interface StoreAdapter {
  getState(): ProjectState;
  setState(state: ProjectState, change: StateChange): void;
  /** Changesets nuevos para el historial: los propios al confirmarse y los ajenos por realtime. */
  addChangesets(entries: ChangesetEntry[]): void;
  setSyncStatus?(status: SyncStatus): void;
}

export type NotificationKind = 'success' | 'error' | 'info' | 'warning';

export interface Notification {
  kind: NotificationKind;
  /** Texto en español, listo para mostrar. */
  text: string;
}

export type Notifier = (notification: Notification) => void;

// ---------------------------------------------------------------------------
// Resultados del engine
// ---------------------------------------------------------------------------

/** Cómo terminó el commit de una acción. */
export type CommitOutcome =
  /** Guardado. `changeset` es el registro creado. */
  | { status: 'committed'; changeset: ChangesetEntry }
  /** El servidor lo rechazó: se deshizo lo optimista (y, si fue un conflicto, se recargó). */
  | { status: 'rejected'; error: CommitError }
  /** No se mandó: un commit anterior de la cola falló y esta acción se calculó sobre él. */
  | { status: 'discarded' }
  /** No había nada que mandar: el dominio devolvió un error. */
  | { status: 'skipped' };

/**
 * Resultado de `dispatch`/`revert`: el `ActionResult` del dominio, **sincrónico**, más el commit en
 * segundo plano. En `updated` van las entidades tal como quedaron en el store (con la `version` ya
 * incrementada en las que se actualizan).
 */
export type DispatchResult = ActionResult & { committed: Promise<CommitOutcome> };

/**
 * Vista previa de revertir: el changeset, sus conflictos (`detectConflicts`) y `result`, el dry-run de `revert` sobre
 * el estado actual con el calendario del contexto (lo que haría revertir ahora; no se aplicó nada). Con
 * `result.ok === false`, revertir no es posible (o no cambiaría nada: `no-changes`).
 */
export type RevertPreview =
  | { ok: true; changeset: ChangesetEntry; conflicts: Conflict[]; result: ActionResult }
  | { ok: false; error: DomainError };
