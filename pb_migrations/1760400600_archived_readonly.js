/// Proyecto archivado de solo lectura en el servidor, e integridad mínima en las rules.
///
/// - Archivado: las rules de create y update de `tasks` y `links`, y la de create de `changesets`,
///   exigen `project.archived = false`. Vale también para el admin: para editar un proyecto
///   archivado, primero se desarchiva (projects update, que sigue siendo solo del admin y no mira
///   `archived`). list y view no cambian: un archivado se sigue viendo y su historial también.
/// - Integridad barata (el resto del negocio vive en /core, en el cliente):
///   - links: `source != target` al crear (source y target no cambian en un update);
///   - tasks: una tarea no es su propio `parent`, ni al crear (ids del cliente) ni al cambiarlo.
///
/// Las rules se escriben completas (no se concatena sobre lo guardado) para que `up` y `down`
/// sean deterministas. `down` deja exactamente las rules de las migraciones 1760400300..500.
migrate(
  (app) => {
    const AUTHED = '@request.auth.id != "" && @request.auth.disabled = false';
    const MEMBER = AUTHED + ' && (@request.auth.role = "admin" || project.members.id ?= @request.auth.id)';
    const WRITABLE = MEMBER + ' && project.archived = false';

    const tasks = app.findCollectionByNameOrId('tasks');
    tasks.createRule = WRITABLE + ' && version = 0 && (parent = "" || (parent != id && parent.project = project))';
    tasks.updateRule =
      WRITABLE +
      ' && @request.body.version > version' +
      ' && @request.body.project:changed = false' +
      ' && (@request.body.parent:changed = false || @request.body.parent = ""' +
      ' || (@request.body.parent != id && @request.body.parent.project = project))';
    app.save(tasks);

    const links = app.findCollectionByNameOrId('links');
    links.createRule = WRITABLE + ' && version = 0 && source != target && source.project = project && target.project = project';
    links.updateRule =
      WRITABLE +
      ' && @request.body.version > version' +
      ' && @request.body.project:changed = false' +
      ' && @request.body.source:changed = false' +
      ' && @request.body.target:changed = false';
    app.save(links);

    const changesets = app.findCollectionByNameOrId('changesets');
    changesets.createRule =
      WRITABLE + ' && @request.body.user = @request.auth.id && (reverts = "" || reverts.project = project)';
    app.save(changesets);
  },
  (app) => {
    const AUTHED = '@request.auth.id != "" && @request.auth.disabled = false';
    const MEMBER = AUTHED + ' && (@request.auth.role = "admin" || project.members.id ?= @request.auth.id)';

    const tasks = app.findCollectionByNameOrId('tasks');
    tasks.createRule = MEMBER + ' && version = 0 && (parent = "" || parent.project = project)';
    tasks.updateRule =
      MEMBER +
      ' && @request.body.version > version' +
      ' && @request.body.project:changed = false' +
      ' && (@request.body.parent:changed = false || @request.body.parent = "" || @request.body.parent.project = project)';
    app.save(tasks);

    const links = app.findCollectionByNameOrId('links');
    links.createRule = MEMBER + ' && version = 0 && source.project = project && target.project = project';
    links.updateRule =
      MEMBER +
      ' && @request.body.version > version' +
      ' && @request.body.project:changed = false' +
      ' && @request.body.source:changed = false' +
      ' && @request.body.target:changed = false';
    app.save(links);

    const changesets = app.findCollectionByNameOrId('changesets');
    changesets.createRule =
      MEMBER + ' && @request.body.user = @request.auth.id && (reverts = "" || reverts.project = project)';
    app.save(changesets);
  },
);
