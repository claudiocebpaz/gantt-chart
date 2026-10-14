import { calendarDays, revert as revertChangeset } from '@core/domain';
import type { ChangesetEntry } from '@core/sync';
import { Link } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useHistory } from '@/store/history';
import { type ProjectErrorCode, selectMembersById, useProject } from '@/store/project';
import { useSession } from '@/store/session';
import {
  Alert,
  Button,
  EmptyState,
  HistoryTimeline,
  Icon,
  Page,
  PageHeader,
  Select,
  Spinner,
  todayIso,
  useDocumentTitle,
  useNotify,
  type HistoryEntry,
  type SelectOption,
} from '@/ui';
import type { ScreenProps } from '../screen';
import { ChangeList } from './ChangeList';
import {
  authorName,
  cannotRevertMessage,
  type ConflictSummary,
  describeConflicts,
  lowerFirst,
  type NameResolver,
  revertedBy,
  revertedSummary,
  toIsoTimestamp,
} from './model';
import { RevertBlocked, RevertConfirm } from './RevertDialogs';
import type { HistorySearch } from './search';
import './history.css';

export interface HistoryScreenProps extends ScreenProps<HistorySearch> {
  projectId: string;
}

type Dialog =
  | { kind: 'confirm'; entry: ChangesetEntry; conflicts: ConflictSummary }
  | { kind: 'blocked'; entry: ChangesetEntry; message: string };

/** Cuánto dura el resaltado de una entrada a la que se llegó desde un enlace. */
const HIGHLIGHT_MS = 2000;

const anchorOf = (id: string) => `cambio-${id}`;

/** "Ahora", refrescado cada minuto: agrupa en Hoy/Ayer y decide cuándo mostrar el año. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/**
 * Historial del proyecto (/projects/$projectId/history?user), docs/ui-ux.md §6.8.
 *
 * Abre el proyecto (idempotente: si se viene del Gantt ya está abierto) porque revertir es una acción del proyecto, y
 * carga el historial con el filtro de la URL. Los cambios nuevos, propios y de otros, llegan solos por el sync engine.
 * Qué se revierte y qué entra en conflicto lo decide /core: la pantalla lo muestra y pide confirmación.
 */
