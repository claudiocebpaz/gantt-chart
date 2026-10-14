/**
 * Settings de PocketBase desde variables de entorno (pura infraestructura, sin lógica de negocio).
 *
 * Es un módulo CommonJS que corre en el JSVM de PocketBase (goja), no en Node. Lo usan:
 *   - pb_migrations/1760400000_settings.js: primer arranque. Completa con DEFAULTS lo que el
 *     entorno no define y deja las reglas de rate limit exactamente como las de RATE_LIMIT_RULES.
 *   - pb_hooks/settings_from_env.pb.js: cada arranque. Solo aplica lo que el entorno define;
 *     lo que no está definido se conserva tal cual está guardado.
 *
 * No es un hook: el loader de hooks solo carga archivos `*.pb.js`, y este vive en `lib/`.
 *
 * Reglas de lectura:
 *   - "Definida" = presente en `process.env`. En SMTP_USERNAME, SMTP_PASSWORD y
 *     TRUSTED_PROXY_HEADERS el valor vacío es válido (sin auth SMTP, sin proxy) y se aplica.
 *     En el resto, vacío cuenta como no definida: son valores que no pueden quedar vacíos.
 *   - Un valor mal formado corta con un error que nombra la variable: PocketBase no arranca
 *     con una configuración inválida en lugar de ignorarla en silencio.
 *   - Nunca se loguean valores, solo los nombres de los settings que cambiaron.
 */

/** Variables donde el valor vacío es válido y se aplica. */
const EMPTY_ALLOWED = ['SMTP_USERNAME', 'SMTP_PASSWORD', 'TRUSTED_PROXY_HEADERS'];

/** Valores del primer arranque para lo que el entorno no define (los mismos de .env.example). */
const DEFAULTS = {
  APP_NAME: 'Gantt PM',
  MAIL_SENDER_NAME: 'Gantt PM',
  BATCH_MAX_REQUESTS: '200',
  BATCH_TIMEOUT: '10',
  BACKUPS_CRON: '0 3 * * *',
  BACKUPS_MAX_KEEP: '7',
  RATE_LIMIT_API_MAX: '300',
  RATE_LIMIT_API_DURATION: '10',
  RATE_LIMIT_AUTH_MAX: '10',
  RATE_LIMIT_AUTH_DURATION: '60',
  RATE_LIMIT_RESET_MAX: '10',
  RATE_LIMIT_RESET_DURATION: '300',
};

/**
 * Reglas de rate limit propias (audiencia "": invitados y autenticados). PocketBase aplica
 * una sola regla por request: la primera que matchea entre `colección:acción`, `*:acción`,
 * `MÉTODO /ruta`, `/ruta` exacta y prefijo. Por eso:
 *   - `*:auth` cubre auth-with-password (y OAuth2/OTP si se activan en v2);
 *   - `*:requestPasswordReset` va aparte porque `*:auth` no lo cubre;
 *   - `/api/` (prefijo) cubre todo lo demás, incluido POST /api/batch. Cada sub-request de un
 *     batch consume además de su propio contador por (colección, acción) con este mismo límite.
 * No hay regla `/api/batch` ni `*:create`: las de PocketBase por defecto (3/s y 20 cada 5 s)
 * frenarían batches grandes y a un equipo detrás de una misma IP.
 */
const RATE_LIMIT_RULES = [
  { label: '*:auth', max: 'RATE_LIMIT_AUTH_MAX', duration: 'RATE_LIMIT_AUTH_DURATION' },
  { label: '*:requestPasswordReset', max: 'RATE_LIMIT_RESET_MAX', duration: 'RATE_LIMIT_RESET_DURATION' },
  { label: '/api/', max: 'RATE_LIMIT_API_MAX', duration: 'RATE_LIMIT_API_DURATION' },
];

const TRUE_VALUES = ['true', '1', 'yes', 'on'];
const FALSE_VALUES = ['false', '0', 'no', 'off'];

