// guard:dated, guard:drill-date, guard:dump-freshness and guard:health-fails-loud (playbook: the backup-and-restore
// standard; ADR-0001 rules 7 and 12). The rules are in scripts/ops-check.mjs, which Health and Release run. Here, in the
// check, a dated item only warns: a dated guard never blocks staging.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { byHandItems } from "../scripts/platform-drift.mjs";
import { datedItems, evaluate, dumpProblems, releasedBeforeSha, DRILL_FILE, DUMP_SETTING, REGISTER_FILE } from "../scripts/ops-check.mjs";
import { FLAGS_FILE } from "../scripts/risk-gate.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => (existsSync(join(ROOT, f)) ? readFileSync(join(ROOT, f), "utf8") : "");
const TODAY = "2027-01-10";
const ex = (expires) => ({ id: "EX-1", rule: "r", owner: "o", reason: "r", expires });

test("guard:dated: this project's dated items, as warnings", () => {
  const record = read(".playbook.json") ? JSON.parse(read(".playbook.json")) : {};
  const today = new Date().toISOString().slice(0, 10);
  const r = evaluate(datedItems(record, read(DRILL_FILE), today, read(REGISTER_FILE), read(FLAGS_FILE)), today, "check");
  assert.deepEqual(r.problems, [], "the check never fails on a date");
  for (const w of r.warnings) console.log(`- guard:dated warning: ${w}`);
});

test("guard:dated: a date coming up warns; past due fails in Health and at Release, but only warns for a commit released before", () => {
  const soon = [{ what: "x", due: "2027-01-11", blocks: true }], past = [{ what: "x", due: "2027-01-09", blocks: true }];
  assert.equal(evaluate(soon, TODAY, "check").warnings.length, 1, "tomorrow warns");
  assert.deepEqual(evaluate(soon, TODAY, "health").problems, []);
  assert.deepEqual(evaluate([{ what: "x", due: "2027-02-10", blocks: true }], TODAY, "health"), { problems: [], warnings: [] }, "a month out is quiet");
  assert.deepEqual(evaluate(past, TODAY, "check").problems, [], "past due only warns in the check");
  assert.equal(evaluate(past, TODAY, "health").problems.length, 1, "past due fails in Health");
  assert.equal(evaluate(past, TODAY, "release").problems.length, 1, "past due fails at Release for a new commit");
  const rel = evaluate(past, TODAY, "release", true);
  assert.deepEqual(rel.problems, [], "a commit released before passes");
  assert.match(rel.warnings[0], /released before/, "and the warning is recorded");
  const risk = (expires, mode, before) => evaluate(datedItems({}, "", TODAY, register(expires)), TODAY, mode, before);
  assert.deepEqual(risk("2027-01-31", "health"), { problems: [], warnings: [] }, "an accepted risk inside its date");
  assert.equal(risk("2027-01-20", "check").warnings.length, 1, "within 14 days warns");
  assert.deepEqual(risk("2027-01-09", "check").problems, [], "past its date only warns in the check");
  assert.equal(risk("2027-01-09", "health").problems.length, 1, "and fails in Health");
  assert.equal(risk("2027-01-09", "release").problems.length, 1, "and at Release");
  assert.deepEqual(risk("2027-01-09", "release", true).problems, [], "but not for a commit released before");
  const exp = datedItems({ exceptions: [ex("2027-01-11")] }, "", TODAY);
  assert.equal(evaluate(exp, TODAY, "check").warnings.length, 1, "an exception expiring tomorrow warns");
  assert.deepEqual(evaluate(datedItems({ exceptions: [ex("2027-01-09")] }, "", TODAY), TODAY, "health").problems, [], "an expired exception is guard:exceptions' failure, not this one's");
});

