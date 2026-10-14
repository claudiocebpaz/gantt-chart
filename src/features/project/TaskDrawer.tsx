// Detalle de una tarea (docs/ui-ux.md §6.6.1). Los campos de la tarea se editan en un borrador y se guardan juntos con
// Guardar (un solo `update-task`, un solo changeset). Las predecesoras se agregan y se quitan al momento: cada una es
// su propia acción del dominio (`create-link` / `delete-link`) y /core la valida en el acto (ciclos, su fase).
import { buildGraph, type DomainErrorCode, type ProjectState, type Task, type TaskType } from '@core/domain';
import { useDeleteTask } from '@/gantt';
import { selectMembers, selectPredecessors, selectVisibleTasks, useProject } from '@/store/project';
import {
  Alert,
  Button,
  DateInput,
  Drawer,
  FormField,
  IconButton,
  NumberInput,
  ProgressBar,
  SegmentedControl,
  Select,
  type SelectOption,
  Tag,
  TextInput,
  type Tone,
  UserPicker,
  formatDateRange,
  todayIso,
  useConfirm,
  useNotify,
} from '@/ui';
import { useMemo, useState, type KeyboardEvent } from 'react';
import {
  buildPatch,
  changeType,
  conflictingFields,
  datesError,
  type Draft,
  type DraftField,
  type DraftValues,
  dropFields,
  durationDays,
  editDraft,
  EMPTY_DRAFT,
  isDirty,
  moveStart,
  shownValues,
  valuesOf,
} from './taskDraft';

const TYPE_LABEL: Record<TaskType, string> = { task: 'Tarea', summary: 'Fase', milestone: 'Hito' };
const TYPE_TONE: Record<TaskType, Tone> = { task: 'primary', summary: 'neutral', milestone: 'warning' };
const TITLE: Record<TaskType, string> = {
  task: 'Detalle de la tarea',
  summary: 'Detalle de la fase',
  milestone: 'Detalle del hito',
};
const FIELD_LABEL: Record<DraftField, string> = {
  text: 'Nombre',
  type: 'Tipo',
  start: 'Fechas',
  endIncl: 'Fechas',
  assignee: 'Responsable',
  progress: 'Avance',
  parent: 'Fase',
};

type FieldErrorKey = 'text' | 'type' | 'dates' | 'progress' | 'parent';

/** A qué campo va cada error de /core al guardar (el resto, como aviso arriba del formulario). */
const ERROR_FIELD: Partial<Record<DomainErrorCode, FieldErrorKey>> = {
  'invalid-text': 'text',
  'invalid-type': 'type',
  'invalid-dates': 'dates',
  'invalid-progress': 'progress',
  'invalid-parent': 'parent',
  'hierarchy-cycle': 'parent',
  cycle: 'parent',
};

export interface TaskDrawerProps {
  taskId: string;
  /** Recién creada: el nombre arranca seleccionado para reemplazarlo tipeando. */
  isNew?: boolean;
  readonly: boolean;
  /** Cerrar el drawer (ya resuelto el "¿Descartar los cambios?"). */
  onClose: () => void;
  /** La tarea se eliminó desde el drawer. */
  onDeleted: (id: string) => void;
}

function hasActiveChildren(state: ProjectState, id: string): boolean {
  for (const t of state.tasks.values()) if (!t.deleted && t.parent === id) return true;
  return false;
}

/** Nombre con sangría según la profundidad (para los `<select>` de fase y predecesoras). */
function indented(task: Task, depth: number): string {
  return `${'   '.repeat(depth)}${task.text}`;
}

