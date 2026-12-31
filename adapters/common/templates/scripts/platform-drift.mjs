#!/usr/bin/env node
// guard:platform-drift (playbook ADR-0004 rule 11): the code host's branch and tag rules, compared with what
// config/platform.json declares. Read-only.
//
//   node scripts/platform-drift.mjs --compare              in CI's check job on a pull request, or by the owner
//   node scripts/platform-drift.mjs --compare --repo o/r   the same, when the repository can't be read from git
//   node scripts/platform-drift.mjs --health               for Health: the settings checked by hand and out of date too
//
// By hand, give it a token that can read the repository: GH_TOKEN=$(gh auth token) node scripts/platform-drift.mjs --compare
// "Couldn't read" fails; it's never "matches". In a public repository, or when that can't be read, a run in CI says only
// that the settings differ: the log is public, and the detail would tell everyone what's unprotected.
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const FILE = "config/platform.json", REGISTER = "docs/security/risk-register.md", NO_RULESETS = "platform.rulesets";
export const BY_HAND_DAYS = 92, ROLES = ["owner", "maintainer", "security reviewer"];
const MAX_PAGES = 20, CALL_MS = 8000, ALL_MS = 45000;
export const ORDER = `If it was changed on purpose: change the setting, merge the matching ${FILE}, then update the other open branches. If it wasn't, put the setting back.`;
export const DIFFER = `The code host's settings differ from ${FILE}. The detail isn't shown here, because others could read it. The owner sees it by running this script on their own machine.`;

