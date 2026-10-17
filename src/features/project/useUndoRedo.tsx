// Deshacer / rehacer en el proyecto (docs/ui-ux.md §6.6). Revierte el último cambio propio de la sesión (la pila vive
// en el store, sobre /core/sync/undo). Es directo: solo pide confirmación si pisaría algo que otra persona cambió
// después, con el mismo criterio que Revertir en el Historial.
import type { DomainError } from '@core/domain';
import type { UndoDirection, UndoEntry } from '@core/sync';
import { useCallback, useRef, useState } from 'react';
import { selectMembersById, selectNextRedo, selectNextUndo, useProject } from '@/store/project';
import { todayIso, useConfirm, useNotify } from '@/ui';
import { cannotRevertMessage, describeConflicts, type NameResolver } from '../history/model';

const VERB: Record<UndoDirection, { action: string; done: string; force: string; title: string }> = {
  undo: { action: 'Deshacer', done: 'Se deshizo', force: 'Deshacer igual', title: '¿Deshacer este cambio?' },
  redo: { action: 'Rehacer', done: 'Se rehízo', force: 'Rehacer igual', title: '¿Rehacer este cambio?' },
};

export interface UndoRedo {
  canUndo: boolean;
  canRedo: boolean;
  /** "Deshacer: Movió «Diseño» +3 días" (tooltip y nombre accesible del botón). */
  undoLabel: string;
  redoLabel: string;
  /** Lo último que se deshizo o rehízo, para un `role=status` (lectores de pantalla). */
  announcement: string;
  undo: () => void;
  redo: () => void;
}

function labelFor(direction: UndoDirection, entry: UndoEntry | null): string {
  return entry ? `${VERB[direction].action}: ${entry.summary}` : VERB[direction].action;
}

function cannotStepMessage(direction: UndoDirection, error: DomainError): string {
  if (error.code === 'no-changes') {
    return direction === 'undo'
      ? 'Las tareas ya están como antes de ese cambio, así que no hay nada para deshacer.'
      : 'Las tareas ya tienen ese cambio, así que no hay nada para rehacer.';
  }
  return cannotRevertMessage(error);
}

/** Deshacer y rehacer del proyecto abierto. Con `enabled` en `false` (archivado, cargando) no hace nada. */
export function useUndoRedo(enabled: boolean): UndoRedo {
  const nextUndo = useProject(selectNextUndo);
  const nextRedo = useProject(selectNextRedo);
  const notify = useNotify();
  const confirm = useConfirm();
  const [announcement, setAnnouncement] = useState('');
  const running = useRef(false);

  const run = useCallback(
    async (direction: UndoDirection) => {
      if (!enabled || running.current) return;
      // Un ref y no estado: re-renderizar la pantalla (y el Gantt) por esto solo agrega latencia.
      running.current = true;
      try {
        const verb = VERB[direction];
        const store = useProject.getState();
        const step = await store.previewStep(direction);
        if (!step) return;
        const { entry, preview } = step;
        if (!preview.ok) {
          notify.error(preview.error.message);
          return;
        }
        if (!preview.result.ok) {
          notify.error(cannotStepMessage(direction, preview.result.error));
          return;
        }
        // Solo se pregunta si se pisaría un cambio posterior (de otra persona: los propios ya están en la pila).
        const { state, members } = useProject.getState();
        const membersById = selectMembersById({ state, members });
        const names: NameResolver = {
          task: (id) => state.tasks.get(id)?.text ?? null,
          user: (id) => membersById.get(id)?.name ?? null,
          today: todayIso(),
        };
        const { overwritten } = describeConflicts(preview.conflicts, preview.changeset, [], names, preview.result.updated);
        if (overwritten.length > 0) {
          const ok = await confirm({
            title: verb.title,
            message: (
              <div className="project-undo-conflicts">
                <p>
                  {verb.action}: {entry.summary}.
                </p>
                <p>Después, otra persona cambió estas tareas. Si seguís, vas a pisar sus cambios:</p>
                <ul>
                  {overwritten.map((row) => (
                    <li key={row.key}>
                      {row.title}: {row.what}
                    </li>
                  ))}
                </ul>
              </div>
            ),
            confirmLabel: verb.force,
            tone: 'danger',
          });
          if (!ok) return;
        }
        const result = await useProject.getState().step(direction, entry.id);
        if (!result.ok) {
          notify.error(cannotStepMessage(direction, result.error));
          return;
        }
        setAnnouncement(`${verb.done}: ${entry.summary}`);
      } catch {
        notify.error('No pudimos revisar ese cambio. Probá de nuevo.');
      } finally {
        running.current = false;
      }
    },
    [enabled, notify, confirm],
  );

  return {
    canUndo: enabled && nextUndo !== null,
    canRedo: enabled && nextRedo !== null,
    undoLabel: labelFor('undo', nextUndo),
    redoLabel: labelFor('redo', nextRedo),
    announcement,
    undo: () => void run('undo'),
    redo: () => void run('redo'),
  };
}
