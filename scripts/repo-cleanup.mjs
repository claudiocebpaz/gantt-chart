#!/usr/bin/env node
// Limpieza del repo (la consume /gantt-chart-repo-cleanup): deja GitHub y el checkout local en un main limpio.
//
//   node scripts/repo-cleanup.mjs --root <repo> [--apply] [--json] [--quiet-hours <n>]
//
// Por defecto es un dry-run: planifica y no cambia nada. Con --apply ejecuta. Determinístico, sin LLM: la
// decisión es de este script. Usa `git` y `gh` (autenticado, resuelto por PATH). Pasos, en orden:
//   1. prs        mergea (merge commit) los PRs abiertos listos: base main, no borrador, mergeStateStatus CLEAN,
//                 checks en verde, sin etiqueta de espera y sin actividad en las últimas --quiet-hours (2 por
//                 defecto). El PR de la rama docs-sync no se toca: lo maneja /gantt-chart-docs-sync.
//   2. remote     borra las ramas de origin ya mergeadas (punta en origin/main o igual a la de un PR mergeado).
//   3. worktrees  borra los worktrees de .claude/worktrees limpios, mergeados, sin PR abierto, sin lock y sin
//                 actividad reciente. Nunca el checkout principal ni el worktree desde el que se corre.
//   4. local      borra las ramas locales mergeadas que no están en ningún worktree.
//   5. main       pone main al día con origin/main (solo fast-forward, solo si el checkout está limpio).
//   6. ci         mira el CI del último commit de main.
// Nunca: push --force, worktree remove --force, stash, ni cerrar PRs. Ante la duda, reporta.
//
// Salida: una línea por ítem (`DONE`, `DO` en dry-run, `SKIP`, `HUMAN`) y una línea final `CLEANUP: …`.
// Con --json: `{ items: [{ step, status, target, message }], summary }`.
// Exit 0: nada para el humano. Exit 1: hay ítems HUMAN. Exit 2: uso incorrecto o no se pudo leer el repo.