export function TaskDrawer({ taskId, isNew = false, readonly, onClose, onDeleted }: TaskDrawerProps) {
  const state = useProject((s) => s.state);
  const members = useProject(selectMembers);
  const visible = useProject(selectVisibleTasks);
  const predecessors = useProject((s) => selectPredecessors(s, taskId));
  const dispatch = useProject((s) => s.dispatch);
  const calendar = useProject((s) => s.calendar);
  const deleteTask = useDeleteTask(useProject);
  const confirm = useConfirm();
  const notify = useNotify();

  const task = state.tasks.get(taskId);
  const gone = !task || task.deleted;

  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<Partial<Record<FieldErrorKey, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  // Mientras la tarea exista se usa la viva; si se borró (otra persona), se muestra la última conocida.
  const [lastKnown, setLastKnown] = useState<Task | undefined>(task);
  if (task && !task.deleted && task !== lastKnown) setLastKnown(task);
  const current = task && !task.deleted ? task : lastKnown;

  const graph = useMemo(() => buildGraph(state), [state]);
  const depthOf = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of visible) map.set(t.id, t.parent && map.has(t.parent) ? (map.get(t.parent) ?? 0) + 1 : 0);
    return map;
  }, [visible]);

  if (!current) return null;

  const live = valuesOf(current);
  const shown = shownValues(live, draft);
  const container = !gone && hasActiveChildren(state, taskId);
  const locked = readonly || gone;
  const dirty = isDirty(draft);
  const conflicts = gone ? [] : conflictingFields(draft, live);
  const conflictNames = [...new Set(conflicts.map((f) => FIELD_LABEL[f]))];

  const liveDateError = submitted ? datesError(shown) : null;
  const dateError = liveDateError ?? errors.dates ?? null;

  function edit(patch: Partial<DraftValues>) {
    setDraft((d) => editDraft(d, live, patch));
    setFormError(null);
    if (Object.keys(errors).length > 0) {
      const next = { ...errors };
      if ('text' in patch) delete next.text;
      if ('type' in patch) delete next.type;
      if ('start' in patch || 'endIncl' in patch || 'type' in patch) delete next.dates;
      if ('progress' in patch) delete next.progress;
      if ('parent' in patch) delete next.parent;
      setErrors(next);
    }
  }

  async function requestClose() {
    if (dirty && !gone && !readonly) {
      const discard = await confirm({
        title: '¿Descartar los cambios?',
        message: 'Los cambios que no guardaste en esta tarea se pierden.',
        confirmLabel: 'Descartar',
        tone: 'danger',
      });
      if (!discard) return;
    }
    onClose();
  }

  function save() {
    if (locked || !task) return;
    setSubmitted(true);
    const invalidDates = datesError(shown);
    if (invalidDates) return;
    const patch = buildPatch(draft, task, { datesLocked: container });
    if (!patch) {
      onClose();
      return;
    }
    const result = dispatch({ type: 'update-task', id: taskId, fields: patch });
    if (!result.ok) {
      if (result.error.code === 'no-changes') {
        onClose();
        return;
      }
      const field = ERROR_FIELD[result.error.code];
      if (field) setErrors({ [field]: result.error.message });
      else setFormError(result.error.message);
      return;
    }
    const moved = result.updated.tasks.filter((t) => t.id !== taskId && t.type !== 'summary').length;
    if (moved > 0 && (patch.start !== undefined || patch.end !== undefined || patch.type !== undefined)) {
      notify.info(
        moved === 1 ? 'Se movió 1 tarea que dependía de esta.' : `Se movieron ${moved} tareas que dependían de esta.`,
      );
    }
    onClose();
  }

  async function remove() {
    if (await deleteTask(taskId)) onDeleted(taskId);
  }

  function addPredecessor(source: string | null) {
    if (!source) return;
    const result = dispatch({ type: 'create-link', source, target: taskId });
    setLinkError(result.ok || result.error.code === 'no-changes' ? null : result.error.message);
  }

  function removePredecessor(linkId: string) {
    const result = dispatch({ type: 'delete-link', id: linkId });
    setLinkError(result.ok || result.error.code === 'no-changes' ? null : result.error.message);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      save();
    }
  }

  // --- Opciones ---------------------------------------------------------------------------------------------------
  const excluded = new Set([taskId, ...graph.descendants(taskId)]);
  const phaseOptions: SelectOption[] = visible
    .filter((t) => t.type === 'summary' && !excluded.has(t.id))
    .map((t) => ({ value: t.id, label: indented(t, depthOf.get(t.id) ?? 0) }));
  const linked = new Set(predecessors.map((p) => p.task.id));
  const predecessorOptions: SelectOption[] = visible
    .filter((t) => t.id !== taskId && !linked.has(t.id))
    .map((t) => ({ value: t.id, label: indented(t, depthOf.get(t.id) ?? 0) }));

  const typeOptions = (['task', 'summary', 'milestone'] as const).map((value) => ({
    value,
    label: TYPE_LABEL[value],
    disabled: locked || (container && value !== 'summary'),
  }));

  const days = durationDays(shown, calendar);
  const today = todayIso();

  const footer = locked ? (
    <Button onClick={onClose}>Cerrar</Button>
  ) : (
    <>
      <span className="task-drawer__footer-start">
        <Button variant="ghost-danger" icon="delete" onClick={() => void remove()}>
          Eliminar
        </Button>
      </span>
      <Button onClick={() => void requestClose()}>Cancelar</Button>
      <Button variant="primary" disabled={!dirty} onClick={save} title="Guardar (Ctrl + Enter)">
        Guardar
      </Button>
    </>
  );

  return (
    <Drawer
      open
      title={TITLE[shown.type]}
      headerExtra={<Tag tone={TYPE_TONE[shown.type]}>{TYPE_LABEL[shown.type]}</Tag>}
      onClose={() => void requestClose()}
      footer={footer}
    >
      <div className="task-drawer" onKeyDown={onKeyDown}>
        {gone ? (
          <Alert tone="warning" title="Esta tarea se eliminó">
            Otra persona la eliminó mientras la veías. Podés recuperarla desde el historial.
          </Alert>
        ) : readonly ? (
          <Alert tone="info">Este proyecto está archivado: podés ver la tarea, pero no editarla.</Alert>
        ) : null}
        {conflictNames.length > 0 ? (
          <Alert
            tone="warning"
            title="Otra persona cambió esta tarea"
            action={
              <Button size="md" variant="ghost" onClick={() => setDraft((d) => dropFields(d, conflicts))}>
                Usar sus valores
              </Button>
            }
          >
            Lo que no tocaste ya está actualizado. Si guardás, tus cambios en {conflictNames.join(', ').toLowerCase()}{' '}
            reemplazan los suyos.
          </Alert>
        ) : null}
        {formError ? <Alert tone="danger">{formError}</Alert> : null}

        <FormField label="Nombre" required error={errors.text}>
          <TextInput
            value={shown.text}
            onChange={(text) => edit({ text })}
            disabled={locked}
            autoFocus={isNew && !locked}
            selectOnFocus={isNew}
            maxLength={200}
          />
        </FormField>

        <FormField
          label="Tipo"
          error={errors.type}
          hint={container && !locked ? 'Primero sacá las tareas de esta fase.' : undefined}
        >
          <SegmentedControl<TaskType>
            value={shown.type}
            options={typeOptions}
            onChange={(type) => edit(changeType(shown, type))}
          />
        </FormField>

        {shown.type === 'milestone' ? (
          <FormField label="Fecha" error={dateError}>
            <DateInput value={shown.start} onChange={(v) => v && edit(moveStart(shown, v, calendar))} disabled={locked} />
          </FormField>
        ) : (
          <div className="task-drawer__dates">
            <div className="task-drawer__date-pair">
              <FormField label="Inicio">
                <DateInput
                  value={shown.start}
                  onChange={(v) => v && edit(moveStart(shown, v, calendar))}
                  disabled={locked || container}
                  invalid={Boolean(dateError)}
                />
              </FormField>
              <FormField label="Fin">
                <DateInput
                  value={shown.endIncl}
                  onChange={(v) => v && edit({ endIncl: v })}
                  disabled={locked || container}
                  invalid={Boolean(dateError)}
                />
              </FormField>
            </div>
            {dateError ? (
              <p className="task-drawer__error" role="alert">
                {dateError}
              </p>
            ) : (
              <p className="task-drawer__hint">
                {container ? 'Las fechas de una fase salen de sus tareas. ' : ''}
                {days !== null && days > 0 ? `Duración: ${days === 1 ? '1 día' : `${days} días`}` : ''}
                {days !== null && days > 0 ? ` (${formatDateRange(shown.start, shown.endIncl, today)})` : ''}
              </p>
            )}
          </div>
        )}

        <FormField label="Responsable">
          <UserPicker
            users={members.map((m) => ({ id: m.id, name: m.name, avatarUrl: m.avatarUrl }))}
            value={shown.assignee}
            onChange={(assignee) => edit({ assignee })}
            placeholder="Sin asignar"
            disabled={locked}
          />
        </FormField>

        {shown.type !== 'milestone' ? (
          <FormField
            label="Avance"
            error={errors.progress}
            hint={shown.type === 'summary' ? 'El avance de una fase no se edita desde el detalle.' : undefined}
          >
            <div className="task-drawer__progress">
              <NumberInput
                value={shown.progress}
                onChange={(v) => edit({ progress: v ?? 0 })}
                min={0}
                max={100}
                step={5}
                suffix="%"
                disabled={locked}
                readOnly={shown.type === 'summary'}
              />
              <ProgressBar value={shown.progress} label={`Avance de «${shown.text}»`} showValue={false} />
            </div>
          </FormField>
        ) : null}

        <FormField label="Fase" error={errors.parent}>
          <Select
            value={shown.parent}
            onChange={(parent) => edit({ parent })}
            options={phaseOptions}
            placeholder="Sin fase"
            disabled={locked}
          />
        </FormField>

        <section className="task-drawer__preds" aria-labelledby={`preds-${taskId}`}>
          <h3 className="task-drawer__section-title" id={`preds-${taskId}`}>
            Predecesoras
          </h3>
          {predecessors.length > 0 ? (
            <ul className="task-drawer__pred-list">
              {predecessors.map(({ link, task: pred }) => (
                <li key={link.id} className="task-drawer__pred">
                  <span className="task-drawer__pred-name">{pred.text}</span>
                  <span className="task-drawer__pred-dates">
                    {formatDateRange(pred.start, valuesOf(pred).endIncl, today)}
                  </span>
                  {!locked ? (
                    <IconButton
                      icon="close"
                      size="sm"
                      label={`Quitar «${pred.text}» de las predecesoras`}
                      onClick={() => removePredecessor(link.id)}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="task-drawer__hint">No depende de ninguna tarea.</p>
          )}
          {!locked ? (
            <FormField
              label="Agregar predecesora"
              labelHidden
              error={linkError}
              hint="Se agrega al momento. La tarea empieza después de que terminan todas sus predecesoras."
            >
              <Select
                value={null}
                onChange={addPredecessor}
                options={predecessorOptions}
                placeholder="Agregar predecesora…"
              />
            </FormField>
          ) : null}
        </section>
      </div>
    </Drawer>
  );
}
