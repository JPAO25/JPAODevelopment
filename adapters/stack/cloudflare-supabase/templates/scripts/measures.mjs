#!/usr/bin/env node
// The delivery measures, computed from the record (playbook: core/process/scaling-and-measurement.md; ADR-0004 rules 12
// and 13). It only reads: git's history and tags here, and the code host's issues and runs. No figure is a target or a gate.
//
//   git fetch origin --tags && GH_TOKEN=$(gh auth token) node scripts/measures.mjs [--repo owner/name]
//
// The last 90 days. A release counts only when its tag sits on one of production's own commits, which only the bot can
// write; it's live from that commit's time, not from the tag's. An incident counts only when the owner put the label
// "incident" on the issue. Every figure prints with its count, or "no data", or "couldn't read": never a false 0.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { host } from "./platform-drift.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const HOUR = 3600000, DAY = 24 * HOUR;
export const DAYS = 90, LABEL = "incident", FULL_STEP = "npm run check", RUNS = 50;
const MAX_PAGES = 20;

export const median = (l) => { const s = [...l].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const span = (ms) => (ms < HOUR ? `${Math.round(ms / 60000)} minutes` : ms < 2 * DAY ? `${(ms / HOUR).toFixed(1)} hours` : `${(ms / DAY).toFixed(1)} days`);
const count = (n, what) => `${n} ${what}${n === 1 ? "" : "s"}`;
const share = (part, all) => `${Math.round((100 * part.length) / all.length)}% (${part.length} of ${count(all.length, "release")})`;

// The five measures and the check's duration, as lines. history: { moves, started } or { unread }; incidents and checks:
// a list, or { unread }. A move is one commit production took: { at, tag or null, commits: [times of the commits it's the
// first to ship, the bot's left out], ships (whether it ships any new commit), older (its commit is older than the one live before) }.
export function measure({ history, incidents, checks, to }) {
  const from = to - DAYS * DAY, out = [], notes = [], line = (name, text) => out.push(`${name}: ${text}`);
  const unread = (x) => `couldn't read (${x.unread})`;
  if (history.unread) for (const n of ["Lead time", "Deployment frequency", "Change failure rate", "Rework rate"]) line(n, unread(history));
  else {
    const releases = history.moves.filter((m) => m.tag && m.at >= from && m.at <= to), none = "no data (no release in the period)";
    const lead = releases.flatMap((r) => r.commits.map((c) => r.at - c)), shipping = releases.filter((r) => r.ships);
    line("Lead time", lead.length ? `${span(median(lead))} (median of ${count(lead.length, "commit")})` : releases.length ? "no data (no release shipped a new commit)" : none);
    // A project younger than the period is counted from its first commit, and from a week at least.
    const weeks = Math.max(to - Math.max(from, history.started), 7 * DAY) / (7 * DAY);
    line("Deployment frequency", releases.length ? `${(shipping.length / weeks).toFixed(1)} a week (${count(shipping.length, "release")} with a new commit, in ${weeks.toFixed(1)} weeks)` : none);
    if (incidents.unread) for (const n of ["Change failure rate", "Rework rate"]) line(n, unread(incidents));
    else if (!releases.length) for (const n of ["Change failure rate", "Rework rate"]) line(n, none);
    else {
      const failed = new Set();
      for (const i of incidents.filter((x) => x.opened >= from && x.opened <= to)) {
        const live = history.moves.filter((m) => m.at <= i.opened).at(-1);
        if (!live) notes.push(`Incident #${i.number} was opened before anything was released: not in the change failure rate.`);
        else if (!live.tag) notes.push(`Incident #${i.number} was opened while a commit no trusted tag records was live: not in the change failure rate.`);
        else if (live.at < from) notes.push(`Incident #${i.number} was opened under ${live.tag}, released before the period: not in the change failure rate.`);
        else failed.add(live);
      }
      line("Change failure rate", share([...failed], releases));
      const rework = releases.filter((r) => r.older || incidents.some((i) => i.opened <= r.at && (i.closed === null || i.closed > r.at)));
      line("Rework rate", `${share(rework, releases)}: rollbacks, and releases shipped while an incident was open. It misses a fix shipped after its incident was closed.`);
    }
    for (const m of history.moves) if (!m.tag && m.at >= from && m.at <= to) notes.push(`Production moved on ${new Date(m.at).toISOString().slice(0, 10)} with no trusted tag: not counted as a release. If it was one, tag it (the release runbook).`);
    notes.push(...(history.ignored ?? []));
  }
  if (incidents.unread) line("Recovery time", unread(incidents));
  else {
    const mine = incidents.filter((i) => i.opened >= from && i.opened <= to), closed = mine.filter((i) => i.closed !== null), still = mine.length - closed.length;
    line("Recovery time", !mine.length ? "no data (no incident in the period)" : `${closed.length ? `${span(median(closed.map((i) => i.closed - i.opened)))} (median of ${count(closed.length, "incident")})` : ""}${closed.length && still ? "; " : ""}${still ? `${still} unresolved` : ""}`);
  }
  line("Full check's duration", checks.unread ? unread(checks) : checks.length ? `${span(median(checks))} (median of ${count(checks.length, "full run")})` : "no data (no full run in the period)");
  return [...out, ...notes.map((n) => `Note: ${n}`)];
}

// Production's moves, from git. bot: the name the workflows commit with.
export function readHistory(git, bot) {
  const ok = (args) => { try { return git(args).trim(); } catch { return null; } };
  if (ok(["rev-parse", "--is-shallow-repository"]) !== "false") return { unread: "this clone has only part of the history: git fetch --unshallow origin" };
  const main = ok(["rev-parse", "--verify", "--quiet", "origin/main^{commit}"]), production = ok(["rev-parse", "--verify", "--quiet", "origin/production^{commit}"]);
  if (!main || !production) return { unread: `origin/${main ? "production" : "main"} isn't here: git fetch origin --tags` };
  const remote = ok(["ls-remote", "origin", "refs/heads/production", "refs/heads/main"]);
  if (!remote) return { unread: "the remote didn't say what's newest" };
  for (const [ref, have] of [["production", production], ["main", main]]) if (!remote.includes(`${have}\trefs/heads/${ref}`)) return { unread: `origin/${ref} here isn't the newest: git fetch origin --tags` };
  try {
    const lines = (args) => git(args).split("\n").filter(Boolean);
    const own = lines(["rev-list", "--first-parent", "--reverse", "--timestamp", "origin/production", "^origin/main"]).map((l) => l.split(" "));
    const tags = new Map(), ignored = [], all = lines(["tag", "-l", "v*"]);
    for (const t of all) {
      const at = ok(["rev-parse", `${t}^{commit}`]);
      if (!/^v\d+\.\d+\.\d+$/.test(t)) ignored.push(`Tag ${t} is left out: it isn't a version.`);
      else if (!own.some(([, c]) => c === at)) ignored.push(`Tag ${t} is left out: it isn't on one of production's own commits, so it proves no release.`);
      else tags.set(at, t);
    }
    if (own.length && !all.length) return { unread: "no release tag is here: git fetch origin --tags" };
    const moves = [], seen = [];
    let before = null;
    for (const [at, merge] of own) {
      const sha = ok(["rev-parse", "--verify", "--quiet", `${merge}^2`]) || merge;
      const fresh = lines(["log", "--no-merges", "--format=%ct%x09%an", sha, "--not", ...seen, "--"]).map((l) => l.split("\t"));
      const older = before !== null && before !== sha && ok(["merge-base", "--is-ancestor", sha, before]) !== null;
      moves.push({ at: at * 1000, tag: tags.get(merge) ?? null, commits: fresh.filter(([, who]) => who !== bot && who !== `${bot}[bot]`).map(([t]) => t * 1000), ships: fresh.length > 0, older });
      seen.push(sha); before = sha;
    }
    const first = lines(["rev-list", "--max-parents=0", "--timestamp", "origin/main"]).map((l) => Number(l.split(" ")[0]) * 1000);
    return { moves, started: Math.min(...first), ignored };
  } catch (e) { return { unread: `git failed: ${String(e.message).split("\n")[0].slice(0, 80)}` }; }
}

const why = (e) => ({ unread: /timed? ?out|abort/i.test(`${e?.name} ${e?.message}`) ? "it timed out" : String(e?.cause?.code ?? e?.message).slice(0, 80) });
async function ask(get, path) {
  for (let n = 1; ; n++) try { const r = await get(path); if (r.status !== 200) throw new Error(`the code host answered ${r.status}`); return r.body; } catch (e) { if (n === 2) throw e; }
}
async function pages(get, path, list = (b) => b, enough = () => false) {
  const out = [];
  for (let page = 1; ; page++) {
    if (page > MAX_PAGES) throw new Error(`more than ${MAX_PAGES} pages`);
    const more = list(await ask(get, `${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`));
    if (!Array.isArray(more)) throw new Error("the code host's answer isn't a list");
    out.push(...more);
    if (!more.length || enough(out)) return out;
  }
}
// The issues the owner labelled as incidents: { number, opened, closed or null }. closed_at is the last close; a
// reopened issue has none.
export async function readIncidents(get, repo, owner) {
  try {
    const out = [];
    for (const i of (await pages(get, `/repos/${repo}/issues?labels=${LABEL}&state=all`)).filter((x) => !x.pull_request)) {
      const by = (await pages(get, `/repos/${repo}/issues/${i.number}/events`)).filter((e) => e.event === "labeled" && e.label?.name === LABEL).at(-1)?.actor?.login;
      if (by?.toLowerCase() === owner.toLowerCase()) out.push({ number: i.number, opened: Date.parse(i.created_at), closed: i.state === "closed" ? Date.parse(i.closed_at) : null });
    }
    return out;
  } catch (e) { return why(e); }
}
// How long the newest full checks took: the runs whose own check step ran. On a draft or a docs-only change it's skipped.
export async function readChecks(get, repo, to) {
  try {
    const since = new Date(to - DAYS * DAY).toISOString().slice(0, 10), kept = (r) => r.status === "completed" && !["cancelled", "skipped"].includes(r.conclusion), out = [];
    const runs = (await pages(get, `/repos/${repo}/actions/workflows/ci.yml/runs?created=%3E%3D${since}`, (b) => b?.workflow_runs, (l) => l.filter(kept).length >= RUNS)).filter(kept).slice(0, RUNS);
    for (const r of runs) {
      const job = (await ask(get, `/repos/${repo}/actions/runs/${r.id}/jobs?per_page=100`))?.jobs?.find((j) => j.name === "check");
      if (["success", "failure"].includes(job?.steps?.find((s) => s.name === FULL_STEP)?.conclusion)) out.push(Date.parse(job.completed_at) - Date.parse(job.started_at));
    }
    return out;
  } catch (e) { return why(e); }
}

async function main(args) {
  if (args.length && !(args.length === 2 && args[0] === "--repo")) { console.error("usage: node scripts/measures.mjs [--repo owner/name]"); return 2; }
  const git = (a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 28, timeout: 60000 });
  const values = existsSync(join(ROOT, ".playbook.json")) ? JSON.parse(readFileSync(join(ROOT, ".playbook.json"), "utf8")).values ?? {} : {};
  let repo = args[1] ?? process.env.GITHUB_REPOSITORY;
  if (!repo) try { repo = /github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(git(["remote", "get-url", "origin"]).trim())?.[1]; } catch { /* named below */ }
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? "")) { console.error("Which repository? Give it with --repo owner/name."); return 2; }
  const to = Date.now(), get = host({ base: process.env.GITHUB_API_URL || "https://api.github.com", token: process.env.GH_TOKEN, until: to + 5 * 60000, ms: 15000 });
  const [incidents, checks] = await Promise.all([readIncidents(get, repo, values.OWNER ?? repo.split("/")[0]), readChecks(get, repo, to)]);
  console.log(`Delivery measures, ${new Date(to - DAYS * DAY).toISOString().slice(0, 10)} to ${new Date(to).toISOString().slice(0, 10)}`);
  for (const l of measure({ history: readHistory(git, values.BOT_LOGIN ?? ""), incidents, checks, to })) console.log(l);
  return 0;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