/** Devuelve el valor crudo de la variable o undefined si se considera no definida. */
function lookup(env, name) {
  const raw = env[name];
  if (raw === undefined || raw === null) return undefined;
  const value = String(raw);
  if (value.trim() === '' && EMPTY_ALLOWED.indexOf(name) === -1) return undefined;
  return value;
}

function fail(name, message) {
  throw new Error('settings_env: la variable ' + name + ' ' + message);
}

function toInt(name, value, min, max) {
  const text = value.trim();
  if (!/^\d+$/.test(text)) fail(name, 'tiene que ser un entero (vale "' + text + '")');
  const n = parseInt(text, 10);
  if (n < min || n > max) fail(name, 'tiene que estar entre ' + min + ' y ' + max + ' (vale ' + n + ')');
  return n;
}

function toBool(name, value) {
  const text = value.trim().toLowerCase();
  if (TRUE_VALUES.indexOf(text) !== -1) return true;
  if (FALSE_VALUES.indexOf(text) !== -1) return false;
  fail(name, 'tiene que ser true o false (vale "' + value.trim() + '")');
  return false;
}

function toList(value) {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

/**
 * Lee el entorno y devuelve los valores ya convertidos, solo de las variables definidas.
 * Con `withDefaults`, las variables de DEFAULTS que falten toman su valor por defecto.
 */
function readEnv(env, withDefaults) {
  const source = {};
  for (const key in env) source[key] = env[key];
  if (withDefaults) {
    for (const key in DEFAULTS) {
      if (lookup(source, key) === undefined) source[key] = DEFAULTS[key];
    }
  }

  const get = (name, convert) => {
    const value = lookup(source, name);
    return value === undefined ? undefined : convert(name, value);
  };
  const text = (_name, value) => value.trim();
  const raw = (_name, value) => value;
  const int = (min, max) => (name, value) => toInt(name, value, min, max);
  const url = (_name, value) => value.trim().replace(/\/+$/, '');

  const values = {
    meta: {
      appName: get('APP_NAME', text),
      appURL: get('APP_URL', url),
      senderName: get('MAIL_SENDER_NAME', text),
      senderAddress: get('MAIL_SENDER_ADDRESS', text),
    },
    smtp: {
      enabled: get('SMTP_ENABLED', toBool),
      host: get('SMTP_HOST', text),
      port: get('SMTP_PORT', int(1, 65535)),
      username: get('SMTP_USERNAME', raw),
      password: get('SMTP_PASSWORD', raw),
      tls: get('SMTP_TLS', toBool),
      authMethod: get('SMTP_AUTH_METHOD', (_name, value) => value.trim().toUpperCase()),
    },
    batch: {
      maxRequests: get('BATCH_MAX_REQUESTS', int(1, 100000)),
      timeout: get('BATCH_TIMEOUT', int(1, 3600)),
    },
    backups: {
      cron: get('BACKUPS_CRON', text),
      cronMaxKeep: get('BACKUPS_MAX_KEEP', int(1, 100000)),
    },
    trustedProxy: {
      headers: get('TRUSTED_PROXY_HEADERS', (_name, value) => toList(value)),
    },
    rateLimits: RATE_LIMIT_RULES.map((rule) => ({
      label: rule.label,
      maxRequests: get(rule.max, int(1, 100000000)),
      duration: get(rule.duration, int(1, 31536000)),
      defaultMax: parseInt(DEFAULTS[rule.max], 10),
      defaultDuration: parseInt(DEFAULTS[rule.duration], 10),
    })),
  };

  return values;
}

/** Copia una lista de Go (slice) a un array JS plano. */
function toArray(goSlice) {
  const result = [];
  if (!goSlice) return result;
  for (let i = 0; i < goSlice.length; i++) result.push(goSlice[i]);
  return result;
}

function currentRules(settings) {
  return toArray(settings.rateLimits.rules).map((rule) => ({
    label: rule.label,
    audience: rule.audience,
    duration: rule.duration,
    maxRequests: rule.maxRequests,
  }));
}

/**
 * Aplica los valores definidos sobre `settings` (sin guardar) y devuelve los nombres de los
 * settings que cambiaron. Con `replaceRateLimitRules`, la lista de reglas queda exactamente
 * como RATE_LIMIT_RULES; sin él, solo se actualizan (o agregan) las reglas cuyas variables
 * están definidas y el resto de la lista se conserva.
 */
function applyValues(settings, values, replaceRateLimitRules) {
  const changed = [];

  const setScalar = (group, key) => {
    const value = values[group][key];
    if (value === undefined) return;
    if (settings[group][key] !== value) {
      settings[group][key] = value;
      changed.push(group + '.' + key);
    }
  };

  for (const key of ['appName', 'appURL', 'senderName', 'senderAddress']) setScalar('meta', key);
  for (const key of ['enabled', 'host', 'port', 'username', 'password', 'tls', 'authMethod']) {
    setScalar('smtp', key);
  }
  for (const key of ['maxRequests', 'timeout']) setScalar('batch', key);
  for (const key of ['cron', 'cronMaxKeep']) setScalar('backups', key);

  // Listas: se reemplazan con unmarshal (asignar un array JS a un slice de Go no es confiable).
  const headers = values.trustedProxy.headers;
  if (headers !== undefined) {
    const current = toArray(settings.trustedProxy.headers);
    if (JSON.stringify(current) !== JSON.stringify(headers)) {
      unmarshal({ trustedProxy: { headers: headers } }, settings);
      changed.push('trustedProxy.headers');
    }
  }

  const before = currentRules(settings);
  let next;
  if (replaceRateLimitRules) {
    next = values.rateLimits.map((rule) => ({
      label: rule.label,
      audience: '',
      duration: rule.duration !== undefined ? rule.duration : rule.defaultDuration,
      maxRequests: rule.maxRequests !== undefined ? rule.maxRequests : rule.defaultMax,
    }));
  } else {
    next = before.map((rule) => ({
      label: rule.label,
      audience: rule.audience,
      duration: rule.duration,
      maxRequests: rule.maxRequests,
    }));
    for (const rule of values.rateLimits) {
      if (rule.maxRequests === undefined && rule.duration === undefined) continue;
      const existing = next.find((item) => item.label === rule.label && item.audience === '');
      if (existing) {
        if (rule.maxRequests !== undefined) existing.maxRequests = rule.maxRequests;
        if (rule.duration !== undefined) existing.duration = rule.duration;
      } else {
        next.push({
          label: rule.label,
          audience: '',
          duration: rule.duration !== undefined ? rule.duration : rule.defaultDuration,
          maxRequests: rule.maxRequests !== undefined ? rule.maxRequests : rule.defaultMax,
        });
      }
    }
  }
  if (JSON.stringify(before) !== JSON.stringify(next)) {
    unmarshal({ rateLimits: { rules: next } }, settings);
    changed.push('rateLimits.rules');
  }

  return changed;
}

/**
 * Punto de entrada: lee `process.env` y lo aplica sobre `settings` (sin guardar).
 *   options.withDefaults           completa con DEFAULTS lo no definido (solo la migración).
 *   options.replaceRateLimitRules  deja exactamente nuestras reglas (solo la migración).
 * Devuelve los nombres de los settings que cambiaron; si está vacío, no hace falta guardar.
 */
function applyFromEnv(settings, options) {
  const opts = options || {};
  const values = readEnv(process.env, Boolean(opts.withDefaults));
  return applyValues(settings, values, Boolean(opts.replaceRateLimitRules));
}

module.exports = {
  DEFAULTS: DEFAULTS,
  RATE_LIMIT_RULES: RATE_LIMIT_RULES,
  readEnv: readEnv,
  applyFromEnv: applyFromEnv,
};
