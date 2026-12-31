// guard:measures (playbook: core/process/scaling-and-measurement.md; ADR-0004 rules 12 and 13). Each figure of
// scripts/measures.mjs against an answer worked out by hand, written beside it. A figure it can't work out says so.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { measure, median, readChecks, readHistory, readIncidents } from "../scripts/measures.mjs";

const H = 3600000, D = 24 * H, TO = Date.parse("2027-03-31T00:00:00Z"), ago = (days, hours = 0) => TO - days * D + hours * H;
const release = (tag, days, more = {}) => ({ at: ago(days), tag, commits: [], ships: false, older: false, ...more });
const NONE = { moves: [], started: ago(28), ignored: [] };
const figures = (over) => { const lines = measure({ history: NONE, incidents: [], checks: [], to: TO, ...over }); return { line: (n) => lines.find((l) => l.startsWith(`${n}: `))?.slice(n.length + 2), notes: lines.filter((l) => l.startsWith("Note: ")), lines }; };
// Four weekly releases, A, B, A, B, from a project that began 28 days ago. Each new one ships one fix, merged an hour before.
const ABAB = { started: ago(28), ignored: [], moves: [release("v1.0.0", 28, { ships: true, commits: [ago(28, -1)] }), release("v1.1.0", 21, { ships: true, commits: [ago(21, -1)] }), release("v1.1.1", 14, { older: true }), release("v1.1.2", 7)] };

test("guard:measures: releases A, B, A, B, with no incident", () => {
  const f = figures({ history: ABAB });
  assert.equal(f.line("Lead time"), "1.0 hours (median of 2 commits)");                                  // 1 h and 1 h
  assert.equal(f.line("Deployment frequency"), "0.5 a week (2 releases with a new commit, in 4.0 weeks)"); // the returns to A and B ship nothing new
  assert.equal(f.line("Change failure rate"), '0% (0 of 4 releases): no issue the owner labelled "incident" was opened under them');
  assert.match(f.line("Rework rate"), /^25% \(1 of 4 releases\): .*misses a fix shipped after its incident was closed/); // back to A is a rollback; the return to B isn't
  assert.equal(f.line("Recovery time"), "no data (no incident in the period)");
  assert.deepEqual(f.notes, []);
});