const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const day = (d) => Date.parse(`${d}T00:00:00Z`);
const isDate = (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(day(d)) && new Date(day(d)).toISOString().slice(0, 10) === d;
const addDays = (d, n) => new Date(day(d) + n * 86400000).toISOString().slice(0, 10);
const extra = (o, keys) => Object.keys(o).filter((k) => !keys.includes(k));
const strings = (v) => Array.isArray(v) && v.every((x) => typeof x === "string");

// What's wrong with the file itself. text: its content, or null when it isn't there.
export function fileProblems(text, today = new Date().toISOString().slice(0, 10)) {
  let f;
  if (text === null || text === undefined) return [`${FILE} is missing: start it with node scripts/playbook-drift.mjs --playbook <dir> --seed ${FILE}`];
  try { f = JSON.parse(text); } catch (e) { return [`${FILE} isn't valid JSON: ${e.message}`]; }
  if (!plain(f) || !Array.isArray(f.rulesets) || !Array.isArray(f.byHand)) return [`${FILE} holds "rulesets" and "byHand", both lists`];
  const out = extra(f, ["about", "rulesets", "byHand"]).map((k) => `${FILE}: unknown key "${k}"`), names = new Set();
  for (const [i, r] of f.rulesets.entries()) {
    const at = `${FILE}: ruleset ${i + 1}${typeof r?.name === "string" ? ` (${r.name})` : ""}`;
    if (!plain(r) || typeof r.name !== "string" || !r.name || !["branch", "tag"].includes(r.target) || r.enforcement !== "active" || !strings(r.include) || !r.include.length || !strings(r.exclude) || !plain(r.rules) || !Object.keys(r.rules).length || !Object.values(r.rules).every(plain) || typeof r.bypass !== "string" || !r.bypass) {
      out.push(`${at} needs a name, a target (branch or tag), "enforcement": "active", the include and exclude lists, its rules, and in words who may bypass it`); continue;
    }
    for (const k of extra(r, ["name", "target", "enforcement", "include", "exclude", "bypass", "rules"])) out.push(`${at}: unknown key "${k}"`);
    if (names.has(r.name)) out.push(`${at} is listed twice`);
    names.add(r.name);
  }
  const main = f.rulesets.find((r) => r?.target === "branch" && strings(r.include) && r.include.some((b) => ["~DEFAULT_BRANCH", "refs/heads/main"].includes(b)));
  if (!plain(main?.rules?.pull_request) || !(main.rules.required_status_checks?.required_status_checks ?? []).some?.((c) => c?.context === "check")) out.push(`${FILE} declares no ruleset for main that requires a pull request and the check "check"`);
  if (!f.byHand.length) out.push(`${FILE}: byHand lists what a read-only token can't see, and it's empty`);
  for (const [i, b] of f.byHand.entries()) {
    const at = `${FILE}: byHand entry ${i + 1}`;
    if (!plain(b) || extra(b, ["setting", "role", "date"]).length) { out.push(`${at} holds only a setting, a role and a date`); continue; }
    if (typeof b.setting !== "string" || !b.setting.trim() || b.setting.length > 120 || /@/.test(b.setting)) out.push(`${at}: the setting's name, in at most 120 characters, with no person in it`);
    if (!ROLES.includes(b.role)) out.push(`${at}: the role that checked it is one of ${ROLES.join(", ")}, never a person's name`);
  }
  return [...out, ...byHandItems(f, today).filter((x) => x.bad).map((x) => `${FILE}: ${x.what} ${x.bad}`)];
}

// The settings checked by hand, as dated items: { what, due } or { what, bad } (see scripts/ops-check.mjs, guard:dated).
export function byHandItems(file, today) {
  return (Array.isArray(file?.byHand) ? file.byHand : []).filter(plain).map((b) => {
    const what = `the check by hand of "${String(b.setting).slice(0, 120)}"`;
    if (b.date === null || b.date === undefined) return { what, bad: "has no date: check the setting, then write the day it was right. If your repository or plan doesn't have that setting, remove the entry", blocks: true };
    if (!isDate(b.date)) return { what, bad: `has a date that isn't one (${JSON.stringify(b.date).slice(0, 20)})`, blocks: true };
    if (b.date > today) return { what, bad: `has a date in the future (${b.date})`, blocks: true };
    return { what: `${what} is due`, due: addDays(b.date, BY_HAND_DAYS), blocks: true };
  });
}

// Where live differs from what's declared. Only what the file declares is compared, one setting at a time. A list of
// plain values is the same in any order; in a list of objects, each declared one must be there.
function differences(want, have, at) {
  if (Array.isArray(want)) {
    if (!Array.isArray(have)) return [`${at} is missing`];
    if (want.every((x) => !plain(x))) return JSON.stringify([...want].sort()) === JSON.stringify([...have].sort()) ? [] : [`${at} is ${JSON.stringify(have)}, not ${JSON.stringify(want)}`];
    return want.filter((w) => !have.some((h) => !differences(w, h, "").length)).map((w) => `${at} has no ${JSON.stringify(w)}`);
  }
  if (plain(want)) return plain(have) ? Object.entries(want).flatMap(([k, v]) => differences(v, have[k], at ? `${at}.${k}` : k)) : [`${at || "it"} is missing`];
  return want === have ? [] : [`${at} is ${JSON.stringify(have)}, not ${JSON.stringify(want)}`];
}

// One declared ruleset against the host's answer for it. defaultBranch: "main" and "the default branch" are the same.
export function compare(want, live, defaultBranch) {
  const refs = (l) => l.map((r) => (r === `refs/heads/${defaultBranch}` ? "~DEFAULT_BRANCH" : r));
  const names = live.conditions.ref_name, rules = new Map(live.rules.map((r) => [r.type, r.parameters ?? {}]));
  return [
    ...(live.target === want.target ? [] : [`it covers a ${live.target}, not a ${want.target}`]),
    ...(live.enforcement === want.enforcement ? [] : [`its enforcement is ${live.enforcement}, not ${want.enforcement}`]),
    ...differences(refs(want.include), refs(names.include), "what it covers"),
    ...differences(refs(want.exclude), refs(names.exclude), "what it leaves out"),
    ...Object.entries(want.rules).flatMap(([type, p]) => (rules.has(type) ? differences(p, rules.get(type), type) : [`the rule ${type} is missing`])),
  ].map((l) => `${want.name}: ${l}`);
}

export class Unread extends Error {}
// Why a call failed, in words that can't hold the token: a network library may quote the header it refused.
export function reason(e) {
  if (/timeout|timed out|abort/i.test(`${e?.name} ${e?.message}`)) return "it timed out";
  const code = String(e?.cause?.code ?? e?.code ?? e?.message);
  return `no answer (${/^[A-Z][A-Z0-9_]{2,40}$/.test(code) ? code : e?.name ?? "error"})`;
}
class NoPlan extends Error {}

// Reads and compares. get(path) returns { status, body } or throws. Returns { code, lines }: lines are what may be shown.
export async function run({ file, record, register = "", get, repo, today, ci = true, health = false, wait = 2000 }) {
  const found = [], notes = [], hidden = [];   // found: fails; notes: doesn't; hidden: only for who may see the detail
  let open = true;   // whether others may read this output, until the host says the repository is private
  const bad = fileProblems(file, today);
  if (bad.length) return { code: 1, lines: bad.map((p) => `Problem: ${p}`) };
  const f = JSON.parse(file);
  const ask = async (path) => {
    for (let n = 1; ; n++) {
      try {
        const r = await get(path);
        if (r.status === 200) return r.body;
        if (r.status === 403 && /upgrade to github|make this repository public/i.test(r.body?.message ?? "")) throw new NoPlan();
        throw new Unread(r.status >= 300 && r.status < 400 ? `it answered ${r.status}: the repository has moved, so give its new name with --repo` : `it answered ${r.status}`);
      } catch (e) {
        if (e instanceof NoPlan || n === 2) throw e;
        await new Promise((ok) => setTimeout(ok, wait));
      }
    }
  };
  try {
    const about = await ask(`/repos/${repo}`);
    if (!plain(about) || typeof about.private !== "boolean" || typeof about.default_branch !== "string") throw new Unread("its answer about the repository isn't complete");
    open = !about.private;
    if (about.default_branch !== "main") found.push(`The default branch is ${about.default_branch}, not main: a ruleset for "the default branch" no longer protects main`);
    const list = [];
    for (let page = 1; ; page++) {
      if (page > MAX_PAGES) throw new Unread(`it lists more than ${MAX_PAGES} pages of rulesets`);
      const more = await ask(`/repos/${repo}/rulesets?per_page=100&page=${page}`);
      if (!Array.isArray(more)) throw new Unread("its list of rulesets isn't a list");
      if (!more.length) break;
      list.push(...more);
    }
    if (!list.length) found.push("Couldn't compare: the code host lists no ruleset at all. Either none exists, or this token can't see them");
    else for (const want of f.rulesets) {
      const same = list.filter((r) => r?.name === want.name);
      if (!same.length) { found.push(`${want.name}: this ruleset is missing`); continue; }
      let least = null;
      for (const { id } of same) {
        const live = await ask(`/repos/${repo}/rulesets/${id}`);
        if (!plain(live) || !Array.isArray(live.rules) || !strings(live.conditions?.ref_name?.include) || !strings(live.conditions?.ref_name?.exclude)) throw new Unread("its answer about a ruleset doesn't say which branches or tags it covers, or its rules");
        const d = compare(want, live, about.default_branch);
        const who = Array.isArray(live.bypass_actors) ? (live.bypass_actors.map((a) => `${a?.actor_type} ${a?.actor_id ?? ""} (${a?.bypass_mode})`.replace("  ", " ")).join(", ") || "nobody") : "not visible to this token";
        const more = live.rules.map((r) => r.type).filter((t) => !(t in want.rules));
        if (!least || d.length < least.d.length) least = { d, who, more };
      }
      found.push(...least.d);
      hidden.push(`${want.name}: who may bypass it: ${least.who}. It should be: ${want.bypass}`);
      if (least.more.length) notes.push(`${want.name}: it also has rules nobody declared: ${least.more.join(", ")}`);
    }
    for (const r of list) if (!f.rulesets.some((w) => w.name === r?.name)) notes.push(`a ruleset nobody declared: ${r?.name}`);
  } catch (e) {
    if (e instanceof NoPlan) {
      // Free private repositories have none. That's a risk the owner accepts for a while, never a match.
      const named = (v) => (String(v.reason ?? "").match(/\bR-\d+\b/g) ?? []).find((id) => new RegExp(`^\\|\\s*${id}\\s*\\|`, "m").test(register));
      const x = (Array.isArray(record?.exceptions) ? record.exceptions : []).find((v) => v?.rule === NO_RULESETS && typeof v.expires === "string" && v.expires >= today && named(v));
      if (!x) return done(1, [`Problem: Not available: this repository's plan has no rulesets, so nothing protects main. Upgrade the plan, or record a risk in ${REGISTER} and an exception in .playbook.json with the rule "${NO_RULESETS}", an expiry, and the risk's ID in its reason`]);
      return done(0, [`Not available: this repository's plan has no rulesets (exception ${x.id}, ${named(x)}, until ${x.expires}). Nothing was compared.`]);
    }
    // Any other failure is the program's own or the network's. Its words hold no setting.
    const why = e instanceof Unread ? e.message : reason(e);
    return done(1, [`Problem: Couldn't read the code host's settings: ${why}. Nothing was compared, so this isn't a match. Run it again; if it lasts, check the token and the host's status page.`]);
  }
  const short = ci && open;
  if (!found.length) return done(0, [`The code host's settings match ${FILE} (${f.rulesets.length} rulesets).`, ...(short ? (notes.length ? [`Warning: ${DIFFER}`] : []) : [...notes.map((n) => `Warning: ${n}`), ...hidden])]);
  return done(1, short ? [`Problem: ${DIFFER} ${ORDER}`] : [...found.map((l) => `Problem: ${l}`), ...notes.map((n) => `Warning: ${n}`), ...hidden, ORDER]);

  function done(code, lines) {
    if (!health) return { code, lines };
    const late = byHandItems(f, today).filter((x) => x.due < today).map((x) => `Problem: ${x.what} since ${x.due}. Check it, then write the new date in ${FILE}`);
    return { code: late.length ? 1 : code, lines: [...lines, ...late] };
  }
}

// The host's API, with this job's token. Redirects aren't followed: the token goes to one host only.
export function host({ base, token, until = Date.now() + ALL_MS, ms = CALL_MS }) {
  return async (path) => {
    if (/\s/.test(token ?? "")) throw new Unread("GH_TOKEN holds a space or a line break");
    const left = Math.min(ms, until - Date.now());
    if (left <= 0) throw new Error("timed out");
    const r = await fetch(base + path, { redirect: "manual", signal: AbortSignal.timeout(left), headers: { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "playbook-platform-drift", ...(token ? { authorization: `Bearer ${token}` } : {}) } });
    const text = await r.text();
    let body = null;
    try { body = JSON.parse(text); } catch { if (r.status === 200) throw new Unread("its answer isn't JSON"); }
    return { status: r.status, body };
  };
}

const read = (f) => (existsSync(join(ROOT, f)) ? readFileSync(join(ROOT, f), "utf8") : null);
async function main(args) {
  const health = args[0] === "--health" && args.length === 1, named = args.length === 3 && args[1] === "--repo";
  if (!health && !(args[0] === "--compare" && (args.length === 1 || named))) { console.error("usage: node scripts/platform-drift.mjs --compare [--repo owner/name] | --health"); return 2; }
  const ci = process.env.GITHUB_ACTIONS === "true", record = JSON.parse(read(".playbook.json") ?? "{}");
  if ((ci || health) && record.optIns?.platformDrift !== true) { console.log("- guard:platform-drift: off. It waits for optIns.platformDrift in .playbook.json."); return 0; }
  let repo = named ? args[2] : process.env.GITHUB_REPOSITORY;
  if (!repo) try { repo = /github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(execFileSync("git", ["remote", "get-url", "origin"], { cwd: ROOT, encoding: "utf8" }).trim())?.[1]; } catch { /* named below */ }
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? "")) { console.error("Which repository? Give it with --repo owner/name."); return 2; }
  const { code, lines } = await run({ file: read(FILE), record, register: read(REGISTER) ?? "", repo, ci, health, today: new Date().toISOString().slice(0, 10), get: host({ base: process.env.GITHUB_API_URL || "https://api.github.com", token: process.env.GH_TOKEN }) });
  for (const l of lines) console.log(l);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, ["### Platform settings", ...lines.map((l) => `- ${l}`), ""].join("\n"));
  return code;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
