import { useId, useMemo, useState } from 'react';
import { useProjects, type ProjectSummary } from '@/store/projects';
import { Alert, Button, describeUsers, Modal } from '@/ui';
import { splitMutationError } from './errors';
import { MembersField } from './ProjectFormModal';

export interface MembersModalProps {
  project: ProjectSummary;
  onClose: () => void;
}

function sameMembers(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((id) => set.has(id));
}

/** Gestionar los miembros de un proyecto (admin, docs/ui-ux.md §6.5). Un solo guardado reemplaza la lista. */
export function MembersModal({ project, onClose }: MembersModalProps) {
  const setProjectMembers = useProjects((s) => s.setMembers);
  const fieldId = `${useId()}-members`;
  const initial = useMemo(() => project.members.map((m) => m.id), [project.members]);
  const [members, setMembers] = useState<string[]>(initial);
  const [pending, setPending] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const dirty = !sameMembers(members, initial);
  const removed = project.members.filter((m) => !members.includes(m.id));

  async function save() {
    if (pending || !dirty) return;
    setPending(true);
    setError(null);
    setFieldError(null);
    const result = await setProjectMembers(project.id, members);
    setPending(false);
    if (result.ok) {
      onClose();
      return;
    }
    const { fields, general } = splitMutationError(result, ['members']);
    setFieldError(fields.members ?? null);
    setError(general);
  }

  const close = () => {
    if (!pending) onClose();
  };

  return (
    <Modal
      open
      title={`Miembros de «${project.name}»`}
      description="Los miembros ven el proyecto completo y pueden editar cualquier tarea."
      onClose={close}
      hideClose={pending}
      footer={
        <>
          <Button variant="secondary" disabled={pending} onClick={close}>
            Cancelar
          </Button>
          <Button variant="primary" disabled={!dirty} loading={pending} loadingLabel="Guardando…" onClick={() => void save()}>
            Guardar cambios
          </Button>
        </>
      }
    >
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <MembersField
        id={fieldId}
        value={members}
        onChange={(value) => {
          setMembers(value);
          setFieldError(null);
        }}
        error={fieldError}
        members={project.members}
        labelHidden
        hint="Los administradores ven todos los proyectos, aunque no sean miembros."
      />
      {removed.length > 0 ? (
        <Alert tone="warning">
          {removed.length === 1
            ? `Al guardar, ${removed[0]!.name} deja de ser miembro. Las tareas que tenga asignadas se conservan.`
            : `Al guardar, ${describeUsers(removed.map((m) => m.name))} dejan de ser miembros. Las tareas que tengan asignadas se conservan.`}
        </Alert>
      ) : null}
    </Modal>
  );
}