import { execFileSync } from "node:child_process";
import { realpathSync, statSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const MAIN = "main";
const DOCS_SYNC_BRANCH = "docs-sync";
const HOLD_LABELS = new Set(["cleanup:hold", "docs-sync:needs-human"]);
const QUIET_HOURS_DEFAULT = 2;

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

function run(cmd, args, cwd) {
  try {
    const out = execFileSync(cmd, args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { ok: true, out: out.trim(), err: "" };
  } catch (e) {
    const err = String(e.stderr || e.message || e)
      .trim()
      .split("\n")[0];
    return { ok: false, out: String(e.stdout || "").trim(), err };
  }
}

function real(path) {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
}

function hoursSince(epochMs, now) {
  return (now - epochMs) / 3_600_000;
}

function ago(hours) {
  return hours < 1
    ? `${Math.max(0, Math.round(hours * 60))} min`
    : `${Math.round(hours * 10) / 10} h`;
}

function short(sha) {
  return sha ? sha.slice(0, 7) : "?";
}

/** `git worktree list --porcelain` → [{ path, head, branch, locked, prunable }]. */
function parseWorktrees(text) {
  const out = [];
  for (const block of text.split(/\n\s*\n/)) {
    const wt = {
      path: "",
      head: "",
      branch: null,
      locked: false,
      prunable: false,
    };
    for (const line of block.split("\n")) {
      if (line.startsWith("worktree "))
        wt.path = line.slice("worktree ".length);
      else if (line.startsWith("HEAD ")) wt.head = line.slice("HEAD ".length);
      else if (line.startsWith("branch "))
        wt.branch = line.slice("branch ".length).replace(/^refs\/heads\//, "");
      else if (line === "locked" || line.startsWith("locked "))
        wt.locked = true;
      else if (line === "prunable" || line.startsWith("prunable "))
        wt.prunable = true;
    }
    if (wt.path) out.push(wt);
  }
  return out;
}

/** Estado de los checks de un PR: 'ok' | 'pending' | 'failed' | 'none'. */
export function checksState(rollup) {
  if (!Array.isArray(rollup) || rollup.length === 0) return "none";
  let pending = false;
  for (const c of rollup) {
    if (
      c.__typename === "StatusContext" ||
      ("state" in c && !("status" in c))
    ) {
      const s = String(c.state || "").toUpperCase();
      if (s === "PENDING" || s === "EXPECTED") pending = true;
      else if (s !== "SUCCESS") return "failed";
      continue;
    }
    if (String(c.status || "").toUpperCase() !== "COMPLETED") {
      pending = true;
      continue;
    }
    const conclusion = String(c.conclusion || "").toUpperCase();
    if (!["SUCCESS", "SKIPPED", "NEUTRAL"].includes(conclusion))
      return "failed";
  }
  return pending ? "pending" : "ok";
}

const MERGE_STATE_REASON = {
  DIRTY: "conflictos con main",
  BEHIND: "atrás de main",
  BLOCKED: "bloqueado por las protecciones de la rama",
  DRAFT: "borrador",
  UNKNOWN: "GitHub todavía no calculó si se puede mergear",
};

// ---------------------------------------------------------------------------
// Limpieza
// ---------------------------------------------------------------------------

export function cleanup({
  root,
  apply = false,
  quietHours = QUIET_HOURS_DEFAULT,
  self = null,
  now = Date.now(),
}) {
  const items = [];
  const add = (step, status, target, message) =>
    items.push({ step, status, target, message });
  const done = apply ? "done" : "plan";
  const git = (...args) => run("git", ["-C", root, ...args]);
  const gh = (...args) => run("gh", args, root);
  const summary = {
    mergedPrs: 0,
    deletedRemote: 0,
    removedWorktrees: 0,
    deletedLocal: 0,
    human: 0,
    main: "",
  };

  const fetch = git("fetch", "origin", "--prune");
  if (!fetch.ok) {
    add("fetch", "human", "origin", `no se pudo hacer fetch: ${fetch.err}`);
    return finish();
  }

  // Lo que se lee de GitHub. Si gh falla, se sigue solo con lo que dice git (ancestros de origin/main).
  const openRes = gh(
    "pr",
    "list",
    "--state",
    "open",
    "--limit",
    "100",
    "--json",
    "number,headRefName,headRefOid,baseRefName,isDraft,labels,mergeStateStatus,statusCheckRollup,updatedAt",
  );
  const allRes = gh(
    "pr",
    "list",
    "--state",
    "all",
    "--limit",
    "300",
    "--json",
    "number,headRefName,headRefOid,state",
  );
  let openPrs = [];
  let allPrs = [];
  let ghOk = openRes.ok && allRes.ok;
  try {
    if (ghOk) {
      openPrs = JSON.parse(openRes.out || "[]");
      allPrs = JSON.parse(allRes.out || "[]");
    }
  } catch {
    ghOk = false;
  }
  if (!ghOk)
    add(
      "prs",
      "human",
      "gh",
      `no se pudieron leer los PRs: ${openRes.err || allRes.err || "JSON inválido"}`,
    );

  const mergedOids = new Set(
    allPrs.filter((p) => p.state === "MERGED").map((p) => p.headRefOid),
  );
  const openBranches = new Set(openPrs.map((p) => p.headRefName));
  // En ghOk === false no se sabe qué ramas tienen PR abierto: no se borra nada que dependa de eso.
  const isMerged = (sha) =>
    mergedOids.has(sha) ||
    git("merge-base", "--is-ancestor", sha, "origin/main").ok;

  let worktrees = parseWorktrees(git("worktree", "list", "--porcelain").out);
  const wtByBranch = new Map(
    worktrees.filter((w) => w.branch).map((w) => [w.branch, w]),
  );
  const dirty = (path) => {
    const s = run("git", ["-C", path, "status", "--porcelain"]);
    return !s.ok || s.out !== "";
  };

  // 1. PRs abiertos -----------------------------------------------------------------------------
  let mergedNow = 0;
  for (const pr of openPrs) {
    const target = `PR #${pr.number}`;
    const labels = (pr.labels || []).map((l) => l.name);
    if (pr.headRefName === DOCS_SYNC_BRANCH) {
      if (labels.includes("docs-sync:needs-human"))
        add("prs", "human", target, "el PR de docs-sync necesita revisión");
      else add("prs", "skip", target, "lo maneja /gantt-chart-docs-sync");
      continue;
    }
    const reasons = [];
    if (pr.baseRefName !== MAIN) reasons.push(`base ${pr.baseRefName}`);
    if (pr.isDraft) reasons.push("borrador");
    for (const l of labels)
      if (HOLD_LABELS.has(l)) reasons.push(`etiqueta ${l}`);
    const checks = checksState(pr.statusCheckRollup);
    if (checks === "none") reasons.push("sin checks de CI");
    else if (checks === "pending") reasons.push("CI en curso");
    else if (checks === "failed") reasons.push("CI en rojo");
    const ms = String(pr.mergeStateStatus || "").toUpperCase();
    if (
      ms !== "CLEAN" &&
      !(ms === "UNSTABLE" && checks !== "ok") &&
      !(ms === "DRAFT" && pr.isDraft)
    ) {
      reasons.push(MERGE_STATE_REASON[ms] || `estado de merge ${ms}`);
    }
    const wt = wtByBranch.get(pr.headRefName);
    if (wt && dirty(wt.path))
      reasons.push("su worktree tiene cambios sin commitear");
    const ct = git("log", "-1", "--format=%ct", pr.headRefOid);
    const last =
      ct.ok && ct.out
        ? Number(ct.out) * 1000
        : Date.parse(pr.updatedAt || "") || now;
    const h = hoursSince(last, now);
    if (h < quietHours) reasons.push(`último commit hace ${ago(h)}`);

    if (reasons.length) {
      add("prs", "human", target, `no se mergea: ${reasons.join(", ")}`);
      continue;
    }
    if (apply) {
      const m = gh("pr", "merge", String(pr.number), "--merge");
      if (!m.ok) {
        add("prs", "human", target, `falló el merge: ${m.err}`);
        continue;
      }
    }
    add("prs", done, target, `mergear ${pr.headRefName}`);
    mergedOids.add(pr.headRefOid);
    openBranches.delete(pr.headRefName);
    mergedNow++;
    summary.mergedPrs++;
  }
  if (apply && mergedNow > 0) git("fetch", "origin", "--prune");

  // 2. Ramas remotas ----------------------------------------------------------------------------
  const remotes = git(
    "for-each-ref",
    "--format=%(refname:strip=3) %(objectname)",
    "refs/remotes/origin",
  ).out;
  for (const line of remotes.split("\n").filter(Boolean)) {
    const [branch, sha] = line.split(" ");
    if (branch === "HEAD" || branch === MAIN) continue;
    const target = `origin/${branch}`;
    if (openBranches.has(branch)) continue; // ya reportada en el paso de PRs
    if (!isMerged(sha)) {
      const closed = allPrs.find(
        (p) => p.headRefName === branch && p.state === "CLOSED",
      );
      add(
        "remote",
        "human",
        target,
        closed
          ? `sin mergear (PR #${closed.number} cerrado)`
          : "sin mergear y sin PR",
      );
      continue;
    }
    if (!ghOk) {
      add(
        "remote",
        "skip",
        target,
        "mergeada, pero sin datos de GitHub no se borra",
      );
      continue;
    }
    if (apply) {
      const d = git("push", "origin", "--delete", branch);
      if (!d.ok) {
        add("remote", "human", target, `no se pudo borrar: ${d.err}`);
        continue;
      }
    }
    add("remote", done, target, "borrar (mergeada)");
    summary.deletedRemote++;
  }

  // 3. Worktrees --------------------------------------------------------------------------------
  const wtDir = real(join(root, ".claude", "worktrees")) + sep;
  const selfPath = self ? real(self) : null;
  const removed = new Set();
  for (const wt of worktrees) {
    const path = real(wt.path);
    if (!path.startsWith(wtDir) || path === selfPath) continue;
    const target = wt.path.slice(wt.path.indexOf(".claude/worktrees/"));
    const label = wt.branch ?? `detached ${short(wt.head)}`;
    if (wt.prunable) continue; // lo limpia `git worktree prune`
    if (wt.locked) {
      add("worktrees", "skip", target, "bloqueado (git worktree lock)");
      continue;
    }
    if (wt.branch && openBranches.has(wt.branch)) {
      add("worktrees", "skip", target, `${label} tiene un PR abierto`);
      continue;
    }
    // La actividad se mide antes de `git status`, que puede reescribir el index.
    const gitdir = run("git", [
      "-C",
      wt.path,
      "rev-parse",
      "--absolute-git-dir",
    ]).out;
    let lastActivity = 0;
    for (const f of ["HEAD", "index", join("logs", "HEAD")]) {
      try {
        lastActivity = Math.max(
          lastActivity,
          statSync(join(gitdir, f)).mtimeMs,
        );
      } catch {
        // no existe: no aporta
      }
    }
    const h = hoursSince(lastActivity, now);
    if (lastActivity && h < quietHours) {
      add("worktrees", "skip", target, `${label}: actividad hace ${ago(h)}`);
      continue;
    }
    if (dirty(wt.path)) {
      add("worktrees", "human", target, `${label}: cambios sin commitear`);
      continue;
    }
    if (!isMerged(wt.head)) {
      add("worktrees", "human", target, `${label}: commits sin mergear`);
      continue;
    }
    if (apply) {
      const r = git("worktree", "remove", wt.path);
      if (!r.ok) {
        add("worktrees", "human", target, `no se pudo borrar: ${r.err}`);
        continue;
      }
    }
    add("worktrees", done, target, `borrar (${label}, limpio y mergeado)`);
    removed.add(wt.path);
    summary.removedWorktrees++;
  }
  if (apply) git("worktree", "prune");
  worktrees = worktrees.filter((w) => !removed.has(w.path));

  // 4. Ramas locales ----------------------------------------------------------------------------
  const checkedOut = new Set(worktrees.map((w) => w.branch).filter(Boolean));
  const locals = git(
    "for-each-ref",
    "--format=%(refname:short) %(objectname)",
    "refs/heads",
  ).out;
  for (const line of locals.split("\n").filter(Boolean)) {
    const [branch, sha] = line.split(" ");
    if (branch === MAIN || checkedOut.has(branch)) continue;
    if (openBranches.has(branch)) continue;
    if (!isMerged(sha)) {
      add("local", "human", branch, "rama local sin mergear");
      continue;
    }
    if (apply) {
      const d = git("branch", "-D", branch);
      if (!d.ok) {
        add("local", "human", branch, `no se pudo borrar: ${d.err}`);
        continue;
      }
    }
    add("local", done, branch, "borrar (mergeada)");
    summary.deletedLocal++;
  }

  // 5. main local -------------------------------------------------------------------------------
  const originMain = git("rev-parse", "origin/main").out;
  const localMain = git(
    "rev-parse",
    "--verify",
    "-q",
    `refs/heads/${MAIN}`,
  ).out;
  const current = git("symbolic-ref", "--short", "-q", "HEAD").out;
  summary.main = short(originMain);
  if (current !== MAIN) {
    add(
      "main",
      "human",
      "checkout principal",
      `está en ${current || "detached HEAD"}, no en main`,
    );
  }
  if (!localMain) {
    add("main", "human", MAIN, "no existe la rama main local");
  } else if (localMain !== originMain) {
    const behind = git(
      "rev-list",
      "--count",
      `${localMain}..${originMain}`,
    ).out;
    if (!git("merge-base", "--is-ancestor", localMain, originMain).ok) {
      add(
        "main",
        "human",
        MAIN,
        "main local tiene commits que no están en origin/main",
      );
    } else if (current === MAIN) {
      if (dirty(root)) {
        add(
          "main",
          "human",
          MAIN,
          `checkout principal con cambios: no se actualiza (${behind} commits atrás)`,
        );
      } else {
        const r = apply
          ? git("merge", "--ff-only", "-q", "origin/main")
          : { ok: true };
        if (r.ok)
          add(
            "main",
            done,
            MAIN,
            `fast-forward ${behind} commits a ${short(originMain)}`,
          );
        else add("main", "human", MAIN, `falló el fast-forward: ${r.err}`);
      }
    } else if (checkedOut.has(MAIN)) {
      add(
        "main",
        "human",
        MAIN,
        `main está en otro worktree y quedó ${behind} commits atrás`,
      );
    } else {
      const r = apply ? git("branch", "-f", MAIN, "origin/main") : { ok: true };
      if (r.ok)
        add(
          "main",
          done,
          MAIN,
          `mover main ${behind} commits a ${short(originMain)}`,
        );
      else add("main", "human", MAIN, `no se pudo mover main: ${r.err}`);
    }
  }

  // 6. CI de main -------------------------------------------------------------------------------
  const ci = gh(
    "run",
    "list",
    "--branch",
    MAIN,
    "--limit",
    "1",
    "--json",
    "status,conclusion,headSha",
  );
  let runs;
  try {
    runs = ci.ok ? JSON.parse(ci.out || "[]") : null;
  } catch {
    runs = null;
  }
  if (!runs)
    add(
      "ci",
      "human",
      MAIN,
      `no se pudo leer el CI: ${ci.err || "JSON inválido"}`,
    );
  else if (runs.length === 0) add("ci", "skip", MAIN, "sin corridas de CI");
  else if (runs[0].headSha !== originMain)
    add("ci", "skip", MAIN, `el CI de ${short(originMain)} todavía no corrió`);
  else if (runs[0].status !== "completed")
    add("ci", "skip", MAIN, `CI de ${short(originMain)} en curso`);
  else if (runs[0].conclusion !== "success")
    add(
      "ci",
      "human",
      MAIN,
      `CI de ${short(originMain)} en rojo (${runs[0].conclusion})`,
    );

  return finish();

  function finish() {
    summary.human = items.filter((i) => i.status === "human").length;
    return { items, summary };
  }
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const TAG = { done: "DONE", plan: "DO", skip: "SKIP", human: "HUMAN" };

function format(item) {
  return `${TAG[item.status].padEnd(5)} [${item.step}] ${item.target}: ${item.message}`;
}

function closing({ summary }, apply) {
  const s = summary;
  const counts = `${s.mergedPrs} PRs, ${s.deletedRemote} ramas remotas, ${s.removedWorktrees} worktrees, ${s.deletedLocal} ramas locales`;
  const mode = apply ? "" : "dry-run, ";
  if (s.human > 0)
    return `CLEANUP: necesita revisión (${mode}${s.human} pendientes; ${counts})`;
  return `CLEANUP: limpio (${mode}main @ ${s.main}; ${counts})`;
}

function main(argv) {
  let root = null;
  let apply = false;
  let json = false;
  let quietHours = QUIET_HOURS_DEFAULT;
  let bad = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--apply") apply = true;
    else if (argv[i] === "--json") json = true;
    else if (argv[i] === "--root" && argv[i + 1]) root = resolve(argv[++i]);
    else if (
      argv[i] === "--quiet-hours" &&
      argv[i + 1] &&
      Number(argv[i + 1]) >= 0
    )
      quietHours = Number(argv[++i]);
    else bad = true;
  }
  if (bad || !root) {
    process.stderr.write(
      "Uso: node scripts/repo-cleanup.mjs --root <repo> [--apply] [--json] [--quiet-hours <n>]\n",
    );
    return 2;
  }
  if (!run("git", ["-C", root, "rev-parse", "--git-dir"]).ok) {
    process.stderr.write(`repo-cleanup: ${root} no es un repo git\n`);
    return 2;
  }
  const top = run("git", ["rev-parse", "--show-toplevel"], process.cwd());
  const result = cleanup({
    root,
    apply,
    quietHours,
    self: top.ok ? top.out : null,
  });
  if (json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  else {
    for (const item of result.items) process.stdout.write(`${format(item)}\n`);
    process.stdout.write(`${closing(result, apply)}\n`);
  }
  return result.summary.human > 0 ? 1 : 0;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exitCode = main(process.argv.slice(2));
}
