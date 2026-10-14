import { type Task, toDisplayEnd } from '@core/domain';
import { Link } from '@tanstack/react-router';
import { useEffect, useMemo, useState } from 'react';
import { selectMyTasksByProject, useMyTasks, type MyTasksGroup } from '@/store/myTasks';
import { useProjects } from '@/store/projects';
import { useSession } from '@/store/session';
import {
  Button,
  Card,
  EmptyState,
  formatDateRange,
  Icon,
  Page,
  PageHeader,
  ProgressBar,
  SegmentedControl,
  Select,
  Spinner,
  Tag,
  todayIso,
  useDocumentTitle,
  type SelectOption,
} from '@/ui';
import type { ScreenProps } from '../screen';
import { countOverdue, dueState, emptyCopy, isDone, plural, sortTasks, TYPE_LABEL } from './model';
import type { MyTasksSearch, MyTasksStatus } from './search';
import './my-tasks.css';

export type MyTasksScreenProps = ScreenProps<MyTasksSearch>;

const STATUS_OPTIONS: { value: MyTasksStatus; label: string }[] = [
  { value: 'open', label: 'Abiertas' },
  { value: 'done', label: 'Completadas' },
  { value: 'all', label: 'Todas' },
];

/** El día de hoy (`"YYYY-MM-DD"`), revisado cada minuto: "Vencida" y "Vence hoy" cambian a medianoche. */
function useToday(): string {
  const [today, setToday] = useState(() => todayIso());
  useEffect(() => {
    const timer = window.setInterval(() => setToday(todayIso()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return today;
}

/**
 * Mis tareas (/my-tasks?status&project), docs/ui-ux.md §6.9: las tareas asignadas al usuario en todos sus proyectos,
 * agrupadas por proyecto. Los filtros viven en la URL; cada tarea lleva al proyecto con esa tarea seleccionada.
 */
export function MyTasksScreen({ search, onSearchChange }: MyTasksScreenProps) {
  useDocumentTitle('Mis tareas');
  const userId = useSession((s) => s.user?.id ?? null);
  const projectFilter = search.project ?? null;

  const storeUser = useMyTasks((s) => s.userId);
  const filter = useMyTasks((s) => s.filter);
  const items = useMyTasks((s) => s.items);
  const status = useMyTasks((s) => s.status);
  const error = useMyTasks((s) => s.error);
  const groups = useMyTasks(selectMyTasksByProject);
  const projects = useProjects((s) => s.items);
  const today = useToday();

  useEffect(() => {
    if (userId) void useMyTasks.getState().load(userId, { status: search.status, project: projectFilter });
  }, [userId, search.status, projectFilter]);

  // Para el filtro de proyecto (los proyectos donde soy miembro, aunque hoy no tenga tareas en todos).
  useEffect(() => {
    void useProjects.getState().load();
  }, []);

  const current = storeUser === userId && filter.status === search.status && filter.project === projectFilter;

  // Proyectos para el filtro: donde soy miembro (aunque hoy no tenga tareas en todos) y los de mis tareas.
  const knownProjects = useMemo(() => {
    const byId = new Map<string, string>();
    for (const p of projects) if (!p.archived && p.members.some((m) => m.id === userId)) byId.set(p.id, p.name);
    for (const { project } of items) byId.set(project.id, project.name);
    return byId;
  }, [projects, items, userId]);

  const projectName = projectFilter ? (knownProjects.get(projectFilter) ?? null) : null;

  const projectOptions = useMemo<SelectOption[]>(() => {
    const options = [...knownProjects]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es'));
    // Un link a un proyecto que no conocemos (archivado, o sin acceso): que el filtro igual se vea elegido.
    if (projectFilter && !knownProjects.has(projectFilter)) options.push({ value: projectFilter, label: 'Otro proyecto' });
    return options;
  }, [knownProjects, projectFilter]);

  const retry = () => {
    if (userId) void useMyTasks.getState().load(userId, { status: search.status, project: projectFilter });
  };

  let body;
  if (current && status === 'error') {
    body = (
      <EmptyState
        tone="danger"
        icon="alert"
        title="No pudimos cargar tus tareas"
        description={error}
        actions={
          <Button variant="primary" onClick={retry}>
            Reintentar
          </Button>
        }
      />
    );
  } else if (!current || status === 'loading' || status === 'idle') {
    // Mientras carga otro filtro, la lista anterior queda atenuada en lugar de parpadear.
    body =
      groups.length > 0 && storeUser === userId ? (
        <div className="my-tasks__stale" aria-busy="true">
          <GroupList groups={groups} today={today} />
        </div>
      ) : (
        <Spinner size="lg" centered showLabel delay={300} label="Cargando tus tareas…" />
      );
  } else if (groups.length === 0) {
    const copy = emptyCopy(search.status, projectFilter ? { name: projectName } : null);
    body = (
      <EmptyState
        icon="check"
        title={copy.title}
        description={copy.description}
        actions={
          projectFilter ? (
            <Button onClick={() => onSearchChange({ project: undefined })}>Ver todos los proyectos</Button>
          ) : undefined
        }
      />
    );
  } else {
    body = <GroupList groups={groups} today={today} />;
  }

  return (
    <Page>
      <PageHeader
        title="Mis tareas"
        description="Las tareas que tenés asignadas en todos tus proyectos."
        actions={
          <div className="my-tasks__filters">
            <SegmentedControl<MyTasksStatus>
              ariaLabel="Estado"
              value={search.status}
              options={STATUS_OPTIONS}
              onChange={(next) => onSearchChange({ status: next })}
            />
            <div className="my-tasks__project">
              <Select
                ariaLabel="Proyecto"
                value={projectFilter}
                onChange={(project) => onSearchChange({ project: project ?? undefined })}
                options={projectOptions}
                placeholder="Todos los proyectos"
              />
            </div>
          </div>
        }
      />
      {body}
    </Page>
  );
}

function GroupList({ groups, today }: { groups: MyTasksGroup[]; today: string }) {
  return (
    <div className="my-tasks__groups">
      {groups.map((group) => (
        <ProjectGroup key={group.project.id} group={group} today={today} />
      ))}
    </div>
  );
}

function ProjectGroup({ group, today }: { group: MyTasksGroup; today: string }) {
  const tasks = useMemo(() => sortTasks(group.tasks, today), [group.tasks, today]);
  const overdue = countOverdue(group.tasks, today);
  const headingId = `my-tasks-${group.project.id}`;
  return (
    <section className="my-tasks-group" aria-labelledby={headingId}>
      <Card padding="none" as="div">
        <header className="my-tasks-group__header">
          <div className="my-tasks-group__title">
            <h2 id={headingId} className="my-tasks-group__name">
              {group.project.name}
            </h2>
            <span className="my-tasks-group__count">{plural(tasks.length, 'tarea', 'tareas')}</span>
            {overdue > 0 ? <Tag tone="danger">{plural(overdue, 'vencida', 'vencidas')}</Tag> : null}
          </div>
          <Link
            to="/projects/$projectId"
            params={{ projectId: group.project.id }}
            search={{ view: 'gantt' }}
            className="my-tasks-group__open"
            aria-label={`Abrir proyecto «${group.project.name}»`}
          >
            Abrir proyecto
            <Icon name="angle-right" size={16} />
          </Link>
        </header>
        <ul className="my-tasks-list">
          {tasks.map((task) => (
            <li key={task.id}>
              <TaskRow task={task} phase={group.phases.get(task.id) ?? null} projectId={group.project.id} today={today} />
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}

function TaskRow({
  task,
  phase,
  projectId,
  today,
}: {
  task: Task;
  /** Nombre de la fase que la contiene, o `null` si está en la raíz. */
  phase: string | null;
  projectId: string;
  today: string;
}) {
  const done = isDone(task);
  const due = dueState(task, today);
  const dates = formatDateRange(task.start, toDisplayEnd(task), today);
  const showProgress = task.type !== 'milestone';
  const dueLabel = due === 'overdue' ? 'Vencida' : due === 'due-today' ? 'Vence hoy' : null;
  const label = [
    phase ? `${task.text}, en la fase ${phase}` : task.text,
    `${TYPE_LABEL[task.type].toLocaleLowerCase('es')}, ${dates}`,
    done ? 'completada' : dueLabel?.toLocaleLowerCase('es'),
    showProgress && !done ? `avance ${Math.round(task.progress)}%` : null,
  ]
    .filter(Boolean)
    .join('. ');

  return (
    <Link
      to="/projects/$projectId"
      params={{ projectId }}
      search={{ view: 'gantt', task: task.id }}
      className={`my-task${done ? ' my-task--done' : ''}`}
      aria-label={label}
    >
      <span className="my-task__glyph" aria-hidden="true">
        {done ? <Icon name="check" size={16} /> : <span className={`my-task__type my-task__type--${task.type}`} />}
      </span>
      <span className="my-task__main">
        <span className="my-task__name">{task.text}</span>
        {phase ? <span className="my-task__phase">Fase: {phase}</span> : null}
      </span>
      <span className="my-task__when">
        <span className="my-task__dates">{dates}</span>
        {dueLabel ? <Tag tone={due === 'overdue' ? 'danger' : 'warning'}>{dueLabel}</Tag> : null}
      </span>
      <span className="my-task__progress">
        {showProgress ? <ProgressBar value={task.progress} label={`Avance de «${task.text}»`} showValue width={64} /> : null}
      </span>
      <span className="my-task__chevron" aria-hidden="true">
        <Icon name="angle-right" size={16} />
      </span>
    </Link>
  );
}
