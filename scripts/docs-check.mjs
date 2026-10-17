#!/usr/bin/env node
// Chequeo mecánico de la documentación contra el código (lo consumen /gantt-chart-docs-sync y su gate).
//
//   node scripts/docs-check.mjs [--json] [--root <dir>]
//
// Salida: texto legible, o con --json `{ "errors": [...], "warnings": [...] }` con ítems
// `{ check, file, line, message }`. Exit 0 sin errores (los warnings no fallan), exit 1 con errores.
// Solo node:*, sin dependencias. Principio: preferir falsos negativos a falsos positivos.
//
// Checks: make-targets, env-vars, svar-surface, ui-inventory, versions, links, stale-assets.
//
// Heurística de env-vars (la más delicada):
//   - Lecturas: pb_hooks/**/*.js → literales 'NOMBRE_EN_MAYUSCULAS_CON_GUION_BAJO'; docker/*.yml → ${VAR};
//     docker/*.sh y scripts/*.sh → $VAR / ${VAR}; scripts/*.{ts,mjs,js} → process.env.X, process.env['X'] y
//     llamadas del estilo requireEnv('X') / getEnv('X'); Makefile → $(VAR) / ${VAR}.
//   - Se ignoran las variables que el mismo archivo asigna (VAR=..., export VAR=..., for VAR in, read VAR),
//     salvo la forma `VAR="${VAR:-x}"`, que sí es una lectura del entorno.
//   - Se ignoran las estándar (PATH, HOME, ...) y, en el Makefile, las variables propias de make: las que
//     asigna el Makefile, las builtin y las que el Makefile documenta como parámetro de línea de comandos
//     (aparece `NOMBRE=` en su texto, p. ej. `make restore BACKUP=…`).
//   - "Sin usar" (warning): una variable de .env.example cuyo nombre no aparece en ningún fuente escaneado
//     (hooks, docker, scripts, Makefile, src, vite/playwright config).

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

const ENV_STANDARD = new Set([
  'PATH', 'HOME', 'PWD', 'OLDPWD', 'USER', 'SHELL', 'TERM', 'TMPDIR', 'HOSTNAME', 'LANG', 'IFS', 'CI', 'NODE_ENV', 'TZ',
  'UID', 'EUID', 'LOGNAME', 'PPID', 'SHLVL', 'RANDOM', 'LINENO',
]);
const MAKE_BUILTIN = new Set(['CURDIR', 'MAKEFILE_LIST', 'MAKE', 'MAKEFLAGS', 'MAKECMDGOALS', 'SHELL', 'MAKELEVEL', 'MFLAGS']);
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'coverage', 'pb_data', 'pb_public']);

function mkReporter() {
  const errors = [];
  const warnings = [];
  const make = (list) => (check, file, line, message) => list.push({ check, file, line: line ?? null, message });
  return { errors, warnings, error: make(errors), warn: make(warnings) };
}

