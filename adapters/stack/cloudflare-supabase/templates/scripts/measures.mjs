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
import { host, reason, Unread } from "./platform-drift.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const HOUR = 3600000, DAY = 24 * HOUR;
export const DAYS = 90, LABEL = "incident", FULL_STEP = "npm run check", RUNS = 50, LOOK = 200;
const MAX_PAGES = 20;

export const median = (l) => { const s = [...l].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const span = (ms) => (ms < HOUR ? `${Math.round(ms / 60000)} minutes` : ms < 2 * DAY ? `${(ms / HOUR).toFixed(1)} hours` : `${(ms / DAY).toFixed(1)} days`);
const count = (n, what) => `${n} ${what}${n === 1 ? "" : "s"}`;
const share = (part, all) => `${Math.round((100 * part.length) / all.length)}% (${part.length} of ${count(all.length, "release")})`;

// The five measures and the check's duration, as lines. history: { moves, started } or { unread }; incidents and checks:
// a list, or { unread }. A move is one commit production took: { at, tag or null, commits: [times of the commits it's the
// first to ship, the bot's left out], ships (whether there are any), older (its commit is older than the one live before) }.
// Either list may carry .ignored: what was left out, and why.
export function measure({ history, incidents, checks, to }) {
  const from = to - DAYS * DAY, out = [], notes = [], line = (name, text) => out.push(`${name}: ${text}`);
  const unread = (x) => `couldn't read (${x.unread})`;
  if (history.unread) for (const n of ["Lead time", "Deployment frequency", "Change failure rate", "Rework rate"]) line(n, unread(history));
  else {
    const releases = history.moves.filter((m) => m.tag && m.at >= from && m.at <= to), none = "no data (no release in the period)";
    const all = releases.flatMap((r) => r.commits.map((c) => r.at - c)), lead = all.filter((ms) => ms >= 0), shipping = releases.filter((r) => r.ships);
    line("Lead time", lead.length ? `${span(median(lead))} (median of ${count(lead.length, "commit")})` : all.length ? "no data (every new commit is dated after its release)" : releases.length ? "no data (no release shipped a new commit)" : none);
    if (all.length > lead.length) notes.push(`${count(all.length - lead.length, "commit")} dated after the release that shipped it: left out of the lead time.`);
    // A project younger than the period is counted from its first commit, and from a week at least.
    const weeks = Math.max(to - Math.max(from, history.started), 7 * DAY) / (7 * DAY);
    line("Deployment frequency", releases.length ? `${(shipping.length / weeks).toFixed(1)} a week (${count(shipping.length, "release")} with a new commit, in ${weeks.toFixed(1)} weeks)` : none);
    if (incidents.unread) for (const n of ["Change failure rate", "Rework rate"]) line(n, unread(incidents));
    else if (!releases.length) for (const n of ["Change failure rate", "Rework rate"]) line(n, none);
    else {
      const failed = new Set();
      let lost = 0;   // incidents whose release isn't known: there's then no share to give, least of all 0%
      for (const i of incidents.filter((x) => x.opened >= from && x.opened <= to)) {
        const live = history.moves.filter((m) => m.at <= i.opened).at(-1);
        if (!live) notes.push(`Incident #${i.number} was opened before anything was released: not in the change failure rate.`);
        else if (live.at < from) notes.push(`Incident #${i.number} was opened under ${live.tag ?? "a commit no trusted tag records"}, released before the period: not in the change failure rate.`);
        else if (!live.tag) { lost++; notes.push(`Incident #${i.number} was opened while a commit no trusted tag records was live: it can't be placed.`); }
        else failed.add(live);
      }
      line("Change failure rate", lost ? `couldn't work out (${count(lost, "incident")} can't be placed; ${failed.size} of ${count(releases.length, "tagged release")} failed)` : `${share([...failed], releases)}${failed.size ? "" : `: no issue the owner labelled "${LABEL}" was opened under them`}`);
      const rework = releases.filter((r) => r.older || incidents.some((i) => i.opened <= r.at && (i.closed === null || i.closed > r.at)));
      line("Rework rate", `${share(rework, releases)}: rollbacks, and releases shipped while an incident was open. It misses a fix shipped after its incident was closed.`);
    }
    for (const m of history.moves) if (!m.tag && m.at >= from && m.at <= to) notes.push(`Production moved on ${new Date(m.at).toISOString().slice(0, 10)} with no trusted tag (commit ${m.commit?.slice(0, 12) ?? "unknown"}): not counted as a release. If it was one, tag it (the release runbook).`);
    notes.push(...(history.ignored ?? []));
  }
  if (incidents.unread) line("Recovery time", unread(incidents));
  else {
    // One open at any time in the period counts, whenever it was opened: the longest is the worst.
    const mine = incidents.filter((i) => i.opened <= to && (i.opened >= from || i.closed === null || i.closed >= from)), closed = mine.filter((i) => i.closed !== null), still = mine.length - closed.length;
    line("Recovery time", !mine.length ? "no data (no incident in the period)" : `${closed.length ? `${span(median(closed.map((i) => i.closed - i.opened)))} (median of ${count(closed.length, "incident")})` : ""}${closed.length && still ? "; " : ""}${still ? `${still} unresolved` : ""}`);
  }
  if (!incidents.unread) notes.push(...(incidents.ignored ?? []));
  line("Full check's duration", checks.unread ? unread(checks) : checks.length ? `${span(median(checks))} (median of ${count(checks.length, "full run")})` : `no data (no full run in the period, among the newest ${LOOK})`);
  return [...out, ...notes.map((n) => `Note: ${n}`)];
}

// Production's moves, from git. bot: the name the workflows commit with.
export function readHistory(git, bot) {
  const ok = (args) => { try { return git(args).trim(); } catch { return null; } };
  if (ok(["rev-parse", "--is-shallow-repository"]) !== "false") return { unread: "this clone has only part of the history: git fetch --unshallow origin" };
  const main = ok(["rev-parse", "--verify", "--quiet", "origin/main^{commit}"]), production = ok(["rev-parse", "--verify", "--quiet", "origin/production^{commit}"]);
  if (!main || !production) return { unread: `origin/${main ? "production" : "main"} isn't here: git fetch origin --tags` };
  const remote = ok(["ls-remote", "origin", "refs/heads/production", "refs/heads/main", "refs/tags/v*"]);
  if (!remote) return { unread: "the remote didn't say what's newest" };
  for (const [ref, have] of [["production", production], ["main", main]]) if (!remote.includes(`${have}\trefs/heads/${ref}`)) return { unread: `origin/${ref} here isn't the newest: git fetch origin --tags` };
  const theirs = new Map(remote.split("\n").map((l) => l.split("\t")).filter(([, ref]) => ref?.startsWith("refs/tags/") && !ref.endsWith("^{}")).map(([sha, ref]) => [ref.slice(10), sha]));
  for (const [t, sha] of theirs) if (ok(["rev-parse", "--verify", "--quiet", `refs/tags/${t}`]) !== sha) return { unread: `tag ${t} isn't here as the remote has it: git fetch origin --tags --force` };
  try {
    const lines = (args) => git(args).split("\n").filter(Boolean);
    const own = lines(["rev-list", "--first-parent", "--reverse", "--timestamp", "origin/production", "^origin/main"]).map((l) => l.split(" "));
    const tags = new Map(), ignored = [], all = lines(["tag", "--no-column", "-l", "v*"]);
    for (const t of all) {
      const at = ok(["rev-parse", `refs/tags/${t}^{commit}`]);
      if (!theirs.has(t)) ignored.push(`Tag ${t} is left out: the remote doesn't have it.`);
      else if (!/^v\d+\.\d+\.\d+$/.test(t)) ignored.push(`Tag ${t} is left out: it isn't a version.`);
      else if (!own.some(([, c]) => c === at)) ignored.push(`Tag ${t} is left out: it isn't on one of production's own commits, so it proves no release.`);
      else tags.set(at, t);
    }
    // What was live before production's first own commit wasn't shipped by a release.
    const moves = [], start = own.length ? ok(["rev-parse", "--verify", "--quiet", `${own[0][1]}^1`]) : null, seen = start ? [start] : [];
    let before = null;
    for (const [at, merge] of own) {
      const sha = ok(["rev-parse", "--verify", "--quiet", `${merge}^2`]) || merge;
      const fresh = lines(["log", "--no-show-signature", "--no-merges", "--format=%ct%x09%an", sha, "--not", ...seen, "--"]).map((l) => l.split("\t"));
      const commits = fresh.filter(([, who]) => who !== bot && who !== `${bot}[bot]`).map(([t]) => t * 1000), tag = tags.get(merge) ?? null;
      seen.push(sha);
      // The data gate publishes to production without a release: the last release is still the live one. A release is a merge.
      if (!tag && sha === merge && fresh.length && !commits.length) continue;
      const older = before !== null && before !== sha && ok(["merge-base", "--is-ancestor", sha, before]) !== null;
      moves.push({ at: at * 1000, commit: merge, tag, commits, ships: commits.length > 0, older });
      before = sha;
    }
    if (moves.length && !all.length) return { unread: "production moved, and no release tag records it" };
    const first = lines(["rev-list", "--max-parents=0", "--timestamp", "origin/main"]).map((l) => Number(l.split(" ")[0]) * 1000);
    return { moves, started: Math.min(...first), ignored };
  } catch (e) { return { unread: `git failed: ${String(e.message).split("\n")[0].slice(0, 80)}` }; }
}

const why = (e) => ({ unread: e instanceof Unread ? e.message : reason(e) });
async function ask(get, path) {
  for (let n = 1; ; n++) try { const r = await get(path); if (r.status !== 200) throw new Unread(`the code host answered ${r.status}`); return r.body; } catch (e) { if (n === 2) throw e; }
}
async function pages(get, path, list = (b) => b, enough = () => false) {
  const out = [];
  for (let page = 1; ; page++) {
    if (page > MAX_PAGES) throw new Unread(`more than ${MAX_PAGES} pages`);
    const more = list(await ask(get, `${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`));
    if (!Array.isArray(more)) throw new Unread("the code host's answer isn't a list");
    out.push(...more);
    if (!more.length || enough(out)) return out;
  }
}
// The issues the owner labelled as incidents: { number, opened, closed or null }. The rest are named in .ignored. closed_at is the last close; a
// reopened issue has none.
export async function readIncidents(get, repo, owner) {
  try {
    const out = Object.assign([], { ignored: [] });
    for (const i of (await pages(get, `/repos/${repo}/issues?labels=${LABEL}&state=all`)).filter((x) => !x.pull_request)) {
      const by = (await pages(get, `/repos/${repo}/issues/${i.number}/events`)).filter((e) => e.event === "labeled" && e.label?.name?.toLowerCase() === LABEL).at(-1)?.actor?.login;
      if (by?.toLowerCase() === owner.toLowerCase()) out.push({ number: i.number, opened: Date.parse(i.created_at), closed: i.state === "closed" ? Date.parse(i.closed_at) : null });
      else out.ignored.push(`Issue #${i.number} is left out of every figure: the owner didn't put the label "${LABEL}" on it.`);
    }
    return out;
  } catch (e) { return why(e); }
}
// How long the newest full checks took, at most RUNS of them: the runs whose own check step ran. On a draft or a docs-only change it's skipped.
export async function readChecks(get, repo, to) {
  try {
    const since = new Date(to - DAYS * DAY).toISOString().slice(0, 10), kept = (r) => r.status === "completed" && !["cancelled", "skipped"].includes(r.conclusion), out = [];
    const runs = (await pages(get, `/repos/${repo}/actions/workflows/ci.yml/runs?created=%3E%3D${since}`, (b) => b?.workflow_runs, (l) => l.filter(kept).length >= LOOK)).filter(kept).slice(0, LOOK);
    for (const r of runs) {
      if (out.length === RUNS) break;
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
