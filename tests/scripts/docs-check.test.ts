import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT = resolve(__dirname, '../../scripts/docs-check.mjs');

interface Item {
  check: string;
  file: string;
  line: number | null;
  message: string;
}
interface Result {
  errors: Item[];
  warnings: Item[];
}

let root: string;

function write(rel: string, content: string) {
  const path = join(root, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function run(...extra: string[]) {
  const r = spawnSync('node', [SCRIPT, '--root', root, ...extra], { encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

function check(): Result & { code: number | null } {
  const r = run('--json');
  return { ...(JSON.parse(r.out) as Result), code: r.code };
}

const errorsOf = (r: Result, id: string) => r.errors.filter((e) => e.check === id);

/** Repo mínimo y coherente: el check no debe dar errores. */
function writeCleanRepo() {
  write('Makefile', ['.PHONY: dev', 'dev: ## Levanta dev', '\t@echo dev', 'helper:', '\t@echo h', ''].join('\n'));
  write(
    'README.md',
    [
      '<img alt="PocketBase 0.40.5" src="https://img.shields.io/badge/PocketBase-0.40.5-b8dbe4">',
      '',
      '| `make dev` | Levanta dev. |',
      '',
      'Ver [operación](docs/operacion.md) y [ancla](#abajo), [web](https://example.com), [mail](mailto:a@b.c).',
      '',
    ].join('\n'),
  );
  write('docs/operacion.md', 'Usá `make dev`. Volver al [README](../README.md).\n');
  write('.env.example', 'APP_URL=http://localhost\n# OPTIONAL_THING=1\n');
  write('docker/entrypoint.sh', '#!/bin/sh\nBIN=/x\necho "$BIN $APP_URL"\n');
  write('docker/compose.yml', 'services:\n  app:\n    ports:\n      - "${APP_URL:-x}:1"\n');
  write('pb_hooks/lib/e.js', "const names = ['OPTIONAL_THING'];\n");
  write('docker/Dockerfile', 'ARG PB_VERSION=0.40.5\n');
  write('SVAR_SURFACE.md', '| `@svar-ui/react-core` | 2.6.1 | src/ui |\n');
  write('src/app.tsx', "import { Button } from '@svar-ui/react-core';\nexport const x = Button;\n");
  write('src/ui/index.ts', "export { Button } from './Button';\nexport type { ButtonProps } from './Button';\nexport const NOTIFY_DURATIONS = 1;\n");
  write('src/ui/README.md', '| `Button` | api |\n');
  write('tests/ui/Button.test.tsx', "import { Button } from '../../src/ui';\n");
  write('package.json', JSON.stringify({ dependencies: { '@svar-ui/react-core': '2.6.1' } }));
  write('AGENTS.md', '  - Hoy: react-core 2.6.1.\n');
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'docs-check-'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('docs-check', () => {
  it('un repo coherente no da errores ni advertencias (exit 0)', () => {
    writeCleanRepo();
    const r = check();
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.code).toBe(0);
  });

  it('make-targets: target con ## que el README no documenta', () => {
    writeCleanRepo();
    write('Makefile', 'dev: ## a\n\t@x\nnuevo: ## Algo nuevo\n\t@x\n');
    const r = check();
    expect(errorsOf(r, 'make-targets').map((e) => e.message)).toEqual([expect.stringContaining('`nuevo`')]);
    expect(r.code).toBe(1);
  });

  it('make-targets: make X citado que no existe; ignora variables y prosa', () => {
    writeCleanRepo();
    write('README.md', ['| `make dev` | x |', '`make fantasma BACKUP=a.zip`', 'Run `make dev dev2 does NOT matter`. Please make sure it works.', ''].join('\n'));
    write('docs/operacion.md', '```sh\nmake dev && make inexistente\n```\n');
    const msgs = errorsOf(check(), 'make-targets');
    expect(msgs.map((e) => [e.file, e.message])).toEqual([
      ['README.md', expect.stringContaining('make fantasma')],
      ['docs/operacion.md', expect.stringContaining('make inexistente')],
    ]);
    expect(msgs[1]?.line).toBe(2);
  });

  it('env-vars: variable leída sin .env.example; ignora locales y estándar', () => {
    writeCleanRepo();
    write('docker/entrypoint.sh', '#!/bin/sh\nBIN=/x\necho "$BIN $HOME $FALTA"\nkey="${OTRA:-}"\n');
    write('scripts/s.ts', "const a = process.env.SEED_X; const b = process.env['SEED_Y']; requireEnv('SEED_Z');\n");
    const names = errorsOf(check(), 'env-vars').map((e) => e.message.split(' ')[2]);
    expect(names.sort()).toEqual(['FALTA', 'OTRA', 'SEED_X', 'SEED_Y', 'SEED_Z']);
  });

  it('env-vars: variable de .env.example que nadie usa es solo advertencia', () => {
    writeCleanRepo();
    write('.env.example', 'APP_URL=x\nOPTIONAL_THING=1\nHUERFANA=1\n');
    const r = check();
    expect(r.errors).toEqual([]);
    expect(r.warnings.map((w) => w.message)).toEqual([expect.stringContaining('HUERFANA')]);
    expect(r.code).toBe(0);
  });

  it('env-vars: cuenta como documentada la variable listada en un comentario "# VAR descripción"', () => {
    writeCleanRepo();
    write('.env.example', 'APP_URL=x\nOPTIONAL_THING=1\n# --- Internas ---\n# PB_URL            descripción de la variable\n#                   continuación\n');
    write('scripts/s.ts', "const a = process.env.PB_URL;\n");
    const r = check();
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
  });

  it('svar-surface: paquete importado que SVAR_SURFACE.md no menciona', () => {
    writeCleanRepo();
    write('src/gantt/g.tsx', "import { Gantt } from '@svar-ui/react-gantt';\nimport '@svar-ui/react-gantt/all.css';\n");
    const e = errorsOf(check(), 'svar-surface');
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({ file: 'src/gantt/g.tsx', line: 1, message: expect.stringContaining('@svar-ui/react-gantt') as string });
  });

  it('ui-inventory: componente sin README y sin test', () => {
    writeCleanRepo();
    write('src/ui/index.ts', "export { Button, Modal } from './x';\nexport { Tag as Etiqueta } from './Tag';\nexport { useThing, NOTIFY_DURATIONS } from './y';\n");
    const msgs = errorsOf(check(), 'ui-inventory').map((e) => e.message);
    expect(msgs).toHaveLength(4);
    expect(msgs.filter((m) => m.includes('Modal'))).toHaveLength(2);
    expect(msgs.filter((m) => m.includes('Etiqueta'))).toHaveLength(2);
    expect(msgs.some((m) => m.includes('useThing') || m.includes('NOTIFY'))).toBe(false);
  });

  it('versions: PocketBase del Dockerfile vs badge, y @svar-ui vs AGENTS', () => {
    writeCleanRepo();
    write('docker/Dockerfile', 'ARG PB_VERSION=0.41.0\n');
    write('AGENTS.md', '  - Hoy: react-core 2.6.2, react-menu 1.0.0.\n');
    const msgs = errorsOf(check(), 'versions').map((e) => e.message);
    expect(msgs).toHaveLength(3);
    expect(msgs[0]).toMatch(/0\.40\.5.*0\.41\.0/);
    expect(msgs[1]).toContain('2.6.2');
    expect(msgs[2]).toContain('react-menu');
  });

  it('versions: @svar-ui con rango no exacto', () => {
    writeCleanRepo();
    write('package.json', JSON.stringify({ dependencies: { '@svar-ui/react-core': '^2.6.1' } }));
    expect(errorsOf(check(), 'versions').map((e) => e.message)).toEqual([expect.stringContaining('versión exacta')]);
  });

  it('links: roto en markdown e img, ignora externos, anclas, código y docs/ai', () => {
    writeCleanRepo();
    write(
      'docs/a.md',
      [
        '[ok](operacion.md#x) [roto](nada.md) ![img](img/no.png)',
        '<img src="../README.md"> <img src="faltan.png" srcset="a.png 1x, ../README.md 2x">',
        '`[codigo](no-existe.md)`',
        '```markdown',
        '[bloque](tampoco.md)',
        '```',
        '[roto2](despues.md)',
        '',
      ].join('\n'),
    );
    write('docs/ai/x.md', '[roto](no.md)\n');
    const e = errorsOf(check(), 'links').map((x): [string, number | null, string | undefined] => [x.file, x.line, /`([^`]+)`/.exec(x.message)?.[1]]);
    expect(e).toEqual([
      ['docs/a.md', 1, 'nada.md'],
      ['docs/a.md', 1, 'img/no.png'],
      ['docs/a.md', 7, 'despues.md'],
      ['docs/a.md', 2, 'faltan.png'],
      ['docs/a.md', 2, 'a.png'],
    ]);
  });

  it('formato: texto legible y exit 1 con errores; JSON con la forma del contrato', () => {
    writeCleanRepo();
    write('docs/a.md', '[roto](nada.md)\n');
    const text = run();
    expect(text.code).toBe(1);
    expect(text.out).toContain('[links] docs/a.md:1:');
    expect(text.out).toContain('FALLA');
    const json = check();
    expect(Object.keys(json).sort()).toEqual(['code', 'errors', 'warnings']);
    expect(json.errors[0]).toEqual({ check: 'links', file: 'docs/a.md', line: 1, message: expect.any(String) as string });
  });
});

describe('docs-check: stale-assets', () => {
  function git(env: Record<string, string>, ...args: string[]) {
    execFileSync('git', ['-C', root, '-c', 'user.email=t@t', '-c', 'user.name=t', ...args], {
      stdio: 'ignore',
      env: { ...process.env, ...env },
    });
  }

  it('captura anterior al último cambio de UI es advertencia; una al día no', () => {
    writeCleanRepo();
    git({}, 'init', '-q');
    write('.github/assets/vieja.png', 'a');
    git({}, 'add', '-A');
    git({ GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z', GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z' }, 'commit', '-qm', 'base');
    write('src/features/p.tsx', 'export {};\n');
    git({}, 'add', '-A');
    git({ GIT_COMMITTER_DATE: '2026-06-01T00:00:00Z', GIT_AUTHOR_DATE: '2026-06-01T00:00:00Z' }, 'commit', '-qm', 'ui');
    write('.github/assets/nueva.gif', 'b');
    git({}, 'add', '-A');
    git({ GIT_COMMITTER_DATE: '2026-06-02T00:00:00Z', GIT_AUTHOR_DATE: '2026-06-02T00:00:00Z' }, 'commit', '-qm', 'captura');

    const r = check();
    expect(r.errors).toEqual([]);
    expect(r.code).toBe(0);
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toMatchObject({ check: 'stale-assets', file: '.github/assets/vieja.png', line: null });
    expect(r.warnings[0]?.message).toContain('2026-01-01');
  });

  it('si --root no es un repo git se saltea', () => {
    writeCleanRepo();
    write('.github/assets/vieja.png', 'a');
    expect(check().warnings).toEqual([]);
  });
});
