import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const GATE = resolve(__dirname, '../../scripts/docs-sync-gate.sh');

const ALLOWLIST = ['# comentario', '', 'README.md', 'docs/estado.md', 'src/*/README.md'].join('\n');

// docs-check falso: devuelve tantos errores como diga DOCS_CHECK_ERRORS.
const FAKE_CHECK = `
const n = Number(process.env.DOCS_CHECK_ERRORS ?? 0);
const errors = Array.from({ length: n }, (_, i) => ({ check: 'links', file: 'README.md', line: i, message: 'roto' }));
console.log(JSON.stringify({ errors, warnings: [] }));
process.exit(n > 0 ? 1 : 0);
`;

let root: string;
let findings: string;

function write(rel: string, content: string) {
  const path = join(root, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function git(...args: string[]) {
  execFileSync('git', ['-C', root, ...args], { stdio: 'ignore' });
}

function gate(env: Record<string, string> = {}) {
  const r = spawnSync('sh', [GATE, '--root', root, '--base', 'HEAD', '--findings', findings], {
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
  return { code: r.status, out: r.stdout };
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'docs-sync-gate-'));
  write('.claude/skills/gantt-chart-docs-sync/allowlist.txt', ALLOWLIST);
  write('scripts/docs-check.mjs', FAKE_CHECK);
  write('README.md', 'v1\n');
  write('AGENTS.md', 'reglas\n');
  write('src/ui/README.md', 'ui\n');
  git('init', '-q');
  git('-c', 'user.email=t@t', '-c', 'user.name=t', 'add', '-A');
  git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'base');
  findings = join(root, '..', `${root.split('/').pop()}-findings.json`);
  writeFileSync(findings, JSON.stringify({ needsHuman: [] }));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  rmSync(findings, { force: true });
});

describe('docs-sync-gate', () => {
  it('pasa con cambios solo en rutas permitidas, incluidas las nuevas y los globs', () => {
    write('README.md', 'v2\n');
    write('src/ui/README.md', 'ui v2\n');
    write('docs/estado.md', 'nuevo\n');
    const r = gate();
    expect(r.out).toContain('GATE: pasa');
    expect(r.code).toBe(0);
  });

  it('no pasa si toca un archivo fuera del allowlist', () => {
    write('README.md', 'v2\n');
    write('AGENTS.md', 'reglas cambiadas\n');
    const r = gate();
    expect(r.out).toContain('FALLA allowlist: rutas fuera del allowlist: AGENTS.md');
    expect(r.code).toBe(1);
  });

  it('no pasa si aparece un archivo nuevo fuera del allowlist', () => {
    write('src/ui/Nuevo.tsx', 'export {};\n');
    const r = gate();
    expect(r.out).toContain('src/ui/Nuevo.tsx');
    expect(r.code).toBe(1);
  });

  it('no pasa si docs-check reporta errores', () => {
    write('README.md', 'v2\n');
    const r = gate({ DOCS_CHECK_ERRORS: '2' });
    expect(r.out).toContain('FALLA docs-check: 2 errores');
    expect(r.code).toBe(1);
  });

  it('no pasa si falta docs-check', () => {
    rmSync(join(root, 'scripts/docs-check.mjs'));
    git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qam', 'sin check');
    const r = gate();
    expect(r.out).toContain('FALLA docs-check: no existe');
    expect(r.code).toBe(1);
  });

  it('no pasa si hay hallazgos needs-human', () => {
    writeFileSync(findings, JSON.stringify({ needsHuman: [{ file: 'AGENTS.md', message: 'desfasado' }] }));
    const r = gate();
    expect(r.out).toContain('FALLA needs-human: 1 hallazgos');
    expect(r.code).toBe(1);
  });

  it('no pasa si findings.json es inválido', () => {
    writeFileSync(findings, '{ no es json');
    const r = gate();
    expect(r.out).toContain('FALLA needs-human');
    expect(r.code).toBe(1);
  });

  it('sale con 2 si faltan argumentos', () => {
    const r = spawnSync('sh', [GATE, '--root', root], { encoding: 'utf8' });
    expect(r.status).toBe(2);
  });
});
