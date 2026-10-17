import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const SCRIPT = resolve(__dirname, "../../scripts/repo-cleanup.mjs");

// gh falso: responde con el estado de $GH_FAKE y anota cada merge en $GH_FAKE.log.
const FAKE_GH = `#!/usr/bin/env node
const fs = require('fs');
const file = process.env.GH_FAKE;
const state = JSON.parse(fs.readFileSync(file, 'utf8'));
const args = process.argv.slice(2);
if (state.fail) { console.error('gh: sin autenticación'); process.exit(1); }
const flag = (n) => args[args.indexOf(n) + 1];
if (args[0] === 'pr' && args[1] === 'list') {
  console.log(JSON.stringify(flag('--state') === 'open' ? state.open : state.all));
} else if (args[0] === 'pr' && args[1] === 'merge') {
  fs.appendFileSync(file + '.log', 'merge ' + args[2] + ' ' + args.slice(3).join(' ') + '\\n');
} else if (args[0] === 'run' && args[1] === 'list') {
  console.log(JSON.stringify(state.runs));
} else { console.error('gh falso: ' + args.join(' ')); process.exit(1); }
`;

type Pr = Record<string, unknown>;
interface GhState {
  open: Pr[];
  all: Pr[];
  runs: Pr[];
  fail?: boolean;
}

let tmp: string;
let origin: string;
let root: string;
let ghFile: string;
let bin: string;

function sh(cwd: string, ...args: string[]): string {
  return execFileSync(
    "git",
    ["-C", cwd, "-c", "user.email=t@t", "-c", "user.name=t", ...args],
    {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    },
  ).trim();
}
const git = (...args: string[]) => sh(root, ...args);

function commit(
  cwd: string,
  file: string,
  content: string,
  message = file,
): string {
  writeFileSync(join(cwd, file), content);
  sh(cwd, "add", "-A");
  sh(cwd, "commit", "-qm", message);
  return sh(cwd, "rev-parse", "HEAD");
}

/** Crea una rama con un commit propio, la pushea y vuelve a main. Devuelve la punta. */
function pushedBranch(name: string): string {
  git("checkout", "-q", "-b", name);
  const sha = commit(root, `${name.replace(/\W/g, "_")}.txt`, name);
  git("push", "-q", "origin", name);
  git("checkout", "-q", "main");
  return sha;
}

/** Mergea `name` en origin/main (merge commit, como GitHub) y devuelve la punta de la rama. */
function mergeOnOrigin(name: string): string {
  const sha = git("rev-parse", name);
  git("merge", "-q", "--no-ff", "-m", `merge ${name}`, name);
  git("push", "-q", "origin", "main");
  return sha;
}

function worktree(name: string, ref: string, ...extra: string[]): string {
  const path = join(root, ".claude", "worktrees", name);
  git("worktree", "add", "-q", ...extra, path, ref);
  return path;
}

function gh(state: Partial<GhState>) {
  writeFileSync(
    ghFile,
    JSON.stringify({ open: [], all: [], runs: [], ...state }),
  );
}

function ghLog(): string {
  return existsSync(`${ghFile}.log`)
    ? readFileSync(`${ghFile}.log`, "utf8")
    : "";
}

function cleanup(...extra: string[]) {
  const args = extra.includes("--quiet-hours")
    ? extra
    : [...extra, "--quiet-hours", "0"];
  const r = spawnSync("node", [SCRIPT, "--root", root, ...args], {
    encoding: "utf8",
    cwd: tmp,
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      GH_FAKE: ghFile,
    },
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

function line(out: string, re: RegExp): string | undefined {
  return out.split("\n").find((l) => re.test(l));
}

function readyPr(n: number, branch: string, oid: string, over: Pr = {}): Pr {
  return {
    number: n,
    headRefName: branch,
    headRefOid: oid,
    baseRefName: "main",
    isDraft: false,
    labels: [],
    mergeStateStatus: "CLEAN",
    statusCheckRollup: [
      { __typename: "CheckRun", status: "COMPLETED", conclusion: "SUCCESS" },
    ],
    updatedAt: "2026-01-01T00:00:00Z",
    ...over,
  };
}

function snapshot(): string {
  return [
    git("for-each-ref", "--format=%(refname) %(objectname)")
      .split("\n")
      .filter((l) => !l.startsWith("refs/remotes/origin/HEAD "))
      .join("\n"),
    sh(origin, "for-each-ref", "--format=%(refname) %(objectname)"),
    git("worktree", "list", "--porcelain"),
  ].join("\n---\n");
}

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), "repo-cleanup-"));
  origin = join(tmp, "origin.git");
  root = join(tmp, "repo");
  bin = join(tmp, "bin");
  ghFile = join(tmp, "gh.json");
  mkdirSync(bin);
  writeFileSync(join(bin, "gh"), FAKE_GH);
  chmodSync(join(bin, "gh"), 0o755);
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", origin]);
  execFileSync("git", ["init", "-q", "-b", "main", root]);
  git("remote", "add", "origin", origin);
  writeFileSync(join(root, ".gitignore"), ".claude/worktrees/\n");
  commit(root, "README.md", "v1\n", "base");
  git("push", "-q", "-u", "origin", "main");
  gh({});
});

afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
});

describe("repo-cleanup: uso", () => {
  it("sale con 2 sin --root, con flags desconocidos o fuera de un repo", () => {
    expect(spawnSync("node", [SCRIPT], { encoding: "utf8" }).status).toBe(2);
    expect(cleanup("--borrar-todo").code).toBe(2);
    expect(
      spawnSync("node", [SCRIPT, "--root", bin], { encoding: "utf8" }).status,
    ).toBe(2);
  });

  it("un repo ya limpio sale con 0", () => {
    gh({
      runs: [
        {
          status: "completed",
          conclusion: "success",
          headSha: git("rev-parse", "HEAD"),
        },
      ],
    });
    const r = cleanup("--apply");
    expect(r.out).toMatch(/^CLEANUP: limpio \(main @ [0-9a-f]{7}; 0 PRs/m);
    expect(r.code).toBe(0);
  });
});

describe("repo-cleanup: dry-run", () => {
  it("planifica sin cambiar nada", () => {
    const merged = pushedBranch("feat/a");
    mergeOnOrigin("feat/a");
    worktree("wt-a", merged, "--detach");
    git("reset", "-q", "--hard", "HEAD~1"); // main local atrás de origin/main (el commit de la rama + el merge)
    const before = snapshot();

    const r = cleanup();
    expect(r.out).toMatch(/^DO +\[remote\] origin\/feat\/a: borrar/m);
    expect(r.out).toMatch(
      /^DO +\[worktrees\] \.claude\/worktrees\/wt-a: borrar/m,
    );
    expect(r.out).toMatch(/^DO +\[local\] feat\/a: borrar/m);
    expect(r.out).toMatch(/^DO +\[main\] main: fast-forward 2 commits/m);
    expect(r.out).toMatch(/^CLEANUP: limpio \(dry-run, /m);
    expect(snapshot()).toBe(before);
    expect(ghLog()).toBe("");
  });
});

describe("repo-cleanup: PRs", () => {
  it("mergea un PR listo con merge commit y después borra su rama remota", () => {
    const oid = pushedBranch("feat/lista");
    gh({
      open: [readyPr(5, "feat/lista", oid)],
      all: [
        {
          number: 5,
          headRefName: "feat/lista",
          headRefOid: oid,
          state: "OPEN",
        },
      ],
    });
    const r = cleanup("--apply");
    expect(ghLog()).toBe("merge 5 --merge\n");
    expect(r.out).toMatch(/^DONE +\[prs\] PR #5: mergear feat\/lista/m);
    // El gh falso no mergea de verdad: la rama se borra porque su punta es la del PR mergeado.
    expect(r.out).toMatch(/^DONE +\[remote\] origin\/feat\/lista: borrar/m);
    expect(sh(origin, "branch", "--list", "feat/lista")).toBe("");
  });

  it.each([
    ["borrador", { isDraft: true, mergeStateStatus: "DRAFT" }, /borrador/],
    [
      "CI en rojo",
      {
        mergeStateStatus: "UNSTABLE",
        statusCheckRollup: [{ status: "COMPLETED", conclusion: "FAILURE" }],
      },
      /CI en rojo/,
    ],
    [
      "CI en curso",
      {
        mergeStateStatus: "UNSTABLE",
        statusCheckRollup: [{ status: "IN_PROGRESS", conclusion: "" }],
      },
      /CI en curso/,
    ],
    [
      "status pendiente",
      {
        statusCheckRollup: [{ __typename: "StatusContext", state: "PENDING" }],
      },
      /CI en curso/,
    ],
    ["sin checks", { statusCheckRollup: [] }, /sin checks de CI/],
    ["conflictos", { mergeStateStatus: "DIRTY" }, /conflictos con main/],
    ["otra base", { baseRefName: "release" }, /base release/],
    [
      "en espera",
      { labels: [{ name: "cleanup:hold" }] },
      /etiqueta cleanup:hold/,
    ],
  ])("no mergea un PR %s y lo reporta", (_name, over, reason) => {
    const oid = pushedBranch("feat/x");
    gh({ open: [readyPr(7, "feat/x", oid, over)] });
    const r = cleanup("--apply");
    expect(ghLog()).toBe("");
    expect(line(r.out, /PR #7/)).toMatch(/^HUMAN .*no se mergea: /);
    expect(line(r.out, /PR #7/)).toMatch(reason);
    expect(r.code).toBe(1);
    expect(sh(origin, "branch", "--list", "feat/x")).not.toBe("");
  });

  it("no mergea un PR con commits recientes", () => {
    const oid = pushedBranch("feat/nueva");
    gh({ open: [readyPr(3, "feat/nueva", oid)] });
    const r = cleanup("--apply", "--quiet-hours", "2");
    expect(ghLog()).toBe("");
    expect(line(r.out, /PR #3/)).toMatch(/último commit hace \d+ min/);
  });

  it("no mergea un PR cuyo worktree tiene cambios sin commitear", () => {
    const oid = pushedBranch("feat/wip");
    const wt = worktree("wip", "feat/wip");
    writeFileSync(join(wt, "borrador.txt"), "sin commitear");
    gh({ open: [readyPr(4, "feat/wip", oid)] });
    const r = cleanup("--apply");
    expect(ghLog()).toBe("");
    expect(line(r.out, /PR #4/)).toMatch(
      /su worktree tiene cambios sin commitear/,
    );
    expect(existsSync(wt)).toBe(true);
  });

  it("deja el PR de docs-sync a su skill, salvo que pida revisión", () => {
    const oid = pushedBranch("docs-sync");
    gh({ open: [readyPr(9, "docs-sync", oid)] });
    expect(line(cleanup("--apply").out, /PR #9/)).toMatch(
      /^SKIP .*lo maneja \/gantt-chart-docs-sync/,
    );
    gh({
      open: [
        readyPr(9, "docs-sync", oid, {
          labels: [{ name: "docs-sync:needs-human" }],
        }),
      ],
    });
    expect(line(cleanup("--apply").out, /PR #9/)).toMatch(
      /^HUMAN .*necesita revisión/,
    );
    expect(ghLog()).toBe("");
  });

  it("si gh falla lo reporta y no borra ramas remotas", () => {
    pushedBranch("feat/a");
    mergeOnOrigin("feat/a");
    gh({ fail: true });
    const r = cleanup("--apply");
    expect(r.out).toMatch(/^HUMAN \[prs\] gh: no se pudieron leer los PRs/m);
    expect(r.out).toMatch(
      /^SKIP +\[remote\] origin\/feat\/a: mergeada, pero sin datos de GitHub/m,
    );
    expect(sh(origin, "branch", "--list", "feat/a")).not.toBe("");
  });
});

describe("repo-cleanup: ramas", () => {
  it("borra la rama remota de un PR squash-mergeado (punta = la del PR)", () => {
    const oid = pushedBranch("feat/squash");
    gh({
      all: [
        {
          number: 2,
          headRefName: "feat/squash",
          headRefOid: oid,
          state: "MERGED",
        },
      ],
    });
    const r = cleanup("--apply");
    expect(r.out).toMatch(/^DONE +\[remote\] origin\/feat\/squash: borrar/m);
    expect(r.out).toMatch(/^DONE +\[local\] feat\/squash: borrar/m);
    expect(sh(origin, "branch", "--list", "feat/squash")).toBe("");
  });

  it("reporta y conserva las ramas sin mergear", () => {
    pushedBranch("feat/sin-pr");
    const closed = pushedBranch("feat/cerrada");
    git("checkout", "-q", "-b", "solo-local");
    commit(root, "local.txt", "x");
    git("checkout", "-q", "main");
    gh({
      all: [
        {
          number: 6,
          headRefName: "feat/cerrada",
          headRefOid: closed,
          state: "CLOSED",
        },
      ],
    });
    const r = cleanup("--apply");
    expect(r.out).toMatch(
      /^HUMAN \[remote\] origin\/feat\/sin-pr: sin mergear y sin PR/m,
    );
    expect(r.out).toMatch(
      /^HUMAN \[remote\] origin\/feat\/cerrada: sin mergear \(PR #6 cerrado\)/m,
    );
    expect(r.out).toMatch(
      /^HUMAN \[local\] solo-local: rama local sin mergear/m,
    );
    expect(git("branch", "--list", "solo-local")).not.toBe("");
    expect(sh(origin, "branch", "--list", "feat/sin-pr")).not.toBe("");
  });

  it("conserva una rama local con upstream borrado que tiene commits propios", () => {
    pushedBranch("feat/gone");
    git("checkout", "-q", "feat/gone");
    commit(root, "extra.txt", "sin pushear");
    git("checkout", "-q", "main");
    git("push", "-q", "origin", "--delete", "feat/gone");
    const r = cleanup("--apply");
    expect(r.out).toMatch(
      /^HUMAN \[local\] feat\/gone: rama local sin mergear/m,
    );
    expect(git("branch", "--list", "feat/gone")).not.toBe("");
  });

  it("nunca borra main", () => {
    const r = cleanup("--apply");
    expect(r.out).not.toMatch(/origin\/main|\[local\] main/);
    expect(sh(origin, "branch", "--list", "main")).not.toBe("");
  });
});

describe("repo-cleanup: worktrees", () => {
  it("borra un worktree limpio y mergeado, y después su rama local", () => {
    pushedBranch("feat/hecha");
    mergeOnOrigin("feat/hecha");
    const wt = worktree("hecha", "feat/hecha");
    const r = cleanup("--apply");
    expect(r.out).toMatch(
      /^DONE +\[worktrees\] \.claude\/worktrees\/hecha: borrar \(feat\/hecha, limpio y mergeado\)/m,
    );
    expect(r.out).toMatch(/^DONE +\[local\] feat\/hecha: borrar/m);
    expect(existsSync(wt)).toBe(false);
  });

  it("conserva y reporta los worktrees sucios o con commits sin mergear", () => {
    const sucio = worktree("sucio", "main", "--detach");
    writeFileSync(join(sucio, "nuevo.txt"), "x");
    const propio = worktree("propio", "HEAD", "-b", "feat/propia");
    commit(propio, "p.txt", "p");
    const r = cleanup("--apply");
    expect(r.out).toMatch(
      /^HUMAN \[worktrees\] \.claude\/worktrees\/sucio: detached [0-9a-f]{7}: cambios sin commitear/m,
    );
    expect(r.out).toMatch(
      /^HUMAN \[worktrees\] \.claude\/worktrees\/propio: feat\/propia: commits sin mergear/m,
    );
    expect(existsSync(sucio)).toBe(true);
    expect(existsSync(propio)).toBe(true);
  });

  it("conserva los worktrees bloqueados, con PR abierto o con actividad reciente", () => {
    const bloqueado = worktree("bloqueado", "main", "--detach");
    git("worktree", "lock", bloqueado);
    const oid = pushedBranch("feat/abierta");
    const abierto = worktree("abierto", "feat/abierta");
    gh({ open: [readyPr(1, "feat/abierta", oid, { isDraft: true })] });
    let r = cleanup("--apply");
    expect(r.out).toMatch(
      /^SKIP +\[worktrees\] \.claude\/worktrees\/bloqueado: bloqueado/m,
    );
    expect(r.out).toMatch(
      /^SKIP +\[worktrees\] \.claude\/worktrees\/abierto: feat\/abierta tiene un PR abierto/m,
    );
    expect(existsSync(bloqueado) && existsSync(abierto)).toBe(true);

    const reciente = worktree("reciente", "main", "--detach");
    r = cleanup("--apply", "--quiet-hours", "2");
    expect(r.out).toMatch(
      /^SKIP +\[worktrees\] \.claude\/worktrees\/reciente: detached [0-9a-f]{7}: actividad hace \d+ min/m,
    );
    expect(existsSync(reciente)).toBe(true);
  });

  it("no toca worktrees fuera de .claude/worktrees ni el checkout principal", () => {
    const afuera = join(tmp, "afuera");
    git("worktree", "add", "-q", "--detach", afuera, "main");
    const r = cleanup("--apply");
    expect(r.out).not.toMatch(/afuera/);
    expect(existsSync(afuera)).toBe(true);
  });
});

describe("repo-cleanup: main y CI", () => {
  it("hace fast-forward de main si el checkout está limpio y en main", () => {
    const tip = pushedBranch("feat/a");
    mergeOnOrigin("feat/a");
    git("reset", "-q", "--hard", "HEAD~1");
    const r = cleanup("--apply");
    expect(r.out).toMatch(/^DONE +\[main\] main: fast-forward 2 commits/m);
    expect(git("rev-parse", "main")).toBe(sh(origin, "rev-parse", "main"));
    expect(git("merge-base", "--is-ancestor", tip, "main")).toBe("");
  });

  it("no actualiza main con el checkout sucio", () => {
    pushedBranch("feat/a");
    mergeOnOrigin("feat/a");
    git("reset", "-q", "--hard", "HEAD~1");
    writeFileSync(join(root, "README.md"), "cambio local\n");
    const before = git("rev-parse", "main");
    const r = cleanup("--apply");
    expect(r.out).toMatch(
      /^HUMAN \[main\] main: checkout principal con cambios: no se actualiza/m,
    );
    expect(git("rev-parse", "main")).toBe(before);
  });

  it("con el checkout en otra rama lo reporta y mueve igual la rama main", () => {
    pushedBranch("feat/a");
    mergeOnOrigin("feat/a");
    git("reset", "-q", "--hard", "HEAD~1");
    git("checkout", "-q", "-b", "trabajo");
    commit(root, "trabajo.txt", "t");
    const r = cleanup("--apply");
    expect(r.out).toMatch(
      /^HUMAN \[main\] checkout principal: está en trabajo, no en main/m,
    );
    expect(r.out).toMatch(/^DONE +\[main\] main: mover main 2 commits/m);
    expect(git("rev-parse", "main")).toBe(sh(origin, "rev-parse", "main"));
  });

  it("reporta main local divergido sin tocarlo", () => {
    git("checkout", "-q", "-b", "tmp");
    git("checkout", "-q", "main");
    commit(root, "local.txt", "solo local");
    const before = git("rev-parse", "main");
    const r = cleanup("--apply");
    expect(r.out).toMatch(
      /^HUMAN \[main\] main: main local tiene commits que no están en origin\/main/m,
    );
    expect(git("rev-parse", "main")).toBe(before);
  });

  it("reporta el CI de main en rojo, e ignora el de un commit viejo", () => {
    const head = git("rev-parse", "origin/main");
    gh({
      runs: [{ status: "completed", conclusion: "failure", headSha: head }],
    });
    let r = cleanup("--apply");
    expect(r.out).toMatch(
      /^HUMAN \[ci\] main: CI de [0-9a-f]{7} en rojo \(failure\)/m,
    );
    expect(r.code).toBe(1);
    gh({
      runs: [
        { status: "completed", conclusion: "failure", headSha: "0".repeat(40) },
      ],
    });
    r = cleanup("--apply");
    expect(r.out).toMatch(
      /^SKIP +\[ci\] main: el CI de [0-9a-f]{7} todavía no corrió/m,
    );
    expect(r.code).toBe(0);
  });
});

describe("repo-cleanup: --json", () => {
  it("devuelve los ítems y el resumen", () => {
    pushedBranch("feat/a");
    mergeOnOrigin("feat/a");
    const r = cleanup("--json");
    const out = JSON.parse(r.out) as { summary: unknown; items: unknown[] };
    expect(out.summary).toMatchObject({
      deletedRemote: 1,
      deletedLocal: 1,
      human: 0,
    });
    expect(out.items).toContainEqual(
      expect.objectContaining({
        step: "remote",
        status: "plan",
        target: "origin/feat/a",
      }),
    );
  });
});
