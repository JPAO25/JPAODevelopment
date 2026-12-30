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
//   seed  copied once, then the project's own (src/, config, ADR-0001, the risk register): never reported
// For a sync file: edited locally = repo sha differs from base; changed upstream = the new playbook's render differs
// from base. Neither: current. Upstream only: safe upgrade. Local only: kept. Both: a three-way merge against the base
// copy in .playbook/base/ (git merge-file): "merges cleanly" is applied by --apply; "conflict" needs a hand merge.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const sha = (text) => createHash("sha256").update(text).digest("hex");
// Profile blocks: lines between "{{#PROFILE lightweight standard}}" and "{{/PROFILE}}" (each on a line of its own) are kept
// only for the profiles named; the marker lines themselves are always dropped. No profile given means "standard".
export const renderProfiles = (text, profile = "standard") =>
  text.replace(/^[ \t]*(?:<!--\s*|#\s*|\/\/\s*)?\{\{#PROFILE ([a-z ]+)\}\}(?:\s*-->)?[ \t]*\n([\s\S]*?)^[ \t]*(?:<!--\s*|#\s*|\/\/\s*)?\{\{\/PROFILE\}\}(?:\s*-->)?[ \t]*\n/gm,
    (m, names, body) => (names.trim().split(/\s+/).includes(profile) ? body : ""));
export const render = (text, values) => renderProfiles(text, values.PROFILE).replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => (Object.hasOwn(values, k) ? values[k] : m));
// The values a project's templates render with: its recorded values, plus its profile.
export const valuesOf = (manifest) => ({ ...manifest.values, PROFILE: manifest.profile ?? "standard" });
// The files a profile gets: an entry with "profiles" is only for those; one without is for every profile.
export const filesFor = (pb, profile = "standard") => pb.files.filter((f) => !f.profiles || f.profiles.includes(profile));
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));

// The playbook's file list: [{ src, dest, mode }] from <adapter>/files.json, its version, the adapter's defaults, and
// the opt-ins a new scaffold sets (an upgrade never sets one; the project does: core/process/playbook-versions.md, "Opt-ins and control files").
export function loadPlaybook(dir) {
  const files = readJson(join(dir, "files.json")).files;
  const version = readFileSync(join(dir, "VERSION"), "utf8").trim();
  const adapter = existsSync(join(dir, "adapter.json")) ? readJson(join(dir, "adapter.json")) : {};
  return { dir, version, files, defaults: adapter.defaults ?? null, optIns: adapter.optIns ?? {} };
}

// Fill in what a v1 record lacks (profile, adapters) from the adapter's defaults, keeping the record's field order.
export function withDefaults(manifest, pb) {
  if (!pb?.defaults || (manifest.profile && manifest.adapters)) return manifest;
  const { playbook, scaffolded, ...rest } = manifest;
  return { playbook, ...(scaffolded ? { scaffolded } : {}), profile: manifest.profile ?? pb.defaults.profile, adapters: manifest.adapters ?? pb.defaults.adapters, ...rest };
}
// What the playbook's template for one file renders to, for these values at that version.
export const renderFrom = (pb, f, values) => render(readFileSync(join(pb.dir, "templates", f.src), "utf8"), { ...values, PLAYBOOK_VERSION: pb.version });