test("guard:dated: a setting checked by hand warns in the check, and fails in Health and at Release", () => {
  const items = (date) => datedItems({ optIns: { platformDrift: true } }, "", TODAY, undefined, "", JSON.stringify({ byHand: [{ setting: "Who can write", role: "owner", date }] }));
  assert.deepEqual(datedItems({}, "", TODAY, undefined, "", "{"), [], "without platformDrift it skips");
  assert.deepEqual(evaluate(items("2026-12-01"), TODAY, "release"), { problems: [], warnings: [] }, "fresh");
  assert.equal(evaluate(items("2026-10-20"), TODAY, "release").warnings.length, 1, "due within 14 days warns");
  assert.deepEqual(evaluate(items("2026-10-01"), TODAY, "check").problems, [], "over 92 days only warns in the check");
  assert.equal(evaluate(items("2026-10-01"), TODAY, "check").warnings.length, 1);
  assert.equal(evaluate(items("2026-10-01"), TODAY, "release").problems.length, 1, "and fails at Release");
  assert.deepEqual(evaluate(items("2026-10-01"), TODAY, "release", true).problems, [], "but not for a commit released before");
  for (const bad of [null, "2026-02-30", "2099-01-01", 20260101]) assert.equal(evaluate(items(bad), TODAY, "release").problems.length, 1, `${bad} fails`);
  assert.equal(evaluate(datedItems({ optIns: { platformDrift: true } }, "", TODAY, undefined, "", ""), TODAY, "release").problems.length, 1, "a missing file fails");
  assert.equal(byHandItems({ byHand: [{ setting: "x", date: "2026-10-01" }] }, TODAY)[0].due, "2027-01-01");
});