function readText(root, rel) {
  const path = join(root, rel);
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

/** Todos los archivos bajo `dir` (rutas relativas a `root`, con "/"), sin carpetas generadas. */
function walk(root, dir) {
  const out = [];
  const abs = join(root, dir);
  let entries;
  try {
    entries = readdirSync(abs, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const rel = dir ? `${dir}/${e.name}` : e.name;
    if (SKIP_DIRS.has(e.name) || rel === '.claude/worktrees') continue;
    if (e.isDirectory()) out.push(...walk(root, rel));
    else if (e.isFile()) out.push(rel);
  }
  return out;
}

function git(root, args) {
  try {
    return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
}

const isGitRepo = (root) => existsSync(join(root, '.git'));

/** Línea (1-based) de un índice dentro del texto. */
function lineOf(text, index) {
  let n = 1;
  for (let i = 0; i < index; i++) if (text.charCodeAt(i) === 10) n++;
  return n;
}

/** Fragmentos de código de un .md: bloques con valla (línea completa) y spans `inline`. */
function codeSegments(text) {
  const segs = [];
  let fence = null;
  text.split('\n').forEach((line, i) => {
    const m = /^\s*(```+|~~~+)/.exec(line);
    if (m) {
      if (fence === null) fence = m[1][0];
      else if (m[1][0] === fence) fence = null;
      return;
    }
    if (fence !== null) {
      segs.push({ line: i + 1, text: line });
      return;
    }
    for (const sm of line.matchAll(/(`+)([^`]+?)\1/g)) segs.push({ line: i + 1, text: sm[2] });
  });
  return segs;
}

/** Reemplaza código (vallas y spans) por espacios, conservando saltos de línea y largo. */
function blankCode(text) {
  const blank = (s) => s.replace(/[^\n]/g, ' ');
  return text
    .replace(/^([ \t]*)(```+|~~~+)[^\n]*\n[\s\S]*?(?:\n[ \t]*\2[^\n]*|(?![\s\S]))/gm, (m) => blank(m))
    .replace(/(`+)[^`\n]+?\1/g, (m) => blank(m));
}

// ---------------------------------------------------------------------------
// 1. make-targets
// ---------------------------------------------------------------------------

/** Targets del Makefile: { all: Set (existen), documented: Set (con `## descripción`) }. */
function parseMakefile(text) {
  const all = new Set();
  const documented = new Set();
  for (const line of text.split('\n')) {
    const m = /^([a-zA-Z0-9_.-]+)\s*:(?!=)(.*)$/.exec(line);
    if (!m) continue;
    all.add(m[1]);
    if (/##\s+\S/.test(m[2])) documented.add(m[1]);
  }
  return { all, documented };
}

/**
 * Targets citados en un fragmento de código tras la palabra `make`. El primer término siempre cuenta;
 * los siguientes (`make lint typecheck test`) solo si existen en el Makefile, para no tomar prosa
 * ("make up does NOT create it") como target.
 */
function makeCitations(codeText, known) {
  const out = [];
  for (const m of codeText.matchAll(/(?:^|[\s(;&|])make\s+([^&|;#`)]*)/g)) {
    let first = true;
    for (const tok of m[1].trim().split(/\s+/)) {
      if (!tok || tok.includes('=') || tok.startsWith('-')) continue;
      if (!/^[a-z][a-z0-9_-]*$/.test(tok)) break;
      if (!first && !known.has(tok)) break;
      out.push(tok);
      first = false;
    }
  }
  return out;
}

function checkMakeTargets(root, rep) {
  const mk = readText(root, 'Makefile');
  if (mk === null) return;
  const { all, documented } = parseMakefile(mk);

  const readme = readText(root, 'README.md');
  if (readme !== null) {
    const cited = new Set(codeSegments(readme).flatMap((s) => makeCitations(s.text, all)));
    for (const t of documented) {
      if (!cited.has(t)) rep.error('make-targets', 'README.md', null, `El target \`${t}\` del Makefile (con \`##\`) no figura como \`make ${t}\` en el README.`);
    }
  }
  for (const file of ['README.md', 'docs/operacion.md']) {
    const text = file === 'README.md' ? readme : readText(root, file);
    if (text === null) continue;
    const seen = new Set();
    for (const seg of codeSegments(text)) {
      for (const t of makeCitations(seg.text, all)) {
        if (all.has(t) || seen.has(t)) continue;
        seen.add(t);
        rep.error('make-targets', file, seg.line, `\`make ${t}\` se cita pero el Makefile no tiene ese target.`);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 2. env-vars
// ---------------------------------------------------------------------------

function assignedVars(text) {
  const set = new Set();
  for (const m of text.matchAll(/^[ \t]*(?:export[ \t]+|local[ \t]+|readonly[ \t]+)?([A-Z][A-Z0-9_]*)=(?!\$\{?\1[:}-])/gm)) set.add(m[1]);
  for (const m of text.matchAll(/\bfor[ \t]+([A-Z][A-Z0-9_]*)[ \t]+in\b/g)) set.add(m[1]);
  for (const m of text.matchAll(/\bread[ \t]+(?:-\w+[ \t]+)*([A-Z][A-Z0-9_]*)/g)) set.add(m[1]);
  return set;
}

function shellReads(text) {
  const out = [];
  for (const m of text.matchAll(/(?<!\$)\$\{?([A-Z][A-Z0-9_]*)/g)) out.push({ name: m[1], index: m.index });
  return out;
}

function collectEnvReads(root) {
  /** @type {{name:string,file:string,line:number}[]} */
  const reads = [];
  const add = (file, text, list) => {
    for (const r of list) reads.push({ name: r.name, file, line: lineOf(text, r.index) });
  };

  for (const file of walk(root, 'pb_hooks').filter((f) => f.endsWith('.js'))) {
    const text = readText(root, file) ?? '';
    const list = [];
    for (const m of text.matchAll(/(['"])([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)\1/g)) list.push({ name: m[2], index: m.index });
    add(file, text, list);
  }
  for (const file of walk(root, 'docker')) {
    const text = readText(root, file) ?? '';
    if (/\.ya?ml$/.test(file)) {
      add(file, text, [...text.matchAll(/(?<!\$)\$\{([A-Z][A-Z0-9_]*)/g)].map((m) => ({ name: m[1], index: m.index })));
    } else if (file.endsWith('.sh')) {
      const local = assignedVars(text);
      add(file, text, shellReads(text).filter((r) => !local.has(r.name)));
    }
  }
  for (const file of walk(root, 'scripts')) {
    const raw = readText(root, file) ?? '';
    // Sin comentarios de línea completa, para no leer ejemplos de la documentación como lecturas.
    const text = raw.replace(/^[ \t]*(?:\/\/|#(?!!)).*$/gm, (m) => ' '.repeat(m.length));
    const list = [];
    if (file.endsWith('.sh')) {
      const local = assignedVars(text);
      list.push(...shellReads(text).filter((r) => !local.has(r.name)));
    } else if (/\.(ts|mjs|js)$/.test(file)) {
      for (const m of text.matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/g)) list.push({ name: m[1], index: m.index });
      for (const m of text.matchAll(/process\.env\[\s*['"]([A-Z][A-Z0-9_]*)['"]\s*\]/g)) list.push({ name: m[1], index: m.index });
      for (const m of text.matchAll(/\b\w*[eE]nv\w*\(\s*['"]([A-Z][A-Z0-9_]*)['"]/g)) list.push({ name: m[1], index: m.index });
    }
    add(file, text, list);
  }
  const mk = readText(root, 'Makefile');
  if (mk !== null) {
    const local = assignedVars(mk.replace(/^([A-Za-z0-9_]+)[ \t]*(?:[:?+]?=)/gm, '$1='));
    const documentedParams = new Set([...mk.matchAll(/\b([A-Z][A-Z0-9_]*)=/g)].map((m) => m[1]));
    add(
      'Makefile',
      mk,
      [...mk.matchAll(/(?<!\$)\$[({]([A-Z][A-Z0-9_]*)[)}]/g)]
        .map((m) => ({ name: m[1], index: m.index }))
        .filter((r) => !local.has(r.name) && !MAKE_BUILTIN.has(r.name) && !documentedParams.has(r.name)),
    );
  }
  return reads.filter((r) => !ENV_STANDARD.has(r.name));
}

function checkEnvVars(root, rep) {
  const example = readText(root, '.env.example');
  if (example === null) return;
  // Documentada = `VAR=`, `# VAR=` o comentario que empieza con `# VAR ` (sección de variables internas).
  // Las del último formato no generan warning de "sin usar" (el comentario puede empezar con una sigla cualquiera).
  const declared = new Map();
  const commentOnly = new Set();
  example.split('\n').forEach((line, i) => {
    const m = /^\s*#?\s*([A-Z][A-Z0-9_]*)=/.exec(line);
    if (m && !declared.has(m[1])) declared.set(m[1], i + 1);
    const c = /^#\s+([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)\s/.exec(line);
    if (c && !declared.has(c[1])) {
      declared.set(c[1], i + 1);
      commentOnly.add(c[1]);
    }
  });

  const reads = collectEnvReads(root);
  const reported = new Set();
  for (const r of reads) {
    if (declared.has(r.name) || reported.has(r.name)) continue;
    reported.add(r.name);
    rep.error('env-vars', r.file, r.line, `La variable ${r.name} se lee acá pero no está en .env.example.`);
  }

  // "Usada" = el nombre aparece en algún fuente escaneado (más amplio que las lecturas, para no dar falsos warnings).
  const corpusFiles = [
    ...walk(root, 'pb_hooks'), ...walk(root, 'docker'), ...walk(root, 'scripts'), ...walk(root, 'src'),
    'Makefile', 'vite.config.ts', 'playwright.config.ts', 'vitest.config.ts',
  ];
  const corpus = corpusFiles.map((f) => readText(root, f) ?? '').join('\n');
  for (const [name, line] of declared) {
    if (commentOnly.has(name)) continue;
    if (!new RegExp(`\\b${name}\\b`).test(corpus)) {
      rep.warn('env-vars', '.env.example', line, `La variable ${name} está en .env.example pero ningún fuente (hooks, docker, scripts, Makefile, src) la usa.`);
    }
  }
}

// ---------------------------------------------------------------------------
// 3. svar-surface
// ---------------------------------------------------------------------------

function checkSvarSurface(root, rep) {
  const surface = readText(root, 'SVAR_SURFACE.md');
  if (surface === null) return;
  const used = new Map();
  for (const file of walk(root, 'src').filter((f) => /\.(ts|tsx|js|jsx|css)$/.test(f))) {
    const text = readText(root, file) ?? '';
    for (const m of text.matchAll(/(?:from\s+|import\s*\(?\s*|@import\s+(?:url\()?\s*)['"](@svar-ui\/[a-z0-9-]+)[/'"]/g)) {
      if (!used.has(m[1])) used.set(m[1], { file, line: lineOf(text, m.index) });
    }
  }
  for (const [pkg, where] of used) {
    if (!surface.includes(pkg)) rep.error('svar-surface', where.file, where.line, `Se importa ${pkg} pero SVAR_SURFACE.md no lo menciona.`);
  }
}

// ---------------------------------------------------------------------------
// 4. ui-inventory
// ---------------------------------------------------------------------------

/** Componentes (PascalCase con minúsculas: no constantes) exportados como valor por un barrel. */
function exportedComponents(indexText) {
  const names = new Set();
  for (const m of indexText.matchAll(/export\s*\{([^}]*)\}\s*from/g)) {
    for (const raw of m[1].split(',')) {
      const part = raw.trim();
      if (!part || /^type\s/.test(part)) continue;
      const name = part.split(/\s+as\s+/).pop().trim();
      if (/^[A-Z][A-Za-z0-9]*$/.test(name) && /[a-z]/.test(name)) names.add(name);
    }
  }
  return [...names];
}

function checkUiInventory(root, rep) {
  const index = readText(root, 'src/ui/index.ts');
  if (index === null) return;
  const readme = readText(root, 'src/ui/README.md') ?? '';
  const tests = walk(root, 'tests/ui').map((f) => readText(root, f) ?? '').join('\n');
  for (const name of exportedComponents(index)) {
    const re = new RegExp(`\\b${name}\\b`);
    if (!re.test(readme)) rep.error('ui-inventory', 'src/ui/README.md', null, `El componente ${name} se exporta en src/ui/index.ts pero no aparece en src/ui/README.md.`);
    if (!re.test(tests)) rep.error('ui-inventory', 'tests/ui', null, `El componente ${name} se exporta en src/ui/index.ts pero no tiene test en tests/ui.`);
  }
}

// ---------------------------------------------------------------------------
// 5. versions
// ---------------------------------------------------------------------------

function checkVersions(root, rep) {
  const dockerfile = readText(root, 'docker/Dockerfile');
  const readme = readText(root, 'README.md');
  if (dockerfile !== null && readme !== null) {
    const pb = /^ARG\s+PB_VERSION=(\S+)/m.exec(dockerfile);
    const badge = /PocketBase-(\d[\w.]*)/.exec(readme);
    if (pb && badge && pb[1] !== badge[1]) {
      rep.error('versions', 'README.md', lineOf(readme, badge.index), `El badge del README dice PocketBase ${badge[1]} y docker/Dockerfile fija ${pb[1]}.`);
    }
  }

  const pkgText = readText(root, 'package.json');
  const agents = readText(root, 'AGENTS.md');
  if (pkgText === null) return;
  let pkg;
  try {
    pkg = JSON.parse(pkgText);
  } catch {
    return;
  }
  const deps = { ...pkg.devDependencies, ...pkg.dependencies };
  for (const [name, range] of Object.entries(deps)) {
    if (name.startsWith('@svar-ui/') && !/^\d+\.\d+\.\d+/.test(String(range))) {
      rep.error('versions', 'package.json', null, `${name} tiene versión ${String(range)}: AGENTS §8.5 exige versión exacta.`);
    }
  }
  if (agents === null) return;
  const hoy = /^.*\bHoy:(.*)$/m.exec(agents);
  if (!hoy) return;
  const line = lineOf(agents, hoy.index);
  for (const m of hoy[1].matchAll(/\b([a-z][a-z0-9-]*)\s+(\d+\.\d+\.\d+)\b/g)) {
    const full = `@svar-ui/${m[1]}`;
    const actual = deps[full];
    if (actual === undefined) {
      rep.error('versions', 'AGENTS.md', line, `AGENTS §8.5 lista ${full} ${m[2]} pero package.json no lo declara.`);
    } else if (String(actual).replace(/^[\^~]/, '') !== m[2]) {
      rep.error('versions', 'AGENTS.md', line, `AGENTS §8.5 dice ${full} ${m[2]} y package.json fija ${String(actual)}.`);
    }
  }
}

// ---------------------------------------------------------------------------
// 6. links
// ---------------------------------------------------------------------------

const LINK_EXCLUDED = ['docs/ai/', '.claude/skills/gantt-chart-svar-react/'];

function markdownFiles(root) {
  let files = null;
  if (isGitRepo(root)) {
    const out = git(root, ['ls-files', '*.md']);
    if (out !== null) files = out.split('\n').filter(Boolean);
  }
  files ??= walk(root, '').filter((f) => f.endsWith('.md'));
  return files.filter((f) => !LINK_EXCLUDED.some((p) => f.startsWith(p)));
}

function linkTargets(text) {
  const clean = blankCode(text);
  const out = [];
  for (const m of clean.matchAll(/!?\[[^\]\n]*\]\(\s*(<[^>\n]*>|[^)\s]*)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g)) {
    out.push({ target: m[1].replace(/^<|>$/g, ''), index: m.index });
  }
  for (const m of clean.matchAll(/\bsrc\s*=\s*["']([^"']+)["']/g)) out.push({ target: m[1], index: m.index });
  for (const m of clean.matchAll(/\bsrcset\s*=\s*["']([^"']+)["']/g)) {
    for (const cand of m[1].split(',')) {
      const url = cand.trim().split(/\s+/)[0];
      if (url) out.push({ target: url, index: m.index });
    }
  }
  return out;
}

function checkLinks(root, rep) {
  for (const file of markdownFiles(root)) {
    const text = readText(root, file);
    if (text === null) continue;
    for (const { target, index } of linkTargets(text)) {
      if (!target || target.startsWith('#') || /^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('//')) continue;
      let path = target.split('#')[0].split('?')[0];
      if (!path) continue;
      try {
        path = decodeURIComponent(path);
      } catch {
        /* se deja como vino */
      }
      const abs = path.startsWith('/') ? join(root, path) : resolve(root, dirname(file), path);
      if (!existsSync(abs)) {
        rep.error('links', file, lineOf(text, index), `El link a \`${target}\` apunta a un archivo que no existe (${relative(root, abs).split(sep).join('/')}).`);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 7. stale-assets
// ---------------------------------------------------------------------------

const CODE_PATHS = ['src/features', 'src/gantt', 'src/ui'];

function checkStaleAssets(root, rep) {
  if (!isGitRepo(root)) return;
  const assetsDir = join(root, '.github/assets');
  if (!existsSync(assetsDir) || !statSync(assetsDir).isDirectory()) return;
  const codeOut = git(root, ['log', '-1', '--format=%ct', '--', ...CODE_PATHS]);
  const codeTime = Number((codeOut ?? '').trim());
  if (!codeTime) return;
  for (const name of readdirSync(assetsDir).filter((n) => /\.(png|gif)$/i.test(n)).sort()) {
    const rel = `.github/assets/${name}`;
    const assetTime = Number((git(root, ['log', '-1', '--format=%ct', '--', rel]) ?? '').trim());
    if (!assetTime) continue; // sin commits: no versionada todavía
    if (assetTime < codeTime) {
      const fmt = (t) => new Date(t * 1000).toISOString().slice(0, 10);
      rep.warn('stale-assets', rel, null, `La captura es del ${fmt(assetTime)} y src/features, src/gantt o src/ui cambiaron el ${fmt(codeTime)}: puede estar desactualizada.`);
    }
  }
}

// ---------------------------------------------------------------------------
// Orquestación y CLI
// ---------------------------------------------------------------------------

export function runChecks(root) {
  const rep = mkReporter();
  checkMakeTargets(root, rep);
  checkEnvVars(root, rep);
  checkSvarSurface(root, rep);
  checkUiInventory(root, rep);
  checkVersions(root, rep);
  checkLinks(root, rep);
  checkStaleAssets(root, rep);
  return { errors: rep.errors, warnings: rep.warnings };
}

function format(item) {
  return `  [${item.check}] ${item.file}${item.line === null ? '' : `:${item.line}`}: ${item.message}`;
}

function main(argv) {
  let json = false;
  let root = process.cwd();
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--json') json = true;
    else if (argv[i] === '--root' && argv[i + 1]) root = resolve(argv[++i]);
    else {
      process.stderr.write('Uso: node scripts/docs-check.mjs [--json] [--root <dir>]\n');
      return 2;
    }
  }
  const result = runChecks(root);
  if (json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    const { errors, warnings } = result;
    if (errors.length) process.stdout.write(`Errores (${errors.length}):\n${errors.map(format).join('\n')}\n`);
    if (warnings.length) process.stdout.write(`Advertencias (${warnings.length}):\n${warnings.map(format).join('\n')}\n`);
    process.stdout.write(errors.length ? `docs-check: FALLA (${errors.length} errores, ${warnings.length} advertencias)\n` : `docs-check: OK (${warnings.length} advertencias)\n`);
  }
  return result.errors.length ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