test("guard:measures: incidents, closed with no release, two under one release, and one still open", () => {
  const two = [{ number: 1, opened: ago(20), closed: ago(19) }, { number: 2, opened: ago(20, 2), closed: ago(15) }];
  let f = figures({ history: ABAB, incidents: two });
  assert.equal(f.line("Change failure rate"), "25% (1 of 4 releases)", "v1.1.0 failed once, not twice");
  assert.equal(f.line("Recovery time"), "3.0 days (median of 2 incidents)");   // 24 h and 118 h: 71 h
  assert.match(f.line("Rework rate"), /^25% \(1 of 4/, "both were closed before the next release");
  f = figures({ history: ABAB, incidents: [...two, { number: 3, opened: ago(13), closed: null }] });
  assert.equal(f.line("Change failure rate"), "50% (2 of 4 releases)");        // v1.1.0 and v1.1.1
  assert.equal(f.line("Recovery time"), "3.0 days (median of 2 incidents); 1 unresolved");
  assert.match(f.line("Rework rate"), /^50% \(2 of 4/);                         // the rollback, and v1.1.2 while #3 was open
  // Undone at once by a rollback, and fixed for good later: it recovered when the issue was closed.
  f = figures({ history: ABAB, incidents: [{ number: 4, opened: ago(14, -2), closed: ago(14, 1) }] });
  assert.equal(f.line("Recovery time"), "3.0 hours (median of 1 incident)");
  assert.match(f.line("Rework rate"), /^25% \(1 of 4/, "the rollback shipped during it, and counts once");
  f = figures({ history: ABAB, incidents: [{ number: 5, opened: ago(13), closed: null }] });
  assert.equal(f.line("Recovery time"), "1 unresolved");
});

test("guard:measures: what can't be placed is said, and never counted", () => {
  const old = release("v0.9.0", 100, { ships: true, commits: [ago(101)] }), bare = release(null, 10);
  const f = figures({ history: { started: ago(200), ignored: ["Tag x is left out"], moves: [old, ABAB.moves[1], bare] }, incidents: [{ number: 6, opened: ago(30), closed: ago(29) }, { number: 7, opened: ago(9), closed: ago(8) }, { number: 8, opened: ago(120), closed: ago(119) }] });
  assert.equal(f.line("Lead time"), "1.0 hours (median of 1 commit)");
  assert.equal(f.line("Deployment frequency"), "0.1 a week (1 release with a new commit, in 12.9 weeks)");   // 90 days
  assert.equal(f.line("Change failure rate"), "couldn't work out (1 incident can't be placed; 0 of 1 tagged release failed)");
  assert.equal(f.line("Recovery time"), "24.0 hours (median of 2 incidents)", "#8 is from before the period");
  assert.equal(figures({ history: ABAB, incidents: [{ number: 8, opened: ago(120), closed: null }] }).line("Recovery time"), "1 unresolved", "one still open is never too old to count");
  assert.equal(figures({ history: ABAB, incidents: [{ number: 8, opened: ago(120), closed: ago(1) }] }).line("Recovery time"), "119.0 days (median of 1 incident)", "nor does closing it make it vanish");
  const early = figures({ history: { ...ABAB, moves: [release("v1.0.0", 28, { ships: true, commits: [ago(28, -1), ago(28, 5)] })] } });
  assert.equal(early.line("Lead time"), "1.0 hours (median of 1 commit)"); assert.match(early.notes[0], /1 commit dated after the release/);
  assert.match(figures({ history: { ...ABAB, moves: [release("v1.0.0", 28, { ships: true, commits: [ago(28, 5)] })] } }).line("Lead time"), /every new commit is dated after/);
  assert.match(figures({ history: { ...ABAB, moves: [release(null, 100), release("v1.1.0", 5)] }, incidents: [{ number: 6, opened: ago(30), closed: ago(29) }] }).line("Change failure rate"), /^0% \(0 of 1/, "one under a move from before the period is only left out");
  assert.equal(f.notes.length, 4, f.notes.join("\n"));
  assert.match(f.notes[0], /#6 was opened under v0\.9\.0, released before the period/);
  assert.match(f.notes[1], /#7 was opened while a commit no trusted tag records was live/);
  assert.match(f.notes[2], /moved on 2027-03-21 with no trusted tag/);
  assert.match(figures({ history: { ...ABAB }, incidents: [{ number: 9, opened: ago(29), closed: null }] }).notes[0], /before anything was released/);
});

test("guard:measures: no data and couldn't read are never a zero", () => {
  const none = figures({});
  for (const n of ["Lead time", "Deployment frequency", "Change failure rate", "Rework rate", "Recovery time", "Full check's duration"]) assert.match(none.line(n), /^no data \(/, n);
  assert.match(figures({ history: { ...ABAB, moves: ABAB.moves.slice(2) } }).line("Lead time"), /^no data \(no release shipped/);
  const git = figures({ history: { unread: "shallow" } });
  for (const n of ["Lead time", "Deployment frequency", "Change failure rate", "Rework rate"]) assert.equal(git.line(n), "couldn't read (shallow)");
  assert.match(git.line("Recovery time"), /^no data/);
  const host = figures({ history: ABAB, incidents: { unread: "403" }, checks: { unread: "403" } });
  for (const n of ["Change failure rate", "Rework rate", "Recovery time", "Full check's duration"]) assert.equal(host.line(n), "couldn't read (403)");
  assert.match(host.line("Lead time"), /^1\.0 hours/);
  assert.equal(median([3, 1, 2]), 2); assert.equal(median([4, 1, 2, 3]), 2.5);
});

// The code host, from a table of paths. A page past the last is empty.
const api = (table) => { const calls = []; return Object.assign(async (path) => { calls.push(path); const k = Object.keys(table).find((x) => path.startsWith(x)); const v = table[k]; if (typeof v === "number") return { status: v, body: {} }; const page = Number(/[?&]page=(\d+)/.exec(path)?.[1] ?? 1); return { status: 200, body: Array.isArray(v) ? v[page - 1] ?? [] : v }; }, { calls }); };

test("guard:measures: an incident counts only when the owner put the label on it", async () => {
  const issue = (number, more = {}) => ({ number, state: "closed", created_at: "2027-03-01T00:00:00Z", closed_at: "2027-03-02T00:00:00Z", ...more });
  const labeled = (login, name = "incident") => ({ event: "labeled", label: { name }, actor: { login } });
  const get = api({
    "/repos/o/r/issues?": [[issue(1), issue(2)], [issue(3), issue(4, { pull_request: {} }), issue(5, { state: "open", closed_at: null }), issue(6)]],
    "/repos/o/r/issues/1/events": [[labeled("Owner")]], "/repos/o/r/issues/2/events": [[labeled("someone")]],
    "/repos/o/r/issues/3/events": [[labeled("someone")], [labeled("owner")]], "/repos/o/r/issues/5/events": [[labeled("owner"), labeled("bot", "health"), { event: "closed" }, { event: "reopened" }]],
    "/repos/o/r/issues/6/events": [[labeled("owner"), labeled("someone")]] });
  const got = await readIncidents(get, "o/r", "owner");
  assert.deepEqual(got.map((i) => i.number), [1, 3, 5], "not another person's label (2, 6), nor a pull request (4)");
  assert.deepEqual(got.ignored.map((l) => l.split(" ")[1]), ["#2", "#6"]); assert.equal(figures({ history: ABAB, incidents: got }).notes.filter((n) => n.includes("is left out of every figure")).length, 2, "and it says so");
  assert.equal((await readIncidents(api({ "/repos/o/r/issues?": [[issue(1)]], "/repos/o/r/issues/1/events": [[labeled("owner", "Incident")]] }), "o/r", "owner")).length, 1, "the host reads a label in any case");
  assert.equal(got[0].closed - got[0].opened, D); assert.equal(got[2].closed, null, "closed and reopened is open");
  assert.ok(get.calls[0].includes("labels=incident&state=all"), "an issue of Health's own label isn't asked for");
  assert.deepEqual(await readIncidents(api({ "/repos": 403 }), "o/r", "owner"), { unread: "the code host answered 403" });
  assert.deepEqual(await readIncidents(api({ "/repos/o/r/issues?": [[issue(1)]], "/repos/o/r/issues/1/events": 500 }), "o/r", "owner"), { unread: "the code host answered 500" }, "one unread issue isn't left out in silence");
});

test("guard:measures: the full check's duration leaves out drafts, docs-only and cancelled runs", async () => {
  const run = (id, conclusion = "success") => ({ id, status: "completed", conclusion }), table = {};
  const job = (id, min, step) => { table[`/repos/o/r/actions/runs/${id}/jobs`] = { jobs: [{ name: "publish" }, { name: "check", started_at: "2027-03-01T00:00:00Z", completed_at: `2027-03-01T00:${String(min).padStart(2, "0")}:00Z`, steps: [{ name: "npm run check", conclusion: step }] }] }; };
  for (const id of [1, 2, 3, 4, 5]) job(id, 1, "skipped");   // drafts
  for (const id of [6, 7]) job(id, 2, "skipped");            // docs-only
  job(8, 1, "cancelled"); job(9, 4, "success"); job(10, 9, "failure"); job(11, 5, "success");
  const get = api({ ...table, "/repos/o/r/actions/workflows/ci.yml/runs": { workflow_runs: [] } });
  const listed = async (path) => (path.includes("/workflows/") ? { status: 200, body: { workflow_runs: path.endsWith("&page=1") ? [1, 2, 3, 4, 5, 6, 7].map((i) => run(i)) : path.endsWith("&page=2") ? [run(8, "cancelled"), run(9), run(10, "failure"), run(11), { id: 12, status: "in_progress", conclusion: null }] : [] } } : get(path));
  const got = await readChecks(listed, "o/r", TO);
  assert.equal(figures({ checks: got }).line("Full check's duration"), "5.0 minutes (median of 3 full runs)".replace("5.0", "5"));   // 4, 9 and 5
  // 100 newer drafts don't hide the full runs behind them, and 50 full runs are enough.
  const many = Array.from({ length: 100 }, (_, i) => run(100 + i)), full = Array.from({ length: 60 }, (_, i) => run(300 + i));
  for (const r of many) job(r.id, 1, "skipped"); for (const r of full) job(r.id, 6, "success");
  const both = async (path) => (path.includes("/workflows/") ? { status: 200, body: { workflow_runs: path.endsWith("&page=1") ? many : path.endsWith("&page=2") ? full : [] } } : api(table)(path));
  assert.equal(figures({ checks: await readChecks(both, "o/r", TO) }).line("Full check's duration"), "6 minutes (median of 50 full runs)");
  assert.deepEqual(await readChecks(async () => { throw new TypeError('Headers.append: "Bearer ghp_x" is an invalid header value'); }, "o/r", TO), { unread: "no answer (TypeError)" }, "the library's words may hold the token");
  assert.deepEqual(await readChecks(api({ "/repos": 404 }), "o/r", TO), { unread: "the code host answered 404" });
});

test("guard:measures: production's moves, read from git", () => {
  const dir = mkdtempSync(join(tmpdir(), "measures-")), far = `${dir}-far`, near = `${dir}-near`;
  const at = (days, hours = 0) => new Date(ago(days, hours)).toISOString();
  const git = (cwd, args, when = at(30), who = "dev") => execFileSync("git", ["-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false", "-c", "protocol.file.allow=always", ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], env: { PATH: process.env.PATH, HOME: dir, GIT_AUTHOR_NAME: who, GIT_COMMITTER_NAME: who, GIT_AUTHOR_EMAIL: "x@example.com", GIT_COMMITTER_EMAIL: "x@example.com", GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when } });
  const commit = (m, when, who) => { git(dir, ["commit", "-q", "--allow-empty", "-m", m], when, who); return git(dir, ["rev-parse", "HEAD"]).trim(); };
  const data = (when) => git(dir, ["update-ref", "refs/heads/production", git(dir, ["commit-tree", "production^{tree}", "-p", "production", "-m", "Data"], when, "acme-bot").trim()]);
  const ship = (sha, when, tag) => { const m = git(dir, ["commit-tree", `${sha}^{tree}`, "-p", "production", "-p", sha, "-m", "Release"], when, "acme-bot").trim(); git(dir, ["update-ref", "refs/heads/production", m]); if (tag) git(dir, ["tag", "-a", tag, m, "-m", tag], at(1), "acme-bot"); };
  try {
    git(dir, ["init", "-q", "-b", "main"]);
    git(dir, ["branch", "production", commit("start", at(28, -1))]);
    const a = commit("fix one", at(28, -1)); commit("Changelog: v1", at(27), "acme-bot");
    ship(a, at(28), "v1.0.0");
    const b = commit("fix two", at(21, -1)); ship(b, at(21), "v1.1.0"); data(at(20)); ship(a, at(14), "v1.1.1"); ship(b, at(7), "v1.1.2"); data(at(6, 1));
    ship(commit("fix three", at(6)), at(5), null);
    git(dir, ["tag", "v9.0.0", a]); git(dir, ["tag", "v-old", a]);
    git(tmpdir(), ["clone", "-q", "--bare", dir, far]); git(tmpdir(), ["clone", "-q", far, near]);
    const read = (cwd, bot = "acme-bot") => readHistory((args) => git(cwd, args), bot), h = read(near);
    assert.deepEqual(h.moves.map((m) => [m.tag, m.at, m.ships, m.older]), [["v1.0.0", ago(28), true, false], ["v1.1.0", ago(21), true, false], ["v1.1.1", ago(14), false, true], ["v1.1.2", ago(7), false, false], [null, ago(5), true, false]], "live from the move, not from the tag's day; the data gate's own pushes are no release");
    assert.equal(figures({ history: h, incidents: [{ number: 1, opened: ago(19), closed: ago(18) }] }).line("Change failure rate"), "25% (1 of 4 releases)", "an incident after a data push is the live release's");
    assert.deepEqual(h.moves[1].commits, [ago(21, -1)], "the bot's own commit, six days older, is left out");
    assert.deepEqual(h.ignored.map((l) => l.split(" ")[1]).sort(), ["v-old", "v9.0.0"]); assert.equal(h.started, ago(28, -1));
    assert.match(figures({ history: h }).line("Lead time"), /^1\.0 hours \(median of 2 commits\)/);   // fix one and fix two: 1 h each; "start" was live before any release
    git(near, ["config", "log.showSignature", "true"]); git(near, ["config", "column.ui", "always"]); assert.deepEqual(read(near), h, "the owner's own git settings change nothing");
    // A release whose tagging failed, with only the bot's changelog commit new, is a merge: it isn't taken for a data push.
    const log = commit("Changelog: v2", at(5), "acme-bot"); ship(log, at(4), null); git(dir, ["push", "-q", far, "main", "production"]); git(near, ["fetch", "-q", "origin"]);
    assert.deepEqual([read(near).moves.at(-1).tag, read(near).moves.at(-1).at, read(near).moves.length], [null, ago(4), 6]);
    git(near, ["tag", "v7.0.0", "origin/production"]); assert.match(read(near).ignored.join(), /v7\.0\.0 is left out: the remote/); git(near, ["tag", "-d", "v7.0.0"]);
    git(near, ["tag", "-d", "v1.1.0"]); assert.match(read(near).unread, /tag v1\.1\.0 isn't here as the remote has it/, "one missing tag would change every figure");
    assert.match(figures({ history: h }).notes.join("\n"), /moved on 2027-03-26 with no trusted tag/);
    git(near, ["tag", "-d", "v1.0.0", "v1.1.1", "v1.1.2", "v9.0.0", "v-old"]);
    assert.match(read(near).unread, /tag v\S+ isn't here as the remote has it/);
    git(tmpdir(), ["clone", "-q", "--depth", "1", `file://${far}`, `${near}-part`]);
    assert.match(read(`${near}-part`).unread, /only part of the history/);
    commit("later", at(1)); git(dir, ["push", "-q", far, "main"]);
    assert.match(read(near).unread, /origin\/main here isn't the newest/);
    git(near, ["update-ref", "-d", "refs/remotes/origin/production"]);
    assert.match(read(near).unread, /origin\/production isn't here/);
  } finally { for (const d of [dir, far, near, `${near}-part`]) rmSync(d, { recursive: true, force: true }); }
});
