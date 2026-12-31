#!/usr/bin/env node
// Playbook drift: is this repository still on the playbook it was scaffolded from, and what would an upgrade change?
//
//   node scripts/playbook-drift.mjs                              local only: playbook-owned files edited or missing
//   node scripts/playbook-drift.mjs --playbook <stack adapter dir> compare with that playbook version too (adapters/stack/<stack> in a playbook checkout)
//   node scripts/playbook-drift.mjs --playbook <dir> --apply     take every safe upgrade, add new files, update .playbook.json
//   node scripts/playbook-drift.mjs --playbook <dir> --accept <path> [...]   after merging a conflict by hand
//   node scripts/playbook-drift.mjs --playbook <dir> --seed <path>           start an optional file from its template
//   node scripts/playbook-drift.mjs --playbook <dir> --merge <path>      write a conflict as a three-way merge with markers
//   add --json for a machine-readable report
//
// .playbook.json (written by the scaffold) records the playbook version, the profile and adapters (stack, CI, AI), the
// values the templates were filled in with, and for every copied file its mode and "base": the sha256 of the template
// as rendered when the repo adopted it. Its shape is the playbook's schemas/project.schema.json. A record without a
// profile or adapters (from playbook v1) gets the adapter's defaults the next time --apply or --accept runs.
//   sync  playbook-owned (guards, workflows, runbooks, AGENTS.md): drift is reported and upgrades are offered
//   An entry with "optIn" (in a files.json's "optInFiles") waits: it arrives with the first --apply after the project sets
//   that key in optIns. The files of the project's AI adapter (adapters.ai) come from adapters/ai/<id>/files.json.
//   seed  copied once, then the project's own (src/, config, ADR-0001, the risk register): never reported
// For a sync file: edited locally = repo sha differs from base; changed upstream = the new playbook's render differs
// from base. Neither: current. Upstream only: safe upgrade. Local only: kept. Both: a three-way merge against the base
// copy in .playbook/base/ (git merge-file): "merges cleanly" is applied by --apply; "conflict" needs a hand merge.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const sha = (text) => createHash("sha256").update(text).digest("hex");
// Profile blocks: lines between "{{#PROFILE lightweight standard}}" and "{{/PROFILE}}" (each on a line of its own) are kept
// only for the profiles named; the marker lines themselves are always dropped. No profile given means "standard".
export const renderProfiles = (text, profile = "standard") =>
  text.replace(/^[ \t]*(?:<!--\s*|#\s*|\/\/\s*)?\{\{#PROFILE ([a-z ]+)\}\}(?:\s*-->)?[ \t]*\n([\s\S]*?)^[ \t]*(?:<!--\s*|#\s*|\/\/\s*)?\{\{\/PROFILE\}\}(?:\s*-->)?[ \t]*\n/gm,
    (m, names, body) => (names.trim().split(/\s+/).includes(profile) ? body : ""));
// An AI adapter's templates also take the stack's deploy commands and check hosts, from the adapter.json of the playbook
// in hand, never the project's record. A line with {{DEPLOY-COMMAND}} or {{DEPLOY-WORDS}} (the same, as quoted words) is
// repeated for each command, or dropped if there is none; {{CHECK-HOSTS}} is the hosts, as a list.
const quoted = (list) => list.map((w) => JSON.stringify(w)).join(", ");
export const renderLimits = (text, limits) => text.split("\n").flatMap((line) => /\{\{DEPLOY-(COMMAND|WORDS)\}\}/.test(line)
  ? limits.deployCommands.map((c) => line.replaceAll("{{DEPLOY-COMMAND}}", c).replaceAll("{{DEPLOY-WORDS}}", quoted(c.split(" "))))
  : [line.replaceAll('"{{CHECK-HOSTS}}"', quoted(limits.checkHosts))]).join("\n");
export const render = (text, values) => renderProfiles(text, values.PROFILE).replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => (Object.hasOwn(values, k) ? values[k] : m));
// The values a project's templates render with: its recorded values, plus its profile.
export const valuesOf = (manifest) => ({ ...manifest.values, PROFILE: manifest.profile ?? "standard" });
// The files a project gets, from its record (.playbook.json): the stack's, then its AI adapter's. An entry with
// "profiles" is only for those profiles. One waiting for an opt-in key comes once the key is on; a file the project
// already took stays its own business while the key is off or excused, so it's never called retired.
export function filesFor(pb, record) {
  const on = (k) => record.optIns?.[k] !== undefined && record.optIns[k] !== false;
  return [...pb.files, ...aiFiles(pb, record.adapters?.ai ?? pb.defaults?.adapters?.ai)]
    .filter((f) => !f.profiles || f.profiles.includes(record.profile ?? "standard"))
    .filter((f) => !f.optIn || on(f.optIn) || Object.hasOwn(record.files ?? {}, f.dest));
}
// An AI adapter's files, with each src written from the stack's templates/ folder, so it renders like a shared template.
export function aiFiles(pb, id) {
  if (!id) return [];
  const known = pb.ai ?? [];
  if (!known.includes(id)) throw new Error(`adapters.ai is "${id}", which isn't an AI adapter in this playbook (${known.join(", ") || "it has no adapters/ai/ folder"}): correct it in .playbook.json`);
  const list = join(pb.dir, "../../ai", id, "files.json");
  return existsSync(list) ? listed(readJson(list)).map((f) => ({ ...f, ai: id, src: `../../../ai/${id}/templates/${f.src}` })) : [];
}
const listed = (json) => [...(json.files ?? []), ...(json.optInFiles ?? [])];
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));

