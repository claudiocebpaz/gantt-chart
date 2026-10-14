/// Settings de la app (infraestructura). Corre una sola vez, en el primer arranque.
///
/// - Desde el entorno (o los DEFAULTS de pb_hooks/lib/settings_env.js si falta la variable):
///   nombre y URL de la app, remitente, SMTP, batch, rate limits, backups y trusted proxy.
/// - Fijos: batch y rate limiting activados, y los controles de edición de colecciones del
///   dashboard ocultos (todo el schema vive en migraciones: AGENTS §6.1).
///
/// En los arranques siguientes, pb_hooks/settings_from_env.pb.js re-aplica lo que defina el
/// entorno. La lectura del entorno es la misma en los dos lados: este archivo y el hook
/// usan el mismo módulo.
migrate(
  (app) => {
    const settingsEnv = require(`${__hooks}/lib/settings_env.js`);
    const settings = app.settings();

    settings.batch.enabled = true;
    settings.rateLimits.enabled = true;
    settings.meta.hideControls = true;

    settingsEnv.applyFromEnv(settings, { withDefaults: true, replaceRateLimitRules: true });

    app.save(settings);
  },
  (_app) => {
    // Sin down: volver a los settings de fábrica de PocketBase no deja la app en un estado útil
    // (sin batch ni rate limiting). Si hace falta cambiarlos, se hace con una migración nueva.
  },
);
