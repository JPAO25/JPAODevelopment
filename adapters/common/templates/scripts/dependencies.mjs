#!/usr/bin/env node
// Dependencies are exact, locked, from the registry, and old enough (playbook: core/security/supply-chain.md;
// ADR-0001 rule 8 and D1). Everything here waits for optIns.dependencyGuard.
//
//   guard:dependencies (offline, tests/dependencies.test.mjs):
//     - every direct dependency in package.json is an exact version from the registry (no range, tag, URL, git,
//       file, link, alias or workspace);
//     - package-lock.json holds every installed entry with an integrity hash and a "resolved" URL on REGISTRY;
//     - the same for each tool the workflows install from its own lockfile (tools/<name>/package.json and lock);
//     - with docs/architecture/tech-stack.md (a seed file), every direct dependency has a row whose first cell is its name.
//   guard:dependency-age (CI, a step of the required check job):
//     node scripts/dependencies.mjs --age
//     reads, from REGISTRY whatever .npmrc says, the publish time of every lockfile entry that's new against
//     $PLAYBOOK_BASE, and fails when it's younger than MIN_DAYS (MIN_DAYS_INSTALL_SCRIPT for a package with an
//     install script). A network error fails it. A security patch that can't wait gets an expiring exception in
//     .playbook.json: { "rule": "dependency-age:<name>@<version>", ... } (the release runbook's hotfix path).
//   The code scan's lockfile (tools/sast/requirements.txt, Python packages) is held to the same rules in both guards.
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const REGISTRY = "https://registry.npmjs.org";
export const MIN_DAYS = 14, MIN_DAYS_INSTALL_SCRIPT = 30;
const EXACT = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
export const SCAN_LOCK = "tools/sast/requirements.txt", PYPI = "https://pypi.org/simple", PYPI_JSON = "https://pypi.org/pypi";
const SECTIONS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];

// The registry's tarball URL for one version of a package ("@scope/name" keeps its slash).
export const tarball = (name, version) => `${REGISTRY}/${name}/-/${name.split("/").pop()}-${version}.tgz`;

// A dependency-age exception is a hotfix path, not a standing waiver: it expires within 30 days of today.
export function exceptionProblems(record, today = new Date().toISOString().slice(0, 10)) {
  const limit = new Date(Date.parse(`${today}T00:00:00Z`) + 30 * 86400000).toISOString().slice(0, 10);
  return (record?.exceptions ?? []).filter((e) => typeof e?.rule === "string" && e.rule.startsWith("dependency-age:") && !(typeof e.expires === "string" && e.expires <= limit))
    .map((e) => `exception ${e.id ?? "?"} (${e.rule}) must expire within 30 days (by ${limit}): it's for one security patch that can't wait`);
}