// The playbook's file list: [{ src, dest, mode }] from <adapter>/files.json, its version, the adapter's defaults, and
// the opt-ins a new scaffold sets (an upgrade never sets one; the project does: core/process/playbook-versions.md, "Opt-ins and control files").
export function loadPlaybook(dir) {
  const files = listed(readJson(join(dir, "files.json"))), ai = join(dir, "../../ai");
  const version = readFileSync(join(dir, "VERSION"), "utf8").trim();
  const adapter = existsSync(join(dir, "adapter.json")) ? readJson(join(dir, "adapter.json")) : {};
  const known = existsSync(ai) ? readdirSync(ai, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort() : [];
  return { dir, version, files, ai: known, limits: adapter.agentLimits ?? { deployCommands: [], checkHosts: [] }, defaults: adapter.defaults ?? null, optIns: adapter.optIns ?? {} };
}

// Fill in what a v1 record lacks (profile, adapters) from the adapter's defaults, keeping the record's field order.
export function withDefaults(manifest, pb) {
  if (!pb?.defaults || (manifest.profile && manifest.adapters)) return manifest;
  const { playbook, scaffolded, ...rest } = manifest;
  return { playbook, ...(scaffolded ? { scaffolded } : {}), profile: manifest.profile ?? pb.defaults.profile, adapters: manifest.adapters ?? pb.defaults.adapters, ...rest };
}
// What the playbook's template for one file renders to, for these values at that version.
export const renderFrom = (pb, f, values) => {
  const text = readFileSync(join(pb.dir, "templates", f.src), "utf8");
  return render(f.ai ? renderLimits(text, pb.limits) : text, { ...values, PLAYBOOK_VERSION: pb.version });
};

// The base copy of a sync file: what the repo adopted, kept so an upgrade can be merged three ways.
const basePath = (repo, dest) => join(repo, ".playbook", "base", dest);
export function saveBase(repo, dest, text) { const p = basePath(repo, dest); stayInside(repo, p); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); }

