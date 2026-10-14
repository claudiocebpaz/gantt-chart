/// links: dependencias finish-to-start entre dos tareas del mismo proyecto.
///
/// - `type` es un select aunque hoy tenga un solo valor (`e2s`): v2 suma tipos sin migrar datos.
/// - Índice único `source + target`: recrear un link borrado lógicamente restaura el existente
///   (update de `deleted`), no crea otro.
/// - Concurrencia optimista igual que tasks. Un link no cambia de proyecto ni de extremos.
/// - Sin delete físico (borrado lógico con `deleted`).
migrate(
  (app) => {
    const AUTHED = '@request.auth.id != "" && @request.auth.disabled = false';
    const MEMBER = AUTHED + ' && (@request.auth.role = "admin" || project.members.id ?= @request.auth.id)';

    const projects = app.findCollectionByNameOrId('projects');
    const tasks = app.findCollectionByNameOrId('tasks');

    const links = new Collection({
      type: 'base',
      name: 'links',
      listRule: MEMBER,
      viewRule: MEMBER,
      createRule: MEMBER + ' && version = 0 && source.project = project && target.project = project',
      updateRule:
        MEMBER +
        ' && @request.body.version > version' +
        ' && @request.body.project:changed = false' +
        ' && @request.body.source:changed = false' +
        ' && @request.body.target:changed = false',
      deleteRule: null,
      fields: [
        { type: 'relation', name: 'project', collectionId: projects.id, maxSelect: 1, required: true, cascadeDelete: false },
        { type: 'relation', name: 'source', collectionId: tasks.id, maxSelect: 1, required: true, cascadeDelete: false },
        { type: 'relation', name: 'target', collectionId: tasks.id, maxSelect: 1, required: true, cascadeDelete: false },
        { type: 'select', name: 'type', required: true, maxSelect: 1, values: ['e2s'] },
        { type: 'number', name: 'version', min: 0, onlyInt: true },
        { type: 'bool', name: 'deleted' },
        { type: 'autodate', name: 'created', onCreate: true, onUpdate: false },
        { type: 'autodate', name: 'updated', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX `idx_links_source_target` ON `links` (`source`, `target`)',
        'CREATE INDEX `idx_links_project` ON `links` (`project`)',
      ],
    });

    app.save(links);
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId('links'));
  },
);
