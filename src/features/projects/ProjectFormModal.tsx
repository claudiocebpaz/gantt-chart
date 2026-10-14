import { useId, useRef, useState, type FormEvent } from 'react';
import { useProjects, type ProjectPatch, type ProjectSummary } from '@/store/projects';
import { Alert, Button, FormField, Modal, TextArea, TextInput, UserPicker } from '@/ui';
import { splitMutationError } from './errors';
import { peopleOptions, usePeople } from './people';

export const PROJECT_NAME_MAX = 80;
export const PROJECT_DESCRIPTION_MAX = 500;

type Field = 'name' | 'description' | 'members';

export interface ProjectFormModalProps {
  /** `null`: alta. Con proyecto: editar nombre y descripción (los miembros tienen su propio modal). */
  project: ProjectSummary | null;
  /** Usuario logueado: dueño del proyecto nuevo y miembro sugerido. */
  viewerId: string;
  onClose: () => void;
  /** Alta correcta (la pantalla abre el proyecto). */
  onCreated: (project: ProjectSummary) => void;
}

/** Crear o editar un proyecto (admin, docs/ui-ux.md §6.5). */
export function ProjectFormModal({ project, viewerId, onClose, onCreated }: ProjectFormModalProps) {
  const isEdit = project !== null;
  const create = useProjects((s) => s.create);
  const update = useProjects((s) => s.update);
  const ids = useId();
  const nameId = `${ids}-name`;
  const descriptionId = `${ids}-description`;
  const membersId = `${ids}-members`;
  const formRef = useRef<HTMLFormElement>(null);

  const [name, setName] = useState(project?.name ?? '');
  const [description, setDescription] = useState(project?.description ?? '');
  // Quien crea el proyecto queda sugerido como miembro (así se le pueden asignar tareas); se puede quitar.
  const [members, setMembers] = useState<string[]>(() => (isEdit ? [] : [viewerId]));
  const [submitted, setSubmitted] = useState(false);
  const [pending, setPending] = useState(false);
  const [serverFields, setServerFields] = useState<Partial<Record<Field, string>>>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const trimmedName = name.trim();
  const trimmedDescription = description.trim();
  const nameRequired = trimmedName ? null : 'Ingresá el nombre del proyecto.';
  const patch: ProjectPatch = {};
  if (isEdit && trimmedName !== project.name) patch.name = trimmedName;
  if (isEdit && trimmedDescription !== project.description) patch.description = trimmedDescription;
  const dirty = !isEdit || Object.keys(patch).length > 0;

  const clearServerField = (field: Field) =>
    setServerFields((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setSubmitted(true);
    setServerError(null);
    setServerFields({});
    if (nameRequired) {
      document.getElementById(nameId)?.focus();
      return;
    }
    if (!dirty) return;
    setPending(true);
    const result = isEdit
      ? await update(project.id, patch)
      : await create({ name: trimmedName, description: trimmedDescription, owner: viewerId, members });
    setPending(false);
    if (result.ok) {
      if (isEdit) onClose();
      else onCreated(result.value);
      return;
    }
    const { fields, general } = splitMutationError<Field>(result, ['name', 'description', 'members']);
    setServerFields(fields);
    setServerError(general);
    const firstInvalid = fields.name ? nameId : fields.description ? descriptionId : fields.members ? membersId : null;
    if (firstInvalid) document.getElementById(firstInvalid)?.focus();
  }

  const close = () => {
    if (!pending) onClose();
  };

  return (
    <Modal
      open
      title={isEdit ? 'Editar proyecto' : 'Nuevo proyecto'}
      onClose={close}
      hideClose={pending}
      footer={
        <>
          <Button variant="secondary" disabled={pending} onClick={close}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            disabled={!dirty}
            loading={pending}
            loadingLabel={isEdit ? 'Guardando…' : 'Creando…'}
            onClick={() => formRef.current?.requestSubmit()}
          >
            {isEdit ? 'Guardar cambios' : 'Crear proyecto'}
          </Button>
        </>
      }
    >
      <form ref={formRef} className="projects-form" noValidate onSubmit={(event) => void submit(event)}>
        {serverError ? <Alert tone="danger">{serverError}</Alert> : null}
        <FormField
          label="Nombre"
          id={nameId}
          required
          error={(submitted ? nameRequired : null) ?? serverFields.name ?? null}
        >
          <TextInput
            value={name}
            onChange={(value) => {
              setName(value);
              clearServerField('name');
            }}
            name="name"
            autoComplete="off"
            maxLength={PROJECT_NAME_MAX}
            placeholder="Por ejemplo, Lanzamiento web"
          />
        </FormField>
        <FormField
          label="Descripción"
          id={descriptionId}
          hint="Opcional. Se ve en la tarjeta del proyecto."
          error={serverFields.description ?? null}
        >
          <TextArea
            value={description}
            onChange={(value) => {
              setDescription(value);
              clearServerField('description');
            }}
            name="description"
            rows={3}
            maxLength={PROJECT_DESCRIPTION_MAX}
          />
        </FormField>
        {isEdit ? null : (
          <MembersField
            id={membersId}
            value={members}
            onChange={(value) => {
              setMembers(value);
              clearServerField('members');
            }}
            error={serverFields.members ?? null}
          />
        )}
        {/* Enter en un campo envía el formulario (el botón visible está en el pie del modal, fuera del <form>). */}
        <button type="submit" className="app-visually-hidden" tabIndex={-1} aria-hidden="true" />
      </form>
    </Modal>
  );
}

/** Selector múltiple de miembros sobre las personas activas, con los estados de carga de la lista. */
export function MembersField({
  id,
  value,
  onChange,
  error,
  members = [],
  hint = 'Ven el proyecto completo y pueden editar cualquier tarea.',
  labelHidden = false,
}: {
  id: string;
  value: string[];
  onChange: (value: string[]) => void;
  error: string | null;
  /** Miembros actuales (para no perder los chips mientras carga la lista). */
  members?: ProjectSummary['members'];
  hint?: string;
  /** Cuando el título del modal ya dice "Miembros". */
  labelHidden?: boolean;
}) {
  const people = usePeople();
  const options = peopleOptions(people.users, value, members);
  const loading = people.status === 'loading' || people.status === 'idle';
  return (
    <>
      <FormField label="Miembros" id={id} hint={hint} error={error} labelHidden={labelHidden}>
        <UserPicker
          multiple
          users={options}
          value={value}
          onChange={onChange}
          disabled={loading && options.length === 0}
          placeholder={loading && options.length === 0 ? 'Cargando personas…' : 'Buscar personas…'}
        />
      </FormField>
      {people.status === 'error' ? (
        <Alert
          tone="warning"
          action={
            <Button variant="secondary" icon="refresh" onClick={people.reload}>
              Reintentar
            </Button>
          }
        >
          No pudimos cargar la lista de personas.
        </Alert>
      ) : null}
    </>
  );
}