// The base copy of a sync file: what the repo adopted, kept so an upgrade can be merged three ways.
const basePath = (repo, dest) => join(repo, ".playbook", "base", dest);
export function saveBase(repo, dest, text) { const p = basePath(repo, dest); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); }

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
  const files = pb ? filesFor(pb, manifest.profile) : [], values = valuesOf(manifest);
  const target = new Map(files.map((f) => [f.dest, f]));
  for (const [dest, rec] of Object.entries(manifest.files)) {
    if (rec.mode !== "sync") continue;
    const p = join(repo, dest), here = existsSync(p) ? sha(readFileSync(p, "utf8")) : null;
    const edited = here !== null && here !== rec.base;
    const f = target.get(dest);
    let status, next = null;
    if (here === null) status = "missing";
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

function write(repo, manifest) { writeFileSync(join(repo, ".playbook.json"), JSON.stringify(manifest, null, 2) + "\n"); }

export function apply(repo, pb) {
  const { manifest, rows } = drift(repo, pb);
  const byDest = new Map(filesFor(pb, manifest.profile).map((f) => [f.dest, f])), done = [], values = valuesOf(manifest);
  for (const r of rows) {
    const f = byDest.get(r.dest);
    if (!f) continue;
    const text = renderFrom(pb, f, values), p = join(repo, r.dest);
    if (["upgrade", "new", "missing", "merges cleanly"].includes(r.status)) {
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, r.status === "merges cleanly" ? merge3(repo, r.dest, text).text : text);
    } else if (r.status !== "same as upgrade") continue;
    manifest.files[r.dest] = { src: f.src, mode: f.mode, base: sha(text) };
    if (f.mode === "sync") saveBase(repo, r.dest, text);
    done.push(r.dest);
  }
  finish(repo, pb, manifest);
  return done;
}

export function accept(repo, pb, paths) {
  const manifest = readJson(join(repo, ".playbook.json"));
  for (const dest of paths) {
    const f = filesFor(pb, manifest.profile).find((x) => x.dest === dest);
    if (!f) throw new Error(`${dest} isn't in playbook ${pb.version} for the ${manifest.profile ?? "standard"} profile`);
    const text = renderFrom(pb, f, valuesOf(manifest));
    manifest.files[dest] = { src: f.src, mode: f.mode, base: sha(text) };
    saveBase(repo, dest, text);
  }
  finish(repo, pb, manifest);
}

// Write a conflicted file as a three-way merge with markers, for a hand merge; then --accept it.
export function mergeInto(repo, pb, dest) {
  const manifest = readJson(join(repo, ".playbook.json")), f = filesFor(pb, manifest.profile).find((x) => x.dest === dest);
  if (!f) throw new Error(`${dest} isn't in playbook ${pb.version}`);
  const m = merge3(repo, dest, renderFrom(pb, f, valuesOf(manifest)));
  if (!m) throw new Error(`no base copy for ${dest} (.playbook/base/): compare it with the playbook's templates/${f.src} by hand`);
  writeFileSync(join(repo, dest), m.text);
  return m.clean;
}

// Start one of the new version's optional seed files, filled in with this project's values. Never overwrites a file. Returns the placeholders left.
export function seed(repo, pb, dest) {
  const manifest = readJson(join(repo, ".playbook.json")), f = filesFor(pb, manifest.profile).find((x) => x.dest === dest && x.mode === "seed"), p = join(repo, dest);
  if (!f) throw new Error(`${dest} isn't a seed file in playbook ${pb.version} for the ${manifest.profile ?? "standard"} profile`);
  if (existsSync(p)) throw new Error(`${dest} exists: it's the project's own`);
  const text = renderFrom(pb, f, { REVIEW_BY: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10), ...valuesOf(manifest) });
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, text);
  manifest.files[dest] = { src: f.src, mode: f.mode, base: sha(text) };
  write(repo, manifest);
  return [...new Set(text.match(/\{\{[A-Z_]+\}\}/g) ?? [])];
}

// The repo is on the new version once no playbook-owned file is left behind (conflicts, upgrades, new files).
function finish(repo, pb, manifest) {
  manifest = withDefaults(manifest, pb);
  write(repo, manifest);
  const left = drift(repo, pb).rows.filter((r) => ["conflict", "upgrade", "new", "merges cleanly"].includes(r.status)).map((r) => r.dest);
  if (left.length) manifest.pending = { version: pb.version, files: left };
  else { manifest.playbook = pb.version; delete manifest.pending; }
  write(repo, manifest);
}