export function HistoryScreen({ projectId, search, onSearchChange }: HistoryScreenProps) {
  const userId = useSession((s) => s.user?.id ?? null);
  const filterUser = search.user ?? null;

  const openedId = useProject((s) => s.projectId);
  const projectStatus = useProject((s) => s.status);
  const projectError = useProject((s) => s.error);
  const projectErrorCode = useProject((s) => s.errorCode);
  const project = useProject((s) => s.project);
  const members = useProject((s) => s.members);
  const membersById = useProject(selectMembersById);
  const domainState = useProject((s) => s.state);

  const historyProject = useHistory((s) => s.projectId);
  const historyUser = useHistory((s) => s.user);
  const items = useHistory((s) => s.items);
  const historyStatus = useHistory((s) => s.status);
  const historyError = useHistory((s) => s.error);
  const hasMore = useHistory((s) => s.hasMore);
  const loadingMore = useHistory((s) => s.loadingMore);

  const notify = useNotify();
  const now = useNow();
  const today = todayIso(now);

  const isThisProject = openedId === projectId;
  const projectReady = isThisProject && projectStatus === 'ready';
  const projectFailed = isThisProject && projectStatus === 'error';
  const historyCurrent = historyProject === projectId && historyUser === filterUser;
  const projectName = projectReady ? (project?.name ?? null) : null;
  const archived = projectReady && project?.archived === true;

  useDocumentTitle(projectName ? `Historial · ${projectName}` : 'Historial');

  useEffect(() => {
    if (userId) void useProject.getState().open(projectId, userId);
  }, [projectId, userId]);

  useEffect(() => {
    void useHistory.getState().load(projectId, { user: filterUser });
  }, [projectId, filterUser]);

  // --- Enlace de una reversión a su cambio original -----------------------------------------------------------
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const highlightTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(highlightTimer.current), []);

  const jumpTo = useCallback((id: string) => {
    setHighlightId(id);
    window.clearTimeout(highlightTimer.current);
    highlightTimer.current = window.setTimeout(() => setHighlightId(null), HIGHLIGHT_MS);
    requestAnimationFrame(() => {
      const target = document.getElementById(anchorOf(id));
      if (!target) return;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
      target.focus({ preventScroll: true });
    });
  }, []);

  // --- Nombres para el detalle y los conflictos ----------------------------------------------------------------
  const authorsById = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of items) if (item.author) map.set(item.author.id, item.author.name);
    return map;
  }, [items]);

  const names = useMemo<NameResolver>(
    () => ({
      task: (id) => domainState.tasks.get(id)?.text ?? null,
      user: (id) => membersById.get(id)?.name ?? authorsById.get(id) ?? null,
      today,
    }),
    [domainState, membersById, authorsById, today],
  );

  // --- Revertir -----------------------------------------------------------------------------------------------
  const [dialog, setDialog] = useState<Dialog | null>(null);
  /** Revisando si se puede revertir (preview). */
  const [checkingId, setCheckingId] = useState<string | null>(null);
  /** Reversión confirmada, guardándose. */
  const [savingId, setSavingId] = useState<string | null>(null);

  const startRevert = useCallback(
    async (id: string) => {
      if (!userId) return;
      setCheckingId(id);
      try {
        const preview = await useProject.getState().previewRevert(id);
        if (!preview.ok) {
          notify.error(preview.error.message);
          return;
        }
        // Lo que haría /core ahora: si no se puede (o no cambiaría nada), se explica antes de preguntar.
        const dryRun = revertChangeset(preview.changeset, useProject.getState().getSnapshot(), {
          calendar: calendarDays,
          newId: () => 'vistaprevia',
          userId,
        });
        if (!dryRun.ok) {
          setDialog({ kind: 'blocked', entry: preview.changeset, message: cannotRevertMessage(dryRun.error) });
          return;
        }
        const conflicts = describeConflicts(
          preview.conflicts,
          preview.changeset,
          useHistory.getState().items,
          names,
          dryRun.updated,
        );
        setDialog({ kind: 'confirm', entry: preview.changeset, conflicts });
      } catch {
        notify.error('No pudimos revisar este cambio. Probá de nuevo.');
      } finally {
        setCheckingId(null);
      }
    },
    [userId, notify, names],
  );

  const confirmRevert = useCallback(
    async (entry: ChangesetEntry) => {
      const result = await useProject.getState().revert(entry.id);
      // El error queda dentro del modal (ConfirmAction lo muestra).
      if (!result.ok) throw new Error(cannotRevertMessage(result.error));
      setDialog(null);
      setSavingId(entry.id);
      // Si el guardado falla, el sync engine deshace lo optimista y avisa solo.
      void result.committed.then((outcome) => {
        setSavingId((current) => (current === entry.id ? null : current));
        if (outcome.status === 'committed') notify.success('Cambio revertido.');
      });
    },
    [notify],
  );

  // --- Entradas del timeline ----------------------------------------------------------------------------------
  const canEdit = projectReady && !archived;
  const reverted = useMemo(() => revertedBy(items), [items]);
  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);

  const entries = useMemo<HistoryEntry[]>(
    () =>
      items.map((item) => {
        const original = item.reverts ? byId.get(item.reverts) : undefined;
        const revertedByEntry = reverted.get(item.id);
        const tags: NonNullable<HistoryEntry['tags']> = [];
        if (item.reverts) tags.push({ label: 'Reversión', tone: 'primary' });
        if (revertedByEntry) tags.push({ label: 'Revertido' });
        return {
          id: item.id,
          user: item.author ?? { id: item.user, name: authorName(item) },
          summary: <EntrySummary item={item} original={original} onJump={jumpTo} />,
          at: toIsoTimestamp(item.created),
          details: <ChangeList changes={item.changes} names={names} />,
          tags,
          canRevert: canEdit && !revertedByEntry,
          anchorId: anchorOf(item.id),
          highlighted: highlightId === item.id,
        };
      }),
    [items, byId, reverted, jumpTo, names, canEdit, highlightId],
  );

  // --- Filtro por persona -------------------------------------------------------------------------------------
  const personOptions = useMemo<SelectOption[]>(() => {
    const options = [...members]
      .sort((a, b) => a.name.localeCompare(b.name, 'es'))
      .map((m) => ({ value: m.id, label: m.name }));
    if (filterUser && !options.some((o) => o.value === filterUser)) {
      options.push({ value: filterUser, label: authorsById.get(filterUser) ?? 'Otra persona' });
    }
    return options;
  }, [members, filterUser, authorsById]);

  const filteredName = filterUser ? (names.user(filterUser) ?? 'Esta persona') : null;

  // --- Render ----------------------------------------------------------------------------------------------------
  if (projectFailed) {
    return (
      <Page>
        <ProjectUnavailable
          code={projectErrorCode}
          message={projectError}
          onRetry={() => userId && void useProject.getState().open(projectId, userId)}
        />
      </Page>
    );
  }

  let body: ReactNode;
  if (!projectReady || !historyCurrent || historyStatus === 'loading' || historyStatus === 'idle') {
    body = <Spinner size="lg" centered showLabel delay={300} label="Cargando historial…" />;
  } else if (historyStatus === 'error') {
    body = (
      <EmptyState
        tone="danger"
        icon="alert"
        title="No pudimos cargar el historial"
        description={historyError}
        actions={
          <Button variant="primary" onClick={() => void useHistory.getState().load(projectId, { user: filterUser })}>
            Reintentar
          </Button>
        }
      />
    );
  } else if (entries.length === 0) {
    body = filteredName ? (
      <EmptyState
        icon="clock"
        title={`${filteredName} no hizo cambios en este proyecto`}
        description="Probá con otra persona o mirá los cambios de todo el equipo."
        actions={<Button onClick={() => onSearchChange({ user: undefined })}>Ver todos</Button>}
      />
    ) : (
      <EmptyState icon="clock" title="Todavía no hay cambios" description="Cada cambio en las tareas queda registrado acá." />
    );
  } else {
    body = (
      <>
        <HistoryTimeline
          entries={entries}
          now={now}
          onRevert={(id) => void startRevert(id)}
          revertingId={checkingId ?? savingId}
          hasMore={hasMore}
          loadingMore={loadingMore}
          onLoadMore={() => void useHistory.getState().loadMore()}
        />
        {historyError ? (
          <div className="history-more-error">
            <Alert
              tone="danger"
              title="No pudimos cargar más cambios"
              action={<Button onClick={() => void useHistory.getState().loadMore()}>Reintentar</Button>}
            >
              {historyError}
            </Alert>
          </div>
        ) : null}
      </>
    );
  }

  return (
    <Page>
      <PageHeader
        eyebrow={
          <Link to="/projects/$projectId" params={{ projectId }} search={{ view: 'gantt' }} className="history-back">
            <Icon name="angle-left" size={16} />
            <span>{projectName ?? 'Volver al proyecto'}</span>
          </Link>
        }
        title="Historial"
        description="Cada cambio en las tareas queda registrado acá y se puede revertir."
        actions={
          <div className="history-filter">
            <span className="history-filter__label" aria-hidden="true">
              Persona
            </span>
            <Select
              ariaLabel="Persona"
              value={filterUser}
              onChange={(user) => onSearchChange({ user: user ?? undefined })}
              options={personOptions}
              placeholder="Todas"
              disabled={!projectReady}
            />
          </div>
        }
      />
      {archived ? (
        <div className="history-archived">
          <Alert tone="info">Este proyecto está archivado. Podés ver el historial, pero no revertir cambios.</Alert>
        </div>
      ) : null}
      {body}
      {dialog?.kind === 'confirm' ? (
        <RevertConfirm
          entry={dialog.entry}
          conflicts={dialog.conflicts}
          onConfirm={() => confirmRevert(dialog.entry)}
          onCancel={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === 'blocked' ? (
        <RevertBlocked entry={dialog.entry} message={dialog.message} onClose={() => setDialog(null)} />
      ) : null}
    </Page>
  );
}

/**
 * El proyecto no se pudo abrir (docs/ui-ux.md §6.8), según la causa: no existe o no sos miembro (PocketBase no
 * distingue los dos casos), sin conexión, o cualquier otro error.
 */
function ProjectUnavailable({
  code,
  message,
  onRetry,
}: {
  code: ProjectErrorCode | null;
  message: string | null;
  onRetry: () => void;
}) {
  const toProjects = (primary: boolean) => (
    <Link to="/projects" className={primary ? 'app-link-button app-link-button--primary' : 'app-link-button'}>
      Ir a proyectos
    </Link>
  );
  const retry = (primary: boolean) => (
    <Button variant={primary ? 'primary' : 'secondary'} icon="refresh" onClick={onRetry}>
      Reintentar
    </Button>
  );

  if (code === 'not-found' || code === 'forbidden') {
    return (
      <EmptyState
        headingLevel={1}
        icon="alert"
        title="Este proyecto no existe o no tenés acceso"
        description="Si creés que deberías verlo, hablá con un administrador."
        actions={toProjects(true)}
      />
    );
  }
  if (code === 'network') {
    return (
      <EmptyState
        headingLevel={1}
        tone="danger"
        icon="alert"
        title="Sin conexión"
        description="No pudimos conectarnos con el servidor. Revisá tu conexión."
        actions={retry(true)}
      />
    );
  }
  return (
    <EmptyState
      headingLevel={1}
      tone="danger"
      icon="alert"
      title="No pudimos abrir este proyecto"
      description={message ?? 'Algo salió mal. Probá de nuevo en un rato.'}
      actions={
        <>
          {toProjects(true)}
          {retry(false)}
        </>
      }
    />
  );
}

/** Resumen de una entrada. Una reversión nombra y enlaza el cambio que revirtió. */
function EntrySummary({
  item,
  original,
  onJump,
}: {
  item: ChangesetEntry;
  original: ChangesetEntry | undefined;
  onJump: (id: string) => void;
}) {
  if (!item.reverts) return <>{lowerFirst(item.summary)}</>;
  if (original) {
    // Link a la entrada en la misma página: se resalta y recibe el foco (sin tocar la URL).
    const jump = (label: string) => (
      <a
        href={`#${anchorOf(original.id)}`}
        className="history-link"
        onClick={(event) => {
          event.preventDefault();
          onJump(original.id);
        }}
      >
        {label}
      </a>
    );
    // Revertir una reversión vuelve a aplicar el cambio original.
    if (original.reverts) return <>deshizo {jump(`una reversión de ${authorName(original)}`)}</>;
    return (
      <>
        revirtió {jump(`un cambio de ${authorName(original)}`)}: {lowerFirst(original.summary)}
      </>
    );
  }
  const rest = revertedSummary(item.summary);
  return <>{rest ? `revirtió un cambio: ${rest}` : lowerFirst(item.summary)}</>;
}
