/// changesets: log de cambios por proyecto, append-only (AGENTS §6.1).
///
/// - Cada acción del usuario escribe exactamente un changeset, en el mismo batch que sus cambios.
/// - Solo se crea a nombre propio (`user` = el autenticado). Update y delete en null: nadie,
///   salvo un superuser, puede modificar ni borrar el historial. Revertir crea uno nuevo.
/// - `user` es requerido: un usuario con historial no se puede borrar (se desactiva).
/// - `reverts` es una auto-relación (se agrega después de crear la colección) y apunta siempre a
///   un changeset del mismo proyecto.
migrate(
  (app) => {
    const AUTHED = '@request.auth.id != "" && @request.auth.disabled = false';
    const MEMBER = AUTHED + ' && (@request.auth.role = "admin" || project.members.id ?= @request.auth.id)';

    const users = app.findCollectionByNameOrId('users');
    const projects = app.findCollectionByNameOrId('projects');

    const changesets = new Collection({
      type: 'base',
      name: 'changesets',
      listRule: MEMBER,
      viewRule: MEMBER,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { type: 'relation', name: 'project', collectionId: projects.id, maxSelect: 1, required: true, cascadeDelete: false },
        { type: 'relation', name: 'user', collectionId: users.id, maxSelect: 1, required: true, cascadeDelete: false },
        { type: 'text', name: 'summary', required: true },
        // [{entity, id, op, before, after}]. Holgado: una cascada grande cabe en un changeset.
        { type: 'json', name: 'changes', required: true, maxSize: 5 * 1024 * 1024 },
        { type: 'autodate', name: 'created', onCreate: true, onUpdate: false },
      ],
      indexes: ['CREATE INDEX `idx_changesets_project_created` ON `changesets` (`project`, `created`)'],
    });
    app.save(changesets);

    // Auto-relación: necesita el id de la colección ya creada.
    changesets.fields.addAt(
      4,
      new RelationField({ name: 'reverts', collectionId: changesets.id, maxSelect: 1, cascadeDelete: false }),
    );
    unmarshal(
      {
        createRule:
          MEMBER + ' && @request.body.user = @request.auth.id && (reverts = "" || reverts.project = project)',
      },
      changesets,
    );
    app.save(changesets);
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId('changesets'));
  },
);
