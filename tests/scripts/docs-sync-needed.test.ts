import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT = resolve(__dirname, '../../scripts/docs-sync-needed.sh');

const ALLOWLIST = ['# comentario', '', 'README.md', 'docs/estado.md', 'docs/.sync-state.json', 'src/*/README.md'].join(
  '\n',
);

let root: string;

function write(rel: string, content: string) {
  const path = join(root, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function git(...args: string[]): string {
  return execFileSync('git', ['-C', root, '-c', 'user.email=t@t', '-c', 'user.name=t', ...args], {
    encoding: 'utf8',
  }).trim();
}

function commit(message: string): string {
  git('add', '-A');
  git('commit', '-qm', message);
  return git('rev-parse', 'HEAD');
}

/** Registra `sha` como última sincronización, como lo hace el PR de docs-sync. */
function markSynced(sha: string) {
  write('docs/.sync-state.json', JSON.stringify({ lastSyncedCommit: sha, date: '2026-10-17' }));
  commit('docs: sincronización');
}

function needed(...extra: string[]) {
  const r = spawnSync('sh', [SCRIPT, '--root', root, '--ref', 'main', ...extra], { encoding: 'utf8' });
  return { code: r.status, out: r.stdout.trim() };
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'docs-sync-needed-'));
  git('init', '-q', '-b', 'main');
  write('.claude/skills/gantt-chart-docs-sync/allowlist.txt', ALLOWLIST);
  write('README.md', 'v1\n');
  write('src/app.ts', 'export {};\n');
  commit('base');
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('docs-sync-needed', () => {
  it('hace falta si nunca se sincronizó', () => {
    const r = needed();
    expect(r.out).toMatch(/^NEEDED sin docs\/\.sync-state\.json/);
    expect(r.code).toBe(0);
  });

  it('no hace falta si desde la última sincronización no cambió nada', () => {
    markSynced(git('rev-parse', 'HEAD'));
    const r = needed();
    expect(r.out).toMatch(/^SKIP /);
    expect(r.code).toBe(0);
  });

  it('no hace falta si solo cambiaron rutas de la documentación (incluido el propio PR de sync)', () => {
    markSynced(git('rev-parse', 'HEAD'));
    write('README.md', 'v2\n');
    write('src/ui/README.md', 'ui\n');
    commit('docs a mano');
    expect(needed().out).toMatch(/^SKIP sin cambios fuera del allowlist .* \(2 commits/);
  });

  it('hace falta si cambió código', () => {
    markSynced(git('rev-parse', 'HEAD'));
    write('src/app.ts', 'export const x = 1;\n');
    commit('feat');
    const r = needed();
    expect(r.out).toMatch(/^NEEDED 1 archivos fuera del allowlist .* \(por ejemplo src\/app\.ts\)/);
  });

  it('hace falta si cambió un documento que el sincronizador no edita', () => {
    markSynced(git('rev-parse', 'HEAD'));
    write('AGENTS.md', 'reglas\n');
    commit('docs: reglas');
    expect(needed().out).toMatch(/^NEEDED 1 archivos fuera del allowlist .* \(por ejemplo AGENTS\.md\)/);
  });

  it('hace falta si el commit sincronizado no está en el historial', () => {
    markSynced('0123456789abcdef0123456789abcdef01234567');
    expect(needed().out).toMatch(/^NEEDED la última sincronización .* no está en el historial/);
  });

  it('lee del ref, no del working tree', () => {
    markSynced(git('rev-parse', 'HEAD'));
    write('src/app.ts', 'cambio sin commitear\n');
    expect(needed().out).toMatch(/^SKIP /);
  });

  it('sale con 2 si el ref no existe o faltan argumentos', () => {
    expect(needed('--ref', 'no-existe').code).toBe(2);
    expect(spawnSync('sh', [SCRIPT], { encoding: 'utf8' }).status).toBe(2);
  });
});
