/// users (colección auth por defecto, id `_pb_users_auth_`): campos, reglas y opciones de auth.
///
/// - Campos: `name` (requerido) y `avatar` (con thumbs) ya existen y se reemplazan por nombre,
///   conservando su id; se agregan `role` (admin | member) y `disabled`.
/// - Signup cerrado: solo el admin crea usuarios. El alta funciona como invitación: el admin crea
///   la cuenta y dispara un reset de contraseña (AGENTS §5).
/// - `authRule` bloquea el login y el refresh de un usuario deshabilitado, pero no invalida los
///   tokens ya emitidos: por eso cada regla exige además `@request.auth.disabled = false`, que se
///   resuelve con el valor actual de la base.
/// - `@request.auth.id != ""` va explícito en todas las reglas: los invitados no tienen
///   `@request.auth.*` y no conviene depender de cómo se compara un valor vacío.
migrate(
  (app) => {
    const AUTHED = '@request.auth.id != "" && @request.auth.disabled = false';
    const ADMIN = AUTHED + ' && @request.auth.role = "admin"';
    // Uno mismo puede editar su perfil, pero no su rol ni su estado.
    const UPDATE =
      AUTHED +
      ' && (@request.auth.role = "admin" || (id = @request.auth.id && @request.body.role:changed = false && @request.body.disabled:changed = false))';

    const users = app.findCollectionByNameOrId('users');

    users.fields.add(new TextField({ name: 'name', required: true, max: 255 }));
    users.fields.add(
      new FileField({
        name: 'avatar',
        maxSelect: 1,
        maxSize: 5 * 1024 * 1024,
        mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
        thumbs: ['40x40', '100x100'],
        protected: false,
      }),
    );
    users.fields.add(new SelectField({ name: 'role', required: true, maxSelect: 1, values: ['admin', 'member'] }));
    users.fields.add(new BoolField({ name: 'disabled' }));

    unmarshal(
      {
        listRule: AUTHED,
        viewRule: AUTHED,
        createRule: ADMIN,
        updateRule: UPDATE,
        deleteRule: ADMIN,
        manageRule: ADMIN,
        authRule: 'disabled = false',
        passwordAuth: { enabled: true, identityFields: ['email'] },
        // OTP, MFA y OAuth2 quedan apagados. OAuth2 es v2: se activa con una migración nueva
        // y credenciales por entorno, sin tocar código de la app.
        otp: { enabled: false },
        mfa: { enabled: false },
        oauth2: { enabled: false },
        // Alertas de login desde un dispositivo nuevo: apagadas. Son notificaciones por mail (v2),
        // llegan en inglés y, si el SMTP no responde, PocketBase hace fallar ese login.
        authAlert: { enabled: false },
        // El mismo mail sirve de reset y de invitación del alta por el admin: 24 horas de validez
        // en lugar de los 30 minutos por defecto, que no alcanzan para una invitación.
        passwordResetToken: { duration: 86400 },
        resetPasswordTemplate: {
          subject: '{APP_NAME}: elegí tu contraseña',
          body: [
            '<p>Hola, {RECORD:name}:</p>',
            '<p>Para entrar a {APP_NAME} tenés que elegir una contraseña nueva. Si te acaban de dar de alta, este es tu acceso.</p>',
            '<p><a class="btn" href="{APP_URL}/reset-password?token={TOKEN}" target="_blank" rel="noopener">Elegir contraseña</a></p>',
            '<p>El enlace vence en 24 horas. Si no lo pediste, ignorá este mail: tu contraseña no cambia.</p>',
            '<p>{APP_NAME}</p>',
          ].join('\n'),
        },
      },
      users,
    );

    app.save(users);
  },
  (app) => {
    // Vuelve a las reglas y campos de fábrica de PocketBase. La plantilla de reset y la
    // duración del token quedan como están: no hay forma de leer los valores de fábrica desde JS.
    const OWNER = 'id = @request.auth.id';
    const users = app.findCollectionByNameOrId('users');

    users.fields.removeByName('role');
    users.fields.removeByName('disabled');
    users.fields.add(new TextField({ name: 'name', max: 255 }));
    users.fields.add(
      new FileField({
        name: 'avatar',
        maxSelect: 1,
        mimeTypes: ['image/jpeg', 'image/png', 'image/svg+xml', 'image/gif', 'image/webp'],
      }),
    );

    unmarshal(
      {
        listRule: OWNER,
        viewRule: OWNER,
        createRule: '',
        updateRule: OWNER,
        deleteRule: OWNER,
        manageRule: null,
        authRule: '',
        authAlert: { enabled: true },
      },
      users,
    );

    app.save(users);
  },
);