// Three-way merge of the repo's file with the new template, from the base copy: { text, clean }, or null without one.
export function merge3(repo, dest, next) {
  const bp = basePath(repo, dest);
  if (!existsSync(bp)) return null;
  const tmp = mkdtempSync(join(tmpdir(), "drift-")), mine = join(tmp, "mine"), theirs = join(tmp, "theirs");
  writeFileSync(mine, readFileSync(join(repo, dest), "utf8")); writeFileSync(theirs, next);
  try {
    return { text: execFileSync("git", ["merge-file", "-p", "-L", "this repo", "-L", "base", "-L", "playbook", mine, bp, theirs], { encoding: "utf8" }), clean: true };
  } catch (e) {
    if (typeof e.status === "number" && e.status > 0 && e.stdout) return { text: e.stdout, clean: false };
    return null;   // git missing or failed: report a plain conflict
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

export function drift(repo, pb = null) {
  const manifest = readJson(join(repo, ".playbook.json"));
  const rows = [];
  const files = pb ? filesFor(pb, manifest) : [], values = valuesOf(manifest);
  const target = new Map(files.map((f) => [f.dest, f]));
  for (const [dest, rec] of Object.entries(manifest.files)) {
    if (rec.mode !== "sync") continue;
    const p = join(repo, dest), here = existsSync(p) ? sha(readFileSync(p, "utf8")) : null;
    const edited = here !== null && here !== rec.base;
    const f = target.get(dest);
    let status, next = null;
    if (here === null) status = pb && !f ? "missing (no longer in the playbook)" : "missing";
    else if (!pb) status = edited ? "edited" : "current";
    else if (!f) status = edited ? "edited (no longer in the playbook)" : "retired (no longer in the playbook)";
    else {
      const text = renderFrom(pb, f, values);
      next = sha(text);
      const upstream = next !== rec.base;
      status = !upstream ? (edited ? "edited" : "current") : !edited ? "upgrade" : here === next ? "same as upgrade" : merge3(repo, dest, text)?.clean ? "merges cleanly" : "conflict";
    }
    rows.push({ dest, status, next });
  }
  for (const f of files) {
    if (manifest.files[f.dest]) continue;
    rows.push({ dest: f.dest, status: existsSync(join(repo, f.dest)) ? "new upstream, path taken" : f.mode === "sync" ? "new" : "new seed (optional)", next: sha(renderFrom(pb, f, values)), mode: f.mode });
  }
  return { manifest, rows };
}

// Never write through a link that leaves the repository, or that points nowhere.
function stayInside(repo, path) {
  let p = path;
  while (!existsSync(p) && !lstatSync(p, { throwIfNoEntry: false })) p = dirname(p);
  if (!existsSync(p) || !(realpathSync(p) + sep).startsWith(realpathSync(repo) + sep)) throw new Error(`a link leaves the repository: ${path}`);
}

function write(repo, manifest) { writeFileSync(join(repo, ".playbook.json"), JSON.stringify(manifest, null, 2) + "\n"); }

export function apply(repo, pb) {
  const { manifest, rows } = drift(repo, pb);
  const byDest = new Map(filesFor(pb, manifest).map((f) => [f.dest, f])), done = [], refused = [], values = valuesOf(manifest);
  for (const r of rows) {
    const f = byDest.get(r.dest);
    if (!f) continue;
    const text = renderFrom(pb, f, values), p = join(repo, r.dest);
    if (["upgrade", "new", "missing", "merges cleanly"].includes(r.status)) {
      const body = r.status === "merges cleanly" ? merge3(repo, r.dest, text).text : text;
      // An agent's own limits can stop it writing its settings file: name the file, take the rest, and leave it pending.
      const bp = basePath(repo, r.dest);
      let was;   // the base copy before this write: undefined until it's been read, null if there was none
      try {
        stayInside(repo, p); stayInside(repo, bp);
        was = existsSync(bp) ? readFileSync(bp, "utf8") : null;
        if (f.mode === "sync") saveBase(repo, r.dest, text);
        mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, body);
      } catch (e) {
        try { if (was === null) rmSync(bp, { force: true }); else if (was !== undefined) writeFileSync(bp, was); } catch { /* the base folder is what can't be written */ }
        refused.push({ dest: r.dest, why: e.code ?? e.message }); continue;
      }
    } else if (r.status !== "same as upgrade") continue;
    else if (f.mode === "sync") {
      try { saveBase(repo, r.dest, text); } catch (e) { refused.push({ dest: r.dest, why: e.code ?? e.message }); continue; }
    }
    manifest.files[r.dest] = { src: f.src, mode: f.mode, base: sha(text) };
    done.push(r.dest);
  }
  finish(repo, pb, manifest, refused.map((r) => r.dest));
  return { done, refused };
}

export function accept(repo, pb, paths) {
  const manifest = readJson(join(repo, ".playbook.json"));
  for (const dest of paths) {
    const f = filesFor(pb, manifest).find((x) => x.dest === dest);
    if (!f) throw new Error(`${dest} isn't in playbook ${pb.version} for the ${manifest.profile ?? "standard"} profile`);
    const text = renderFrom(pb, f, valuesOf(manifest));
    manifest.files[dest] = { src: f.src, mode: f.mode, base: sha(text) };
    saveBase(repo, dest, text);
  }
  finish(repo, pb, manifest);
}

// Write a conflicted file as a three-way merge with markers, for a hand merge; then --accept it.
export function mergeInto(repo, pb, dest) {
  const manifest = readJson(join(repo, ".playbook.json")), f = filesFor(pb, manifest).find((x) => x.dest === dest);
  if (!f) throw new Error(`${dest} isn't in playbook ${pb.version}`);
  const m = merge3(repo, dest, renderFrom(pb, f, valuesOf(manifest)));
  if (!m) throw new Error(`no base copy for ${dest} (.playbook/base/): compare it with the playbook's templates/${f.src} by hand`);
  stayInside(repo, join(repo, dest));
  writeFileSync(join(repo, dest), m.text);
  return m.clean;
}

// Start one of the new version's optional seed files, filled in with this project's values. Never overwrites a file. Returns the placeholders left.
export function seed(repo, pb, dest) {
  const manifest = readJson(join(repo, ".playbook.json")), f = filesFor(pb, manifest).find((x) => x.dest === dest && x.mode === "seed"), p = join(repo, dest);
  if (!f) throw new Error(`${dest} isn't a seed file in playbook ${pb.version} for the ${manifest.profile ?? "standard"} profile`);
  if (existsSync(p)) throw new Error(`${dest} exists: it's the project's own`);
  const text = renderFrom(pb, f, { REVIEW_BY: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10), ...valuesOf(manifest) });
  stayInside(repo, p);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, text);
  manifest.files[dest] = { src: f.src, mode: f.mode, base: sha(text) };
  write(repo, manifest);
  return [...new Set(text.match(/\{\{[A-Z_]+\}\}/g) ?? [])];
}