const ADVICE = {
  current: "", edited: "kept (the playbook didn't change it)", upgrade: "safe: --apply takes it", new: "safe: --apply adds it",
  conflict: "both sides changed the same lines: --merge it, resolve the markers, then --accept it",
  "merges cleanly": "both changed, no overlap: --apply merges it", "same as upgrade": "already matches: --apply records it",
  missing: "deleted here: --apply restores it, or remove it from .playbook.json on purpose",
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), opt = (k) => { const i = args.indexOf(k); return i < 0 ? null : args[i + 1]; };
  const repo = resolve(opt("--repo") || "."), pbDir = opt("--playbook");
  if (!existsSync(join(repo, ".playbook.json"))) { console.error(`${repo} has no .playbook.json: it wasn't scaffolded from the playbook, or predates v1.0.0`); process.exit(2); }
  const pb = pbDir ? loadPlaybook(resolve(pbDir)) : null;
  if (args.includes("--merge")) { if (!pb) { console.error("--merge needs --playbook <dir>"); process.exit(2); } const d = opt("--merge"); console.log(mergeInto(repo, pb, d) ? `${d} merged cleanly: check it, then --accept it` : `${d} has conflict markers: resolve them, then --accept it`); }
  if (args.includes("--seed")) {
    const d = opt("--seed");
    if (!pb || !d || d.startsWith("--")) { console.error("usage: playbook-drift.mjs --playbook <dir> --seed <path>"); process.exit(2); }
    let left;
    try { left = seed(repo, pb, d); } catch (e) { console.error(e.message); process.exit(1); }
    console.log(`${d} started from the playbook's template: it's the project's own from here.${left.length ? ` Fill in ${left.join(", ")}.` : ""}${/^docs\/.*\.md$/.test(d) ? " List it in docs/README.md." : ""}`);
  }
  if (args.includes("--accept")) { accept(repo, pb, args.slice(args.indexOf("--accept") + 1).filter((a) => !a.startsWith("--"))); }
  if (args.includes("--apply")) {
    if (!pb) { console.error("--apply needs --playbook <dir>"); process.exit(2); }
    const done = apply(repo, pb); console.log(`Applied ${done.length}: ${done.join(", ") || "nothing"}`);
    // A synced workflow or tool lockfile changes what the bill of materials lists: regenerate it, so guard:sbom passes.
    if (done.some((d) => d.startsWith(".github/workflows/") || d.startsWith("tools/") || /^scripts\/sbom\./.test(d))) {
      const [cmd, script] = existsSync(join(repo, "scripts/sbom.mjs")) ? [process.execPath, "scripts/sbom.mjs"] : existsSync(join(repo, "scripts/sbom.py")) ? ["python3", "scripts/sbom.py"] : [];
      if (cmd) { execFileSync(cmd, [script], { cwd: repo, stdio: "inherit" }); console.log(`Regenerated the SBOM (${script}): commit it with the upgrade.`); }
    }
  }
  const { manifest, rows } = drift(repo, pb);
  if (args.includes("--json")) { console.log(JSON.stringify({ repo: manifest.playbook, playbook: pb?.version ?? null, pending: manifest.pending ?? null, rows }, null, 2)); process.exit(0); }
  console.log(`Repo on playbook ${manifest.playbook}${pb ? `; comparing with ${pb.version}` : ""}${manifest.pending ? ` (pending ${manifest.pending.version}: ${manifest.pending.files.length} file(s))` : ""}`);
  const shown = rows.filter((r) => r.status !== "current");
  for (const r of shown) console.log(`  ${r.status.padEnd(26)} ${r.dest}${ADVICE[r.status] ? `  — ${ADVICE[r.status]}` : ""}`);
  const n = (s) => rows.filter((r) => r.status === s).length;
  console.log(shown.length ? `${n("current")} current, ${shown.length} to look at` : `All ${rows.length} playbook-owned files are current.`);
}
