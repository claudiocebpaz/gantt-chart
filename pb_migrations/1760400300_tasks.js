/// tasks: todo miembro del proyecto (o el admin) ve y edita cualquier tarea del proyecto.
///
/// - Concurrencia optimista (AGENTS §6.2): cada update manda `version = versión_leída + 1` y la
///   regla exige `@request.body.version > version`. Sin `version` en el body, la regla falla.
///   Una tarea nace con `version = 0` (o sin mandarla: el default del número es 0).
/// - El proyecto de una tarea no cambia, y su `parent` (fase) es siempre del mismo proyecto,
///   al crear y al cambiarlo.
/// - Sin delete físico: el borrado es lógico (`deleted = true`), así que deleteRule es null.
/// - `parent` es una auto-relación: se agrega después de crear la colección, con su propio id,
///   y recién ahí se ponen las reglas que lo usan.
migrate(
  (app) => {
    const AUTHED = '@request.auth.id != "" && @request.auth.disabled = false';
    const MEMBER = AUTHED + ' && (@request.auth.role = "admin" || project.members.id ?= @request.auth.id)';

    const users = app.findCollectionByNameOrId('users');
    const projects = app.findCollectionByNameOrId('projects');

    const tasks = new Collection({
      type: 'base',
      name: 'tasks',
      listRule: MEMBER,
      viewRule: MEMBER,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { type: 'relation', name: 'project', collectionId: projects.id, maxSelect: 1, required: true, cascadeDelete: false },
        { type: 'text', name: 'text', required: true },
        { type: 'date', name: 'start', required: true },
        { type: 'date', name: 'end', required: true },
        { type: 'number', name: 'progress', min: 0, max: 100 },
        { type: 'select', name: 'type', required: true, maxSelect: 1, values: ['task', 'summary', 'milestone'] },
        { type: 'relation', name: 'assignee', collectionId: users.id, maxSelect: 1, cascadeDelete: false },
        { type: 'number', name: 'sort' },
        { type: 'number', name: 'version', min: 0, onlyInt: true },
        { type: 'bool', name: 'deleted' },
        { type: 'autodate', name: 'created', onCreate: true, onUpdate: false },
        { type: 'autodate', name: 'updated', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX `idx_tasks_project` ON `tasks` (`project`)',
        'CREATE INDEX `idx_tasks_assignee` ON `tasks` (`assignee`)',
      ],
    });
    app.save(tasks);

    // Auto-relación: necesita el id de la colección ya creada.
    tasks.fields.addAt(
      6,
      new RelationField({ name: 'parent', collectionId: tasks.id, maxSelect: 1, cascadeDelete: false }),
    );
    unmarshal(
      {
        createRule: MEMBER + ' && version = 0 && (parent = "" || parent.project = project)',
        updateRule:
          MEMBER +
          ' && @request.body.version > version' +
          ' && @request.body.project:changed = false' +
          ' && (@request.body.parent:changed = false || @request.body.parent = "" || @request.body.parent.project = project)',
      },
      tasks,
    );
    app.save(tasks);
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId('tasks'));
  },
);