// The repo is on the new version once no playbook-owned file is left behind (conflicts, upgrades, new files, refused writes).
function finish(repo, pb, manifest, refused = []) {
  manifest = withDefaults(manifest, pb);
  write(repo, manifest);
  const left = drift(repo, pb).rows.filter((r) => ["conflict", "upgrade", "new", "merges cleanly"].includes(r.status) || refused.includes(r.dest)).map((r) => r.dest);
  if (left.length) manifest.pending = { version: pb.version, files: left };
  else { manifest.playbook = pb.version; delete manifest.pending; }
  write(repo, manifest);
}

const ADVICE = {
  current: "", edited: "kept (the playbook didn't change it)", upgrade: "safe: --apply takes it", new: "safe: --apply adds it",
  conflict: "both sides changed the same lines: --merge it, resolve the markers, then --accept it",
  "merges cleanly": "both changed, no overlap: --apply merges it", "new upstream, path taken": "yours is kept", "same as upgrade": "already matches: --apply records it",
  missing: "deleted here: --apply restores it, or remove it from .playbook.json on purpose",
  "missing (no longer in the playbook)": "remove its entry from files in .playbook.json",
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), opt = (k) => { const i = args.indexOf(k); return i < 0 ? null : args[i + 1]; };
  const repo = resolve(opt("--repo") || "."), pbDir = opt("--playbook");
  if (!existsSync(join(repo, ".playbook.json"))) { console.error(`${repo} has no .playbook.json: it wasn't scaffolded from the playbook, or predates v1.0.0`); process.exit(2); }
  const pb = pbDir ? loadPlaybook(resolve(pbDir)) : null;
  try { if (pb) filesFor(pb, readJson(join(repo, ".playbook.json"))); } catch (e) { console.error(e.message); process.exit(1); }
  if (args.includes("--merge")) { if (!pb) { console.error("--merge needs --playbook <dir>"); process.exit(2); } const d = opt("--merge"); console.log(mergeInto(repo, pb, d) ? `${d} merged cleanly: check it, then --accept it` : `${d} has conflict markers: resolve them, then --accept it`); }
  if (args.includes("--seed")) {
    const d = opt("--seed");
    if (!pb || !d || d.startsWith("--")) { console.error("usage: playbook-drift.mjs --playbook <dir> --seed <path>"); process.exit(2); }
    let left;
    try { left = seed(repo, pb, d); } catch (e) { console.error(e.message); process.exit(1); }
    console.log(`${d} started from the playbook's template: it's the project's own from here.${left.length ? ` Fill in ${left.join(", ")}.` : ""}${/^docs\/.*\.md$/.test(d) ? " List it in docs/README.md." : ""}`);
  }
  if (args.includes("--accept")) {
    try { accept(repo, pb, args.slice(args.indexOf("--accept") + 1).filter((a) => !a.startsWith("--"))); } catch (e) { console.error(e.message); process.exit(1); }
  }
  if (args.includes("--apply")) {
    if (!pb) { console.error("--apply needs --playbook <dir>"); process.exit(2); }
    const { done, refused } = apply(repo, pb); console.log(`Applied ${done.length}: ${done.join(", ") || "nothing"}`);
    for (const r of refused) console.error(`Couldn't write ${r.dest} (${r.why}). If an agent ran this, its own limits may forbid it: the owner runs the same command in their own terminal.`);
    if (refused.length) process.exitCode = 1;
    // A synced workflow or tool lockfile changes what the bill of materials lists: regenerate it, so guard:sbom passes.
    if (done.some((d) => d.startsWith(".github/workflows/") || d.startsWith("tools/") || /^scripts\/sbom\./.test(d))) {
      const [cmd, script] = existsSync(join(repo, "scripts/sbom.mjs")) ? [process.execPath, "scripts/sbom.mjs"] : existsSync(join(repo, "scripts/sbom.py")) ? ["python3", "scripts/sbom.py"] : [];
      if (cmd) { execFileSync(cmd, [script], { cwd: repo, stdio: "inherit" }); console.log(`Regenerated the SBOM (${script}): commit it with the upgrade.`); }
    }
  }
  const { manifest, rows } = drift(repo, pb);
  if (args.includes("--json")) { console.log(JSON.stringify({ repo: manifest.playbook, playbook: pb?.version ?? null, pending: manifest.pending ?? null, rows }, null, 2)); process.exit(); }
  console.log(`Repo on playbook ${manifest.playbook}${pb ? `; comparing with ${pb.version}` : ""}${manifest.pending ? ` (pending ${manifest.pending.version}: ${manifest.pending.files.length} file(s))` : ""}`);
  const shown = rows.filter((r) => r.status !== "current");
  for (const r of shown) console.log(`  ${r.status.padEnd(26)} ${r.dest}${ADVICE[r.status] ? `  — ${ADVICE[r.status]}` : ""}`);
  const n = (s) => rows.filter((r) => r.status === s).length;
  console.log(shown.length ? `${n("current")} current, ${shown.length} to look at` : `All ${rows.length} playbook-owned files are current.`);
}