// Five hours of Health, with a stand-in for the host's program that keeps its issues in a file.
const GH = `#!/usr/bin/env node
const fs = require("node:fs"), f = process.env.ISSUES, a = process.argv.slice(2), arg = (k) => a[a.indexOf(k) + 1];
const all = JSON.parse(fs.readFileSync(f, "utf8")), body = () => fs.readFileSync(arg("--body-file"), "utf8"), i = all.find((x) => String(x.number) === a[2]);
if (a[0] === "label") process.exit(1);
if (a[1] === "list") { const n = all.find((x) => x.open && x.label === arg("--label")); if (n) console.log(n.number); process.exit(0); }
if (a[1] === "view") { console.log(i.body.replace(/\\n/g, "\\r\\n")); process.exit(0); }
if (a[1] === "create") all.push({ number: all.length + 1, label: arg("--label"), open: true, hour: process.env.HOUR, body: body(), comments: 0 });
else if (a[1] === "close") { i.open = false; i.closed = process.env.HOUR; } else if (a[1] === "comment") i.comments++; else if (a[1] === "edit") i.body = body(); else process.exit(9);
fs.writeFileSync(f, JSON.stringify(all));
`;
test("guard:health-fails-loud: changed settings have their own issue, and never hide an outage", { skip: !read(".github/workflows/health.yml") }, () => {
  const d = mkdtempSync(join(tmpdir(), "issues-")), yaml = read(".github/workflows/health.yml");
  const script = (name) => { const m = new RegExp(`      - name: ${name}[\\s\\S]*?        run: \\|\\n((?:          .*\\n?|\\n)+)`).exec(yaml); assert.ok(m, name); return m[1].replace(/^ {10}/gm, ""); };
  try {
    writeFileSync(join(d, "gh"), GH, { mode: 0o755 }); writeFileSync(join(d, "issues.json"), "[]");
    const hour = (n, site, settings) => {
      writeFileSync(join(d, "site.txt"), site); writeFileSync(join(d, "ops.txt"), "fine\n"); writeFileSync(join(d, "settings.txt"), settings || "match\n");
      const go = (name, env) => { const r = spawnSync("bash", ["-e", "-c", script(name)], { encoding: "utf8", env: { PATH: `${d}:${dirname(process.execPath)}:${process.env.PATH}`, ISSUES: join(d, "issues.json"), HOUR: String(n), RUNNER_TEMP: d, ...env } }); assert.equal(r.stderr, "", r.stderr); return r.status; };
      const codes = [go("Open, update or close the health issue", { CHECK: site === "ok\n" ? "success" : "failure", OPS: "success" }), go("Open, update or close the settings issue", { SETTINGS: settings ? "failure" : "success" })];
      return { codes, issues: JSON.parse(readFileSync(join(d, "issues.json"), "utf8")) };
    };
    const S = "Problem: Protect main: its enforcement is disabled\nand more\n";
    let r = hour(1, "ok\n", S);
    assert.deepEqual(r.codes, [0, 1]); assert.deepEqual(r.issues.map((i) => [i.label, i.open]), [["platform-settings", true]]);
    r = hour(2, "ok\n", S);
    assert.deepEqual(r.issues.map((i) => i.comments), [0], "the same difference adds no comment");
    r = hour(3, "down\n", S);
    assert.deepEqual(r.codes, [1, 1]); assert.deepEqual(r.issues.map((i) => [i.label, i.open, i.comments]), [["platform-settings", true, 0], ["health", true, 0]], "the outage opens its own issue");
    r = hour(4, "ok\n", S);
    assert.deepEqual(r.issues.map((i) => i.open), [true, false], "and closes it while the settings still differ"); assert.equal(r.issues[1].closed, "4");
    r = hour(5, "ok\n", "");
    assert.deepEqual(r.codes, [0, 0]); assert.deepEqual(r.issues.map((i) => [i.hour, i.closed]), [["1", "5"], ["3", "4"]], "two issues in all");
    hour(6, "ok\n", S); r = hour(7, "ok\n", S.replace("disabled", "evaluate"));
    assert.equal(r.issues[2].comments, 1, "a different difference adds one comment"); assert.match(r.issues[2].body, /evaluate/);
    for (const blip of ["Problem: Couldn't read the code host's settings: it answered 502\n", "The platform settings check timed out after 1 minute.\n"]) r = hour(8, "ok\n", blip);
    r = hour(9, "ok\n", S.replace("disabled", "evaluate"));
    assert.equal(r.issues[2].comments, 1, "an hour that couldn't be read adds none, before or after"); assert.match(r.issues[2].body, /evaluate/); assert.equal(r.issues.length, 3);
    const late = "Problem: Couldn't read the code host's settings: it timed out\nProblem: the check by hand of \"x\" is due since 2027-01-01\n";
    hour(10, "ok\n", late); r = hour(11, "ok\n", late);
    assert.equal(r.issues[2].comments, 2, "a check by hand newly due is told, once"); assert.match(r.issues[2].body, /by hand of "x"/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("guard:dated: a release toggle past its date fails Health and Release, and names its owner", () => {
  const file = (expires, owner = "Ana") => `# Release toggles\n\n## Toggles\n\n| Toggle | Owner | Expires |\n|---|---|---|\n| new-search | ${owner} | ${expires} |\n`;
  const at = (text, mode, before, on = true) => evaluate(datedItems({ optIns: { flags: on } }, "", TODAY, undefined, text), TODAY, mode, before);
  const quiet = { problems: [], warnings: [] };
  assert.deepEqual(at(file("2027-01-25"), "health"), quiet, "15 days before");
  assert.match(at(file("2027-01-24"), "health").warnings[0], /new-search \(owner: Ana; .* expires on 2027-01-24 \(in 14 days\)/);
  for (const mode of ["health", "release"]) assert.match(at(file("2027-01-09"), mode).problems[0], /new-search \(owner: Ana/);
  assert.deepEqual(at(file("2027-01-09"), "check").problems, [], "the check only warns");
  assert.deepEqual(at(file("2027-01-09"), "release", true).problems, [], "a commit released before");
  assert.deepEqual(at(file("2027-03-01"), "release"), quiet, "with the owner's new date, Release passes");
  assert.deepEqual(at(file("2027-01-09"), "health", false, null), quiet, "no key");
  assert.deepEqual(at("", "health"), quiet, "no file");
  assert.match(at(file("2027-03-01", "—"), "health").problems[0], /new-search: it has no owner/);
  assert.match(at(file("later"), "health").problems[0], /new-search: its expiry "later" isn't a date \(owner: Ana\)/);
  assert.match(at("# none", "health").problems[0], /docs\/flags\.md: no "## Toggles" section/);
});

test("guard:drill-date: absent, fresh, nearly due and stale", () => {
  const on = (scaffolded = "2026-01-01") => ({ optIns: { productionData: true }, scaffolded });
  assert.deepEqual(datedItems({ optIns: {} }, "Last restore drill: 2020-01-01", TODAY), [], "without productionData it skips");
  const at = (drill) => evaluate(datedItems(on(), `x\nLast restore drill: ${drill}, took 4 minutes\n`, TODAY), TODAY, "health");
  assert.deepEqual(at("2027-01-01"), { problems: [], warnings: [] }, "fresh");
  assert.equal(at("2026-10-20").warnings.length, 1, "due within 14 days warns");
  assert.deepEqual(at("2026-10-20").problems, []);
  assert.equal(at("2026-10-01").problems.length, 1, "over 92 days fails in Health");
  assert.deepEqual(evaluate(datedItems(on("2027-01-01"), "Last restore drill: none yet", TODAY), TODAY, "health").problems, [], "a new project has 92 days from its scaffold date");
  assert.equal(evaluate(datedItems(on("2026-09-01"), "Last restore drill: none yet", TODAY), TODAY, "health").problems.length, 1, "and then the first drill is due");
  assert.equal(evaluate(datedItems({ optIns: { productionData: true } }, "", TODAY), TODAY, "health").problems.length, 1, "no drill and no scaffold date is due now, not never");
  for (const bad of ["2026-13-01", "2026-02-30", "2099-01-01"]) {
    const r = (mode) => evaluate(datedItems(on(), `Last restore drill: ${bad}`, TODAY), TODAY, mode);
    assert.equal(r("health").problems.length, 1, `${bad} fails in Health`);
    assert.deepEqual(r("check").problems, [], `${bad} only warns in the check`);
    assert.equal(r("check").warnings.length, 1);
  }
});

test("guard:dump-freshness: stale, fresh, missing under the exception, and unreadable", () => {
  const now = Date.parse("2027-01-10T12:00:00Z");
  assert.deepEqual(dumpProblems({ lastDumpAt: "2027-01-10T07:17:00Z", now, exception: true, productionData: true }), []);
  assert.equal(dumpProblems({ lastDumpAt: "2027-01-09T07:17:00Z", now, exception: true, productionData: true }).length, 1, "over 26 hours fails");
  assert.equal(dumpProblems({ lastDumpAt: "2027-01-09T07:17:00Z", now, exception: false, productionData: false }).length, 1, "a recorded dump is watched whatever the opt-ins");
  assert.equal(dumpProblems({ lastDumpAt: undefined, now, exception: true, productionData: true }).length, 1, "none recorded under the exception fails");
  assert.deepEqual(dumpProblems({ lastDumpAt: undefined, now, exception: false, productionData: true }), [], "with the platform's backups, none is expected");
  assert.equal(dumpProblems({ lastDumpAt: "yesterday", now }).length, 1, "a time that isn't one fails");
  assert.equal(dumpProblems({ lastDumpAt: "2099-01-01T00:00:00Z", now }).length, 1, "a time in the future fails");
});

// Dry runs: a scratch copy of the scripts against a local server, as the Health workflow runs them.
const register = (expires) => `## Register\n\n| ID | Sev. | Status | Date | Expires |\n|---|---|---|---|---|\n| R-9 | High | **Accepted** | 2020-01-01 | ${expires} |\n`;
function scratch(record, riskRegister = register("2999-01-01")) {
  const d = mkdtempSync(join(tmpdir(), "ops-"));
  for (const f of ["scripts/ops-check.mjs", "scripts/release-check.mjs", "scripts/platform-drift.mjs", "scripts/risk-gate.mjs", "scripts/risk-template-rows.json", "scripts/health.mjs", "db/schema-fingerprint.sql"].filter((f) => existsSync(join(ROOT, f)))) { mkdirSync(dirname(join(d, f)), { recursive: true }); cpSync(join(ROOT, f), join(d, f)); }
  writeFileSync(join(d, ".playbook.json"), JSON.stringify(record));
  mkdirSync(join(d, "docs/security"), { recursive: true });
  writeFileSync(join(d, REGISTER_FILE), riskRegister);
  return d;
}
function serve(handler) {
  return new Promise((ok) => { const s = createServer(handler); s.listen(0, "127.0.0.1", () => ok(s)); });
}
function run(dir, script, args, env) {
  return new Promise((ok) => {
    const p = spawn(process.execPath, [join(dir, script), ...args], { env: { ...process.env, GITHUB_STEP_SUMMARY: "", ...env }, timeout: 15000 });
    let out = ""; p.stdout.on("data", (b) => (out += b)); p.stderr.on("data", (b) => (out += b));
    p.on("close", (code) => ok({ code, out }));
  });
}
const exceptionRecord = { optIns: { productionData: true }, scaffolded: new Date().toISOString(), exceptions: [{ id: "EX-B", rule: "backup.nightly-dump", owner: "o", reason: "free plan", expires: "2999-01-01" }] };

test("guard:health-fails-loud: a hanging server, a stale dump and a missing dump each fail the Health checks", async () => {
  const hang = await serve(() => {});   // never answers
  try {
    // The site check ships with the Health workflow (not Lightweight). It's the project's own file (a seed): one from
    // before the playbook timed out its fetches only warns, and the step limit in health.yml still stops it.
    const own = read("scripts/health.mjs");
    if (own && !/AbortSignal\.timeout/.test(own)) console.log("- guard:health-fails-loud warning: scripts/health.mjs doesn't time out its fetches; copy the playbook's version (fetch with AbortSignal.timeout)");
    else if (own) {
      const h = await run(scratch({}), "scripts/health.mjs", [], { SITE: `http://127.0.0.1:${hang.address().port}`, NAME: "X", FETCH_TIMEOUT_MS: "300" });
      assert.equal(h.code, 1, h.out);
      assert.match(h.out, /abort|timeout|timed out/i, "the report says the fetch timed out");
    }
    const o = await run(scratch(exceptionRecord), "scripts/ops-check.mjs", ["--health"], { HEALTH_URL: `http://127.0.0.1:${hang.address().port}`, HEALTH_TOKEN: "t", FETCH_TIMEOUT_MS: "300" });
    assert.equal(o.code, 1, o.out);
  } finally { hang.closeAllConnections(); hang.close(); }
  for (const [lastDumpAt, why] of [["2020-01-01T00:00:00Z", "a stale dump"], [null, "no dump recorded"]]) {
    const s = await serve((req, res) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ ok: true, lastDumpAt })); });
    try {
      const o = await run(scratch(exceptionRecord), "scripts/ops-check.mjs", ["--health"], { HEALTH_URL: `http://127.0.0.1:${s.address().port}`, HEALTH_TOKEN: "t" });
      assert.equal(o.code, 1, `${why}: ${o.out}`);
      assert.match(o.out, /Problem:/);
    } finally { s.close(); }
  }
  const fresh = await serve((req, res) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ ok: true, lastDumpAt: new Date().toISOString() })); });
  try {
    const o = await run(scratch(exceptionRecord), "scripts/ops-check.mjs", ["--health"], { HEALTH_URL: `http://127.0.0.1:${fresh.address().port}`, HEALTH_TOKEN: "t" });
    assert.equal(o.code, 0, o.out);
    // guard:dated: an accepted risk past its date fails Health, so its issue opens; so does a register it can't read.
    for (const [text, want] of [[register("2020-01-31"), /Problem: accepted risk R-9 \(High; .* expires on 2020-01-31/], ["# none\n", /Problem: the risk register: no "## Register" section/]]) {
      const late = await run(scratch(exceptionRecord, text), "scripts/ops-check.mjs", ["--health"], { HEALTH_URL: `http://127.0.0.1:${fresh.address().port}`, HEALTH_TOKEN: "t" });
      assert.equal(late.code, 1, late.out);
      assert.match(late.out, want);
    }
    // And a release toggle past its date, once the project sets optIns.flags.
    for (const [flags, code] of [[true, 1], [undefined, 0]]) {
      const dir = scratch({ ...exceptionRecord, optIns: { ...exceptionRecord.optIns, flags } });
      writeFileSync(join(dir, FLAGS_FILE), "## Toggles\n\n| Toggle | Owner | Expires |\n|---|---|---|\n| new-search | Ana | 2020-01-31 |\n");
      const late = await run(dir, "scripts/ops-check.mjs", ["--health"], { HEALTH_URL: `http://127.0.0.1:${fresh.address().port}`, HEALTH_TOKEN: "t" });
      assert.equal(late.code, code, late.out);
      if (flags) assert.match(late.out, /Problem: the release toggle new-search \(owner: Ana;/);
    }
  } finally { fresh.close(); }
});

test("guard:dump-freshness: the dump time has one place, named the same by the Dump workflow and the check", () => {
  const dump = read(".github/workflows/dump.yml");
  if (!dump) return;
  assert.ok(dump.includes(`'${DUMP_SETTING}'`), `dump.yml writes settings.${DUMP_SETTING}`);
  assert.equal([...dump.matchAll(/'last_[a-z_]+'/g)].filter((m) => m[0] !== `'${DUMP_SETTING}'`).length, 0, "and no other place");
});

test("only a commit that production really shipped counts as released before", () => {
  const dir = mkdtempSync(join(tmpdir(), "released-"));
  const run = (args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false", ...args], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const commit = (m) => { run(["commit", "-q", "--allow-empty", "-m", m]); return run(["rev-parse", "HEAD"]).trim(); };
  try {
    run(["init", "-q"]);
    let production = commit("start");
    const release = (sha, tag) => { production = run(["commit-tree", `${sha}^{tree}`, "-p", production, "-p", sha, "-m", `Release ${tag}`]).trim(); run(["tag", tag, production]); };
    run(["tag", "v0.1.0", production]);
    const old = production, a = commit("a"); release(a, "v1.0.0");
    const x = commit("x"); run(["tag", "v0.9.0", x]);
    const y = commit("y"), b = commit("b"); release(b, "v1.1.0");
    run(["update-ref", "refs/remotes/origin/production", production]);
    run(["update-ref", "refs/remotes/origin/main", b]);
    assert.deepEqual([a, b, x, y, old].map((s) => releasedBeforeSha(s, run)), [true, true, false, false, false], "a and b shipped; x and the first commit only have a tag; y has nothing");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
