/// projects: los ve el admin o un miembro; solo el admin los crea, edita y borra.
///
/// Sin cascade hacia tasks: borrar un proyecto con tareas falla (la relación `tasks.project` es
/// requerida). Lo normal es archivarlo (`archived = true`).
migrate(
  (app) => {
    const AUTHED = '@request.auth.id != "" && @request.auth.disabled = false';
    const ADMIN = AUTHED + ' && @request.auth.role = "admin"';
    const VISIBLE = AUTHED + ' && (@request.auth.role = "admin" || members.id ?= @request.auth.id)';

    const users = app.findCollectionByNameOrId('users');

    const projects = new Collection({
      type: 'base',
      name: 'projects',
      listRule: VISIBLE,
      viewRule: VISIBLE,
      createRule: ADMIN,
      updateRule: ADMIN,
      deleteRule: ADMIN,
      fields: [
        { type: 'text', name: 'name', required: true },
        { type: 'text', name: 'description' },
        { type: 'relation', name: 'owner', collectionId: users.id, maxSelect: 1, cascadeDelete: false },
        { type: 'relation', name: 'members', collectionId: users.id, maxSelect: 999, cascadeDelete: false },
        { type: 'bool', name: 'archived' },
        { type: 'autodate', name: 'created', onCreate: true, onUpdate: false },
        { type: 'autodate', name: 'updated', onCreate: true, onUpdate: true },
      ],
    });

    app.save(projects);
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId('projects'));
  },
);
