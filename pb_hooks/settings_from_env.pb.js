/// Único hook de v1 (AGENTS §6.3, aprobado el 2026-10-14). Pura infraestructura.
///
/// PocketBase aplica los settings de una migración una sola vez y no relee el entorno al
/// arrancar. Este hook, en cada bootstrap, re-aplica los settings que vienen de variables de
/// entorno: URL y nombre de la app, remitente, SMTP, rate limits, backups, batch y trusted proxy.
///
/// - Si una variable está definida, manda. Si no, se conserva lo que haya guardado.
/// - Idempotente: solo guarda si algo cambió. El bootstrap también corre en comandos CLI
///   (`superuser upsert`), así que no depende de nada propio de `serve`.
/// - En el primer arranque corre antes que las migraciones (PocketBase migra en `serve`,
///   después del bootstrap); la migración de settings termina de dejar todo en su lugar.
/// - La lectura del entorno está en lib/settings_env.js, compartida con la migración.
///   Los handlers del JSVM corren aislados del resto del archivo: el require va adentro.
onBootstrap((e) => {
  e.next();

  const settingsEnv = require(`${__hooks}/lib/settings_env.js`);
  const settings = e.app.settings();
  const changed = settingsEnv.applyFromEnv(settings, { withDefaults: false, replaceRateLimitRules: false });

  if (changed.length > 0) {
    e.app.save(settings);
    e.app.logger().info('settings_from_env: settings actualizados desde el entorno', 'changed', changed.join(', '));
  }
});