// Offline problems. pkg: package.json; lock: package-lock.json (or null); techStack: the tech-stack page (or null).
export function offlineProblems({ pkg, lock, techStack }) {
  const out = [], direct = [];
  for (const s of SECTIONS) for (const [name, spec] of Object.entries(pkg?.[s] ?? {})) {
    if (s !== "peerDependencies") direct.push(name);
    if (typeof spec !== "string" || !EXACT.test(spec)) out.push(`${s}.${name}: "${spec}" isn't an exact version from the registry (write X.Y.Z)`);
  }
  if (pkg?.bundleDependencies || pkg?.bundledDependencies) out.push("bundled dependencies skip the registry");
  if (direct.length || lock) {
    if (!lock) out.push("package-lock.json is missing: run npm install, and commit it");
    else {
      if (!(lock.lockfileVersion >= 2) || typeof lock.packages !== "object") out.push("package-lock.json needs lockfileVersion 2 or 3 (npm 7 or later)");
      for (const [path, e] of Object.entries(lock.packages ?? {})) {
        if (path === "") continue;
        // A bundled package comes inside its parent's tarball, which the parent's hash covers.
        if (e.inBundle === true) continue;
        const name = e.name ?? path.replace(/^.*node_modules\//, "");
        if (e.link) { out.push(`${path}: a linked package isn't from the registry`); continue; }
        // The tarball must be this entry's own: a swapped URL with that tarball's hash would install another package.
        const want = tarball(name, e.version);
        if (e.resolved !== want) out.push(`${name}@${e.version}: resolved from ${e.resolved ?? "nowhere"}, not ${want}`);
        if (typeof e.integrity !== "string" || !/^sha512-[A-Za-z0-9+/=]+$/.test(e.integrity)) out.push(`${name}@${e.version}: no sha512 integrity hash in package-lock.json`);
      }
      for (const name of direct) if (!lock.packages?.[`node_modules/${name}`]) out.push(`${name}: in package.json but not in package-lock.json (run npm install)`);
    }
  }
  if (techStack != null) for (const name of direct) if (!new RegExp(`^\\|\\s*\`?${name.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}\`?\\s*\\|`, "m").test(techStack)) out.push(`${name}: no row in docs/architecture/tech-stack.md (what it is for, and who maintains it)`);
  return out;
}

// The lockfile entries an install would fetch: [{ name, version, script }].
export function entries(lock) {
  return Object.entries(lock?.packages ?? {}).filter(([p, e]) => p && !e.link && !e.inBundle && e.version)
    .map(([p, e]) => ({ name: e.name ?? p.replace(/^.*node_modules\//, ""), version: e.version, integrity: e.integrity ?? "", script: e.hasInstallScript === true }));
}
// New against the base: a version not there before, or the same version with another hash (another tarball).
const key = (e) => `${e.name}@${e.version}#${e.integrity}`;
export const newEntries = (lock, base) => { const had = new Set(entries(base).map(key)); return entries(lock).filter((e) => !had.has(key(e))); };

// Age problems. meta(name): the registry's packument ({ time: { [version]: iso }, versions: { [version]: manifest } }),
// throwing on a network error. allowed: "name@version" strings with a live exception.
export async function ageProblems(list, { meta, now = Date.now(), allowed = [] }) {
  const out = [];
  for (const e of list) {
    const id = `${e.name}@${e.version}`;
    let doc;
    try { doc = await meta(e.name); } catch (err) { out.push(`${id}: couldn't read its publish time from ${REGISTRY} (${err.message}): a check that didn't run isn't a pass`); continue; }
    const when = Date.parse(doc?.time?.[e.version] ?? "");
    if (Number.isNaN(when)) { out.push(`${id}: ${REGISTRY} has no publish time for it`); continue; }
    const s = doc?.versions?.[e.version]?.scripts ?? {};
    const script = e.script || ["preinstall", "install", "postinstall"].some((k) => s[k]);
    const need = script ? MIN_DAYS_INSTALL_SCRIPT : MIN_DAYS, days = (now - when) / 86400000;
    if (days < need && !allowed.includes(id)) out.push(`${id}: published ${days.toFixed(1)} days ago, under ${need}${script ? " (it has an install script)" : ""}. Wait, or add an expiring exception "dependency-age:${id}" (a security patch only)`);
  }
  return out;
}

// The code scan's lockfile: every line is name==version with a sha256 hash, from PYPI. No other option, index or URL.
const pyLines = (text) => text.replace(/\r\n/g, "\n").replace(/(^|\s)#.*$/gm, "$1").replace(/\\\n/g, " ").split("\n").map((l) => l.trim().replace(/\s+/g, " ")).filter(Boolean);
const PIN = /^([A-Za-z0-9][\w.-]*)==(\d[\w.+!-]*)((?: --hash=sha256:[0-9a-f]{64})*)$/;
export function scanLockProblems(text) {
  const out = [], seen = new Set(), bad = (m) => out.push(`${SCAN_LOCK}: ${m}`);
  if (text == null) return [`${SCAN_LOCK} is missing`];
  // The installer ends a line at more characters than this reader does, so one could hide a package in a comment.
  const odd = /[^\t\n\x20-\x7e]/.exec(text.replace(/\r\n/g, "\n"));
  if (odd) return [`${SCAN_LOCK}: holds a character that isn't plain text (code ${odd[0].charCodeAt(0)}), which could hide a package`];
  const lines = pyLines(text);
  for (const l of lines) {
    if (l.replace(/\/$/, "") === `--index-url ${PYPI}`) continue;
    const m = PIN.exec(l);
    if (!m) { bad(l.startsWith("-") ? `"${l.slice(0, 80)}" reaches past the one index, ${PYPI}` : `"${l.slice(0, 80)}" isn't name==version with sha256 hashes from the index`); continue; }
    const name = m[1].replace(/[-_.]+/g, "-").toLowerCase();
    if (!m[3]) bad(`${name}==${m[2]} has no --hash=sha256`);
    if (seen.has(name)) bad(`${name} is there twice`);
    seen.add(name);
  }
  if (!seen.size) bad("no package in it");
  return out;
}
export const scanPins = (text) => pyLines(text ?? "").map((l) => PIN.exec(l)).filter(Boolean).map((m) => ({ name: m[1].replace(/[-_.]+/g, "-").toLowerCase(), version: m[2], hashes: [...m[3].matchAll(/sha256:([0-9a-f]{64})/g)].map((h) => h[1]) }));
// New against the base: another version, or a hash that wasn't there.
export function newPins(text, base) {
  const had = new Map(scanPins(base).map((e) => [`${e.name}@${e.version}`, new Set(e.hashes)]));
  return scanPins(text).filter((e) => { const h = had.get(`${e.name}@${e.version}`); return !h || e.hashes.some((x) => !h.has(x)); });
}
// meta(name, version): the index's answer for one release ({ urls: [{ upload_time_iso_8601 }] }), throwing on a network error.
export async function pinAgeProblems(list, { meta, now = Date.now(), allowed = [] }) {
  const one = async (e) => {
    const id = `${e.name}@${e.version}`;
    let doc;
    try { doc = await meta(e.name, e.version); } catch (err) { return [`${id}: couldn't read its upload time from ${PYPI_JSON} (${err.message}): a check that didn't run isn't a pass`]; }
    // The newest file: the index accepts new files for an old release, and a new file is new code.
    const times = (doc?.urls ?? []).map((f) => Date.parse(f?.upload_time_iso_8601 ?? "")), days = (now - Math.max(...times)) / 86400000;
    if (!times.length || times.some(Number.isNaN)) return [`${id}: ${PYPI_JSON} has no upload time for it`];
    return days < MIN_DAYS && !allowed.includes(id) ? [`${id}: uploaded ${days.toFixed(1)} days ago, under ${MIN_DAYS}. Wait, or add an expiring exception "dependency-age:${id}" (a security patch only)`] : [];
  };
  const out = [];   // eight at a time
  for (let i = 0; i < list.length; i += 8) out.push(...(await Promise.all(list.slice(i, i + 8).map(one))).flat());
  return out;
}

const read = (f) => (existsSync(join(ROOT, f)) ? readFileSync(join(ROOT, f), "utf8") : null);
const json = (f) => (read(f) ? JSON.parse(read(f)) : null);
// The project's own package, and each tool the workflows install from its own lockfile (tools/<name>/).
export function packagesHere() {
  const tools = existsSync(join(ROOT, "tools")) ? readdirSync(join(ROOT, "tools")).sort().filter((d) => existsSync(join(ROOT, "tools", d, "package.json"))) : [];
  return [{ dir: "", pkg: json("package.json") ?? {}, lock: json("package-lock.json") }, ...tools.map((d) => ({ dir: `tools/${d}/`, pkg: json(`tools/${d}/package.json`), lock: json(`tools/${d}/package-lock.json`) }))];
}
export function project() {
  const record = json(".playbook.json") ?? {};
  return { record, on: record.optIns?.dependencyGuard === true, packages: packagesHere(), techStack: read("docs/architecture/tech-stack.md"), scanLock: read(SCAN_LOCK) };
}
// Every package's offline problems (a tool's direct dependencies need no tech-stack row: the playbook owns them).
export const allOfflineProblems = (p) => [...exceptionProblems(p.record), ...p.packages.flatMap((x) => offlineProblems({ pkg: x.pkg, lock: x.lock, techStack: x.dir ? null : p.techStack }).map((m) => `${x.dir}${m}`)), ...(p.scanLock == null ? [] : scanLockProblems(p.scanLock))];

// Accept a package or one scoped package. Encode it as a single registry path component.
export function registryUrl(name) {
  if (typeof name !== "string" || name.length > 214 || !/^(?:@[A-Za-z0-9_~-][\w.~-]*\/)?[A-Za-z0-9_~-][\w.~-]*$/.test(name))
    throw new Error("Invalid registry package name");
  const path = name.startsWith("@") ? "@" + encodeURIComponent(name.slice(1)) : encodeURIComponent(name);
  return `${REGISTRY}/${path}`;
}

async function registryMeta(name) {
  const r = await fetch(registryUrl(name), {
    headers: { accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
async function pypiMeta(name, version) {
  const r = await fetch(`${PYPI_JSON}/${encodeURIComponent(name)}/${encodeURIComponent(version)}/json`, { headers: { accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.slice(2).join(" ") !== "--age") { console.error("usage: node scripts/dependencies.mjs --age"); process.exit(2); }
  const { record, on, packages, scanLock } = project();
  if (!on) { console.log("- guard:dependency-age did not run: optIns.dependencyGuard isn't true"); process.exit(0); }
  // Tells the workflow whether to set the code scan up at all.
  if (record.optIns?.staticAnalysis === true && process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, "scan=true\n");
  // On every event: the code scan installs from this file only when this step passed.
  const lockProblems = scanLock == null ? [] : scanLockProblems(scanLock);
  if (lockProblems.length) { for (const p of lockProblems) console.error(`guard:dependencies: ${p}`); process.exit(1); }
  const base = process.env.PLAYBOOK_BASE, event = process.env.GITHUB_EVENT_NAME;
  // In CI, only a pull request has a base to compare with; its check already read every new entry before the merge.
  if (!base && event && event !== "pull_request") { console.log(`- guard:dependency-age did not run on ${event}: the pull request that brought each entry checked it`); process.exit(0); }
  const atBase = (path) => {
    if (!base) return null;
    try { return execFileSync("git", ["show", `${base}:${path}`], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); }
    catch { return null; /* no lockfile at the base: every entry is new */ }
  };
  const baseLock = (dir) => { try { return JSON.parse(atBase(`${dir}package-lock.json`)); } catch { return null; } };
  const today = new Date().toISOString().slice(0, 10);
  const allowed = exceptionProblems(record, today).length ? [] : (record.exceptions ?? []).filter((e) => typeof e?.rule === "string" && e.rule.startsWith("dependency-age:") && e.expires >= today).map((e) => e.rule.slice("dependency-age:".length));
  const seen = new Set(), list = [];
  for (const x of packages) for (const e of newEntries(x.lock, baseLock(x.dir))) if (!seen.has(`${e.name}@${e.version}`)) { seen.add(`${e.name}@${e.version}`); list.push(e); }
  const pins = newPins(scanLock, atBase(SCAN_LOCK));
  const problems = [...await ageProblems(list, { meta: registryMeta, allowed }), ...await pinAgeProblems(pins, { meta: pypiMeta, allowed })];
  list.push(...pins);
  for (const p of problems) console.error(`guard:dependency-age: ${p}`);
  console.log(`guard:dependency-age: ${list.length} new lockfile entr${list.length === 1 ? "y" : "ies"} against ${base ?? "no base"}, ${problems.length} too young or unreadable`);
  process.exit(problems.length ? 1 : 0);
}
