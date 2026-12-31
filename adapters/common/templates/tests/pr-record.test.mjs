// guard:pr-record (playbook: ADR-0002 rule 5; arrives with optIns.prRecord). Real small repositories, so what git says is
// what's tested. Every case is one pull request; the first line of the summary has to tell the truth, and nothing fails the job.
import test, { after as atEnd } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ask, assess, NOT_CHECKED, render, report, reviewers, RULES_FILE, said } from "../scripts/pr-record.mjs";

// The documents here belong to the made-up repositories: this test reads none of the project's own.
const DOCS = "docs";
const GUARDS = "playbook-guards.mjs";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const RULES = { about: "x", dependencies: ["package.json", "pyproject.toml"], locks: ["package-lock.json"], migrations: ["db/migrations/"], access: ["src/guard.mjs"], interfaces: [`${DOCS}/api/openapi.json`], generated: ["index.html"] };
const PIN = (c, v) => `      - uses: actions/checkout@${c.repeat(40)} # v${v}\n`;
const LOCK = (v, host = "registry.example") => `{ "v": ${v}, "resolved": "https://${host}/left.tgz" }\n`;
const BASE = {
  [RULES_FILE]: JSON.stringify(RULES), "scripts/pr-record.mjs": "// the base's copy\n", ".playbook.json": JSON.stringify({ values: { OWNER: "Ana" }, files: { "tests/ours.test.mjs": { mode: "sync" } } }),
  [`scripts/${GUARDS}`]: `export const CONTROL_FILES = [\n  "tests/", ".github/workflows/", "tests/playbook.config.mjs", "${DOCS}/security/risk-register.md",\n  "${DOCS}/flags.md",\n];\n`,
  [`${DOCS}/security/risk-register.md`]: "register\n", [`${DOCS}/flags.md`]: "flags\n", [`${DOCS}/guide.md`]: "one\n", [`${DOCS}/api/openapi.json`]: "{}\n", "README.md": "hello\n",
  "src/app.mjs": "a\nb\nc\nd\ne\nf\ng\nh\n", "src/guard.mjs": "guard\n", "db/migrations/001.sql": "select 1;\n", ".github/workflows/ci.yml": `on: push\njobs:\n${PIN("1", "4.0.0")}      - run: x\n`,
  "package.json": '{\n  "name": "x",\n  "scripts": { "check": "node --test" },\n  "dependencies": {\n    "left": "^1.2.3",\n    "right": "2.0.0"\n  }\n}\n', "package-lock.json": LOCK(1), "sbom.cdx.json": '{ "v": 1 }\n',
  "tests/app.test.mjs": 'test("adds two", () => {});\ntest("never says no", () => {});\n', "tests/old.test.mjs": 'test("old rule", () => {});\n', "tests/test_x.py": "def test_kept():\n    pass\n\n\ndef test_gone():\n    pass\n",
};
const BOT = { login: "dependabot[bot]", id: 49699333 };

// A repository on disk: main with BASE, and a branch "topic" checked out. The first one made is copied for the rest.
const TMP = mkdtempSync(join(tmpdir(), "pr-record-"));
atEnd(() => rmSync(TMP, { recursive: true, force: true }));
let count = 0;
function repo(extra) {
  const dir = join(TMP, `r${count++}`), first = join(TMP, "first");
  const git = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", "-c", "maintenance.auto=false", "-c", "gc.auto=0", ...a], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const put = (files) => { for (const [f, t] of Object.entries(files)) { if (t === null) rmSync(join(dir, f)); else { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), t); } } };
  const commit = (files, message = "change") => { put(files); git("add", "-A"); git("commit", "-q", "--allow-empty", "-m", message); return git("rev-parse", "HEAD"); };
  if (!extra && existsSync(first)) cpSync(first, dir, { recursive: true });
  else { mkdirSync(dir); git("init", "-q", "-b", "main"); commit({ ...BASE, ...extra }, "start"); git("switch", "-qc", "topic"); if (!extra) cpSync(dir, first, { recursive: true }); }
  // The pull request as the workflow sees it: a merge of main and the branch.
  const pull = () => { const [base, head] = git("rev-parse", "main", "topic").split("\n"), tree = git("merge-tree", "--write-tree", base, head).split("\n")[0]; return { root: dir, base, head, result: git("commit-tree", tree, "-p", base, "-p", head, "-m", "merge") }; };
  const back = () => git("switch", "-q", "topic");
  return { dir, git, commit, pull, back };
}
const body = (sha, { id = "REQ-008", who = "Bo (correctness), Cy (security)", more = "" } = {}) => `## What\n\nServes ${id}.\n\n## Code review\n\n- **Reviewed commit:** \`${sha}\`\n- **Reviewers:** ${who}\n\n## Testing\n\n${more}\n`;
const AUTHOR = { login: "dev", id: 7 };
const REC = "Review recorded", MISS = "Review missing";
const line = (r, text, o = {}) => assess({ ...(o.pull ?? r.pull()), pr: { number: 9, title: o.title ?? "A change", body: text, author: o.author ?? AUTHOR }, commits: o.commits, bill: o.bill ?? (() => true) });
// A pull request of one commit, written straight into a shared repository in one call, with no checkout. extra: files that main
// has besides BASE. The same one is written once.
let shared; const made = new Map();
function single(files, extra = {}) {
  const key = JSON.stringify([files, extra]);
  if (made.has(key)) return made.get(key);
  shared ??= (() => { const r = repo(); return { dir: r.dir, main: r.git("rev-parse", "main") }; })();
  const data = (t) => `data ${Buffer.byteLength(t)}\n${t}\n`, tree = (l) => Object.entries(l).map(([f, t]) => (t === null ? `D ${JSON.stringify(f)}\n` : `M 100644 inline ${JSON.stringify(f)}\n${data(t)}`)).join("");
  const commit = (n, name, from, l) => `commit refs/one/${name}-${made.size}\nmark :${n}\ncommitter t <t@example.invalid> ${n} +0000\n${data(name)}from ${from}\n${l}`;
  const input = commit(1, "base", shared.main, tree(extra)) + commit(2, "head", ":1", tree(files)) + commit(3, "result", ":1", `merge :2\n${tree(files)}`) + "get-mark :1\nget-mark :2\nget-mark :3\n";
  const [base, head, result] = execFileSync("git", ["fast-import", "--quiet", "--cat-blob-fd=1"], { cwd: shared.dir, input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim().split("\n");
  made.set(key, { sha: head, pull: { root: shared.dir, base, head, result } });
  return made.get(key);
}
// Its summary, with the text as told.
const one = (files, o = {}) => { const { sha, pull } = single(files, o.extra); return line(null, (o.body ?? ((s) => body(s, o)))(sha), { ...o, pull }); };

test("guard:pr-record: a full record reads recorded; each missing part reads missing, and says what to add", () => {
  const app = { "src/app.mjs": "changed\n" };
  assert.equal(one(app).line, "Review recorded");
  assert.equal(one(app, { who: "one reviewer" }).line, "Review recorded", "an ordinary change needs one");
  const missing = (o, want) => { const r = one(app, o); assert.equal(r.line, "Review missing"); assert.match(r.add.join("\n"), want); };
  missing({ body: () => "" }, /Name what it serves[\s\S]*Add a "Code review" section/);
  missing({ body: () => null }, /Add a "Code review" section/);
  missing({ id: "nothing" }, /Name what it serves/);
  missing({ who: "" }, /names who reviewed it/);
  missing({ who: "none" }, /names who reviewed it/);
  missing({ body: () => "ADR-0002\n\n## Code review\n\nLooks good.\n" }, /Reviewed commit/);
  missing({ body: (s) => body(s).replace("## Code review", "<!-- ## Code review") }, /Add a "Code review" section/);
  missing({ body: (s) => "ADR-0002\n```\n" + body(s) + "\n```\n" }, /Add a "Code review" section/);
  missing({ body: (s) => body("0".repeat(12)) + s }, /isn't one of this pull request's commits/);
});

test("guard:pr-record: depth comes from the paths, whatever the text says", () => {
  const paths = { [`${DOCS}/security/risk-register.md`]: "control files", [`${DOCS}/flags.md`]: "control files", ".github/workflows/ci.yml": "control files", "db/migrations/002.sql": "migrations", "package.json": "dependency files", "package-lock.json": "dependency files", "src/guard.mjs": "access", "tests/ours.test.mjs": "control files", "CLAUDE.md": "an agent's instructions", "claude.md": "an agent's instructions", [`${DOCS}/SYSTEM_PROMPT.md`]: "an agent's instructions", "src/prompts/system.md": "an agent's instructions", "packages/a/package.json": "dependency files", ".github/actions/x/action.yml": "what CI runs", [`${DOCS}/api/openapi.json`]: "interfaces" };
  for (const [f, name] of Object.entries(paths)) {
    const alone = one({ [f]: "changed\n" }, { who: "Bo", more: "This is low risk." });
    assert.equal(alone.line, "Review missing", f);
    assert.match(alone.add.join("\n"), /two reviewers/);
    assert.match(alone.notes.join("\n"), new RegExp(`High depth.*${name}`));
    assert.doesNotMatch(render(alone), /low risk/i);
    assert.equal(one({ [f]: "changed\n" }).line, "Review recorded", `${f}, with two`);
  }
  assert.equal(one({ [`${DOCS}/guide.md`]: "two\n", [`${DOCS}/agents.md`]: "a page\n", "README.md": "bye\n" }, { body: () => "" }).line, "No review needed");
  assert.equal(one({ [`${DOCS}/guide.md`]: "two\n", "src/app.mjs": "x\n" }, { body: () => "" }).line, "Review missing");
  assert.equal(one({ "src/app.mjs": null, [`${DOCS}/app.md`]: BASE["src/app.mjs"] }, { body: () => "" }).line, "Review missing", "code moved into the docs");
  for (const f of ["build.mjs", "api/index.html", "package.json"]) assert.equal(one({ [`${DOCS}/${f}`]: "x\n" }, { body: () => "" }).line, "Review missing", `${f} is no document`);
  assert.equal(one({ "src/app.mjs": "x\n", "tests/app.test.mjs": BASE["tests/app.test.mjs"] + 'test("one more", () => {});\n' }, { who: "Bo" }).line, "Review recorded", "a fix with a test of the project's own needs one");
});

test("guard:pr-record: a review counts for the commit it read, and for ordinary docs and clean merges from main after it", () => {
  const after = (fn, want) => { const r = repo(), sha = r.commit({ "src/app.mjs": "A\nb\nc\nd\ne\nf\ng\nh\n" }); fn(r); const s = line(r, body(sha)); assert.equal(s.line, want, JSON.stringify(s.add)); };
  const main = (r, files) => { r.git("switch", "-q", "main"); r.commit(files); r.back(); };
  after((r) => r.commit({ [`${DOCS}/guide.md`]: "two\n" }), "Review recorded");
  after((r) => { main(r, { "src/other.mjs": "x\n" }); r.git("merge", "-q", "--no-edit", "main"); }, "Review recorded");
  after((r) => r.commit({ "src/app.mjs": "later\n" }), "Review missing");
  after((r) => r.commit({ "CLAUDE.md": "later\n" }), "Review missing");
  if (process.platform !== "win32") after((r) => r.commit({ [`README.md\x01${"a".repeat(40)}`]: "later\n" }), "Review missing");
  after((r) => r.commit({ [`${DOCS}/flags.md`]: "later\n" }), "Review missing");
  after((r) => { main(r, { "src/app.mjs": "M\nb\nc\nd\ne\nf\ng\nh\n" }); assert.throws(() => r.git("merge", "-q", "main")); r.commit({ "src/app.mjs": "by hand\nb\nc\nd\ne\nf\ng\nh\n" }, "merge main"); }, "Review missing");
  after((r) => { main(r, { "src/other.mjs": "x\n" }); r.git("merge", "-q", "--no-commit", "--no-ff", "main"); r.commit({ "src/app.mjs": "slipped in\n" }, "merge main"); }, "Review missing");
  after((r) => { r.git("switch", "-qc", "side", "main"); r.commit({ "src/side.mjs": "x\n" }); r.back(); r.git("merge", "-q", "--no-edit", "side"); }, "Review missing");
  after((r) => r.git("commit", "-q", "--amend", "-m", "rewritten"), "Review missing");
});

test("guard:pr-record: the record is read in the ways people write it", () => {
  const app = { "src/guard.mjs": "changed\n" }, r = (text, want, files = app) => { const s = one(files, { body: (sha) => `ADR-0002\n\n${text.replaceAll("SHA", sha.slice(0, 9))}` }); assert.equal(s.line, want, `${text}\n${s.add}`); };
  r("## Code review\n- Reviewed commit: SHA\n- Reviewer 1: Claude (correctness)\n- Reviewer 2: Claude (security)", REC);
  r("## Code review\n- Reviewed commit: SHA\n- Reviewer 1: Bo\n- Reviewer 2:\n- Depth: High", MISS);
  r("### 🔍 Code review (High)\n\n| Reviewed commit | [SHA](https://x.invalid/c/1) |\n|---|---|\n| Reviewers | Bo and Cy |", REC);
  r("## Code review:\n**Commit reviewed:**\nSHA\n\n**Reviewers:**\n\n1. Bo: correctness, tests\n2. Cy: security", REC);
  r("## Code review\n1. Reviewed commit: SHA\n2. Reviewed by: @bo @cy", REC);
  r("## Code review\nThe text said `<!--` before.\nReviewed commit: SHA\nReviewers: Bo & Cy", REC);
  assert.match(one(app, { body: (sha) => `ADR-0002\n## Code review\nReviewed commit: ${sha}\nReviewer 1: Bo\nReviewer 2: Cy (pending)` }).add.join(), /reads as a review that isn't done yet/);
  const two = (text, want) => r(`## Code review\n- Reviewed commit: SHA\n${text}`, want);
  for (const t of ["- Reviewer 1: Opus 5.6, SQL injection and RLS\n- Reviewer 2:", "- Reviewer 1: Bo: races, SQL and XSS", "- Reviewer 1: 2 rounds, Bo", "- Reviewer 1: Bo\n- Reviewer 2: Cy (not yet)", "- Reviewer 1: Bo\n- Reviewer 2: only for high risk", "- Reviewer 1: Bo\n- Reviewer 2: Bo",
    "- Reviewer 1:\n  - Bo\n  - Found two bugs, both fixed\n- Reviewer 2:", "\nReviewer 1: Bo\nReviewer 2:\nDepth and why. 3 findings", "\nReviewer 1:\nReviewer 2:\n3 findings, all fixed with a test.", "\nReviewers:\nBo read the diff.\nAll findings were fixed.", "\nReviewers:\n- Bo\n  - found 3 issues\n  - all fixed", "- Reviewers: Bo\n- Findings: 1, fixed\n- Reviewers: Bo", "- Reviewers:\n  - Reviewer 1: Bo\n  - Reviewer 2: not needed", "\nReviewers:\n- Reviewer 1: Bo", "\nReviewers:\n- Bo (correctness)\n- Findings: 2, both fixed", "\nReviewers:\n- Bo\n- Depth: High", "- Reviewers: Bo\n- Reviewed by: Bo", "- Reviewers: 1\n- Reviewer 1: Bo", "- Reviewers: Bo\n- Reviewer 1: Bo (correctness)", "\n**Reviewers:**\n\n- Finding 1: a race, fixed\n- Finding 2: a leak, fixed", "- Reviewer 1: Bo, first read\n- Reviewer 1: Bo, read the fixes", "\n| Reviewer | Looked for |\n|---|---|\n| Bo | tests |"]) two(t, MISS);
  for (const t of ["- Reviewer 1 (correctness): Claude Opus\n- Reviewer 2 (security): Claude Opus, another session", "- Reviewer 1 (correctness): Claude Opus\n- Reviewer 2 (security): Claude Opus", "- Reviewer #1: Bo\n- Reviewer #2: Cy", "- Reviewers (2): Bo, Cy", "- Reviewers:\n  - Bo: races\n    - found one\n  - Cy: access"]) two(t, REC);
  r("## Code review\n- Reviewed commit:\n- Reviewer 1:\n- Reviewer 2:", MISS, { "src/app.mjs": "x\n" });
});

test("guard:pr-record: a removed test needs its reason, a moved one doesn't", () => {
  const t = (files, more, want) => assert.equal(one(files, { more }).line, want, more);
  const less = { "tests/app.test.mjs": 'test("adds two", () => {});\n' }, py = { "tests/test_x.py": "def test_kept():\n    pass\n" };
  t({ "tests/old.test.mjs": null }, "", "Review missing");
  t({ "tests/old.test.mjs": null }, "- `tests/old.test.mjs`", "Review missing");
  t({ "tests/old.test.mjs": null }, "- `tests/old.test.mjs`: the rule it checked was dropped", "Review recorded");
  t(less, "", "Review missing");
  t(less, '- "never says no" went, because it may say no now', "Review recorded");
  t(py, "", "Review missing");
  t(py, "test_gone: replaced by the shared cases", "Review recorded");
  t({ ...less, ...py }, "test_gone: replaced by the shared cases", "Review missing");
  t({ "tests/old.test.mjs": null, "tests/new.test.mjs": BASE["tests/old.test.mjs"] }, "", "Review recorded");
  const twice = { "tests/test_y.py": "class A:\n    def test_ok(self): pass\nclass B:\n    def test_ok(self): pass\n", "tests/w.test.mjs": 'test("works", () => {});\n' };
  const w = (more, want) => assert.equal(one({ "tests/w.test.mjs": "// none\n" }, { extra: twice, more }).line, want, more);
  assert.equal(one({ "tests/test_y.py": "class A:\n    def test_ok(self): pass\n" }, { extra: twice }).line, "Review missing", "one of two with the same name");
  w("The bot works again on weekends", "Review missing"); w("works_twice: obsolete", "Review missing"); w("`works`: obsolete", "Review recorded"); w("- works: covered elsewhere", "Review recorded");
});

test("guard:pr-record: over 400 changed lines warns, unless the text says why", () => {
  const lines = (n) => "x\n".repeat(n), w = (files, more = "") => { const r = one(files, { more }); assert.equal(r.line, "Review recorded"); return r.warnings.length; };
  assert.equal(w({ "src/new.mjs": lines(400) }), 0);
  assert.equal(w({ "src/new.mjs": lines(401) }), 1);
  assert.equal(w({ "src/new.mjs": lines(401) }, "Size: one generated table, no smaller part works alone"), 0);
  assert.equal(w({ "package-lock.json": lines(5000), "index.html": lines(5000), "sbom.cdx.json": lines(5000), ".playbook/base/x.mjs": lines(5000) }), 0);
  const old = { "src/big.mjs": Array.from({ length: 500 }, (_, n) => `line ${n}\n`).join("") };
  assert.equal(one({ "src/big.mjs": null, "src/moved.mjs": old["src/big.mjs"] }, { extra: old }).warnings.length, 0, "a move changes no line");
  const r = repo(), sha = r.commit({ ".gitattributes": "* -diff\n", "src/new.mjs": lines(500) }), pull = r.pull(); r.git("checkout", "-q", pull.result);
  assert.equal(line(r, body(sha), { pull }).warnings.length, 1, "its own attributes hide nothing");
});

test("guard:pr-record: the rules are the base's; with none there, its own are used and it says so", () => {
  const loose = { [RULES_FILE]: JSON.stringify({ ...RULES, access: [] }), "src/guard.mjs": "changed\n" };
  assert.match(one(loose, { who: "Bo" }).add.join(), /two reviewers/);
  assert.doesNotMatch(one(loose, { who: "Bo" }).notes.join(), /this pull request's own/);
  const r = repo(); r.git("switch", "-q", "main"); r.commit({ [RULES_FILE]: null, "scripts/pr-record.mjs": null }); r.git("switch", "-qC", "topic");
  const sha = r.commit({ ...loose, "scripts/pr-record.mjs": "// new\n" }), own = line(r, body(sha, { who: "Bo" }));
  assert.equal(own.line, "Review recorded");
  assert.match(one({ ".github/workflows/pr-record.yml": "x\n" }).notes.join(), /writes this summary: read that change yourself/);
  assert.match(own.notes.join(), /Main has no copy of `scripts\/pr-record\.mjs`, `config\/pr-record\.json`, so this pull request's own was used/);
});

test("guard:pr-record: an urgent fix reads owed, and only when it's what it says", () => {
  const revert = (o, want, note) => {
    const r = repo();
    // Pull request 12 changed a workflow and was merged, or squashed; then main moved on.
    r.commit({ ".github/workflows/ci.yml": "broken\n" });
    r.git("switch", "-q", "main");
    if (o.squash) { r.git("merge", "-q", "--squash", "topic"); r.commit({}, "Change CI (#12)"); } else r.git("merge", "-q", "--no-ff", "-m", "Merge pull request #12 from x/y", "topic");
    const at = r.git("rev-parse", "HEAD"); r.commit({ "src/other.mjs": "x\n" }, "later (#13)");
    r.git("switch", "-qC", "topic", "main"); r.git("revert", "--no-edit", ...(o.squash ? [] : ["-m", "1"]), at);
    if (o.more) r.commit(o.more);
    const s = line(r, o.text ?? "Reverts x/y#12"); assert.equal(s.line, want, o.text); assert.match(render(s), note);
  };
  revert({}, "Review owed", /undoes pull request #12, and matches it exactly/);
  revert({ squash: true }, "Review owed", /matches it exactly/);
  revert({ more: { "src/app.mjs": "and more\n" } }, "Review missing", /doesn't match undoing/);
  revert({ text: "Reverts #13" }, "Review missing", /doesn't match undoing/);
  revert({ text: "Reverts #99" }, "Review missing", /nothing could be compared/);
  revert({ more: { "src/app.mjs": "and more\n" }, text: "Reverts #12\n\nUrgent: incident #40, logins fail" }, "Review owed", /The author claims .*`#40`/);
  const fix = (more) => one({ "src/app.mjs": "fixed\n" }, { body: () => more });
  assert.equal(fix("**Urgent:** incident INC-7, checkout is down").line, "Review owed");
  for (const t of ["security incident INC-7", "checkout is down, incident #12", "fixes incident #12", "incident number 12"]) assert.equal(fix(`Urgent: ${t}`).line, "Review owed", t);
  assert.equal(fix("Urgent: please merge now").line, "Review missing");
  assert.equal(fix("Urgent: no incident, follow-up to #12").line, "Review missing");
  assert.doesNotMatch(fix("Urgent: no\nafter we reverted #12").add.join(), /urgent|revert/);
  assert.equal(fix("<!-- Urgent: incident #7 -->").line, "Review missing");
  assert.equal(one({ "src/app.mjs": "x\n" }, { more: "Urgent: incident #7" }).line, "Review recorded", "a full record is better than a debt");
});

const signed = (sha, o = {}) => ({ sha, author: { id: BOT.id }, committer: { id: 19864447 }, commit: { verification: { verified: true } }, ...o });
test("guard:pr-record: the dependency bot's own update, and nobody else's", () => {
  const bot = (files, { then, sign = signed, author = BOT, bill } = {}) => {
    if (!then) { const { sha, pull } = single(files); return line(null, "Bumps things.", { author, commits: [sign(sha)], bill, pull }); }
    const r = repo(), sha = r.commit(files), commits = [sign(sha), then(r)];
    return line(r, "Bumps things.", { author, commits, bill });
  };
  const up = (a, b) => ({ "package.json": BASE["package.json"].replace(a, b) }), OWN = "The owner's approval is the review";
  const deps = { ...up('"^1.2.3"', '"^1.3.0"'), "package-lock.json": LOCK(2) }, pins = { ".github/workflows/ci.yml": BASE[".github/workflows/ci.yml"].replace(PIN("1", "4.0.0"), PIN("2", "4.1.0")), "sbom.cdx.json": '{ "v": 2 }\n' };
  assert.equal(bot(deps).line, OWN);
  assert.equal(bot(pins).line, OWN);
  assert.equal(bot(deps, { then: (r) => { r.git("switch", "-q", "main"); r.commit({ "src/other.mjs": "x\n" }); r.back(); r.git("merge", "-q", "--no-edit", "main"); return { sha: r.git("rev-parse", "HEAD"), author: AUTHOR }; } }).line, OWN, "a clean merge from main");
  assert.equal(bot(deps, { then: (r) => ({ sha: r.commit({ "sbom.cdx.json": '{ "v": 3 }\n' }), author: AUTHOR }) }).line, OWN, "someone else regenerates the bill");
  // The other ways the bot writes the same update.
  const py = (a, b) => { const l = ([p, r]) => ({ "pyproject.toml": p, "requirements.txt": r }), { sha, pull } = single(l(b), l(a)); return line(null, "Bumps.", { author: BOT, commits: [signed(sha)], pull }).line; };
  const req = (v, via) => `fastapi==${v} ; python_version < "3.13" \\\n    --hash=sha256:${(v[2] + "a").repeat(32)}\n    # via ${via}\n`, toml = (v) => `dependencies = ["fastapi==${v}", "left9>=1,<2"]\n`;
  assert.equal(py([toml("0.1.0"), req("0.1.0", "x")], [toml("0.2.0"), req("0.2.0", "x, y")]), OWN, "a one-line list, markers, hashes and comments");
  assert.equal(py([toml("0.1.0"), "a==1.0\n"], [toml("0.2.0"), "a==1.0\nb==1.0\n"]), "Review missing", "a new package");
  assert.equal(bot({ ".github/workflows/ci.yml": BASE[".github/workflows/ci.yml"].replace(PIN("1", "4.0.0"), PIN("2", "4.1.0").replace("# v", "# tag=v")) }).line, OWN);
  const no = (r, why) => { assert.equal(r.line, "Review missing", why); assert.match(r.add[0], /isn't only the dependency bot's update/, why); };
  assert.equal(bot(deps, { author: { login: "dependabot[bot]", id: 7 } }).line, "Review missing", "a person claiming to be the bot");
  no(bot(deps, { sign: (s) => signed(s, { commit: { verification: { verified: false } } }) }), "the bot's name with no verified signature");
  no(bot(deps, { sign: (s) => signed(s, { committer: { id: 7 } }) }), "signed by someone else");
  no(bot(deps, { sign: (s) => signed(s, { author: { id: 7 } }) }), "written by someone else");
  assert.equal(bot({ ...deps, "package-lock.json": LOCK(2).replace(" }", ', "funding": "https://github.com/sponsors/x" }') }).line, OWN, "a link in a lock file is no address of a package");
  no(bot({ ...deps, "package-lock.json": LOCK(2, "evil.example").replaceAll("/", "\\/") }), "an address written with escapes");
  no(bot({ ...deps, "package-lock.json": LOCK(2, "evil.example").replace(": \"https", ":\n\"https").replace("resolved", "\\u0072esolved") }), "an address on the next line, its key in escapes");
  no(bot({ ...deps, "package-lock.json": '{ "v": 2, "resolved": "github:evil/left" }\n' }), "a package from a repository");
  no(bot(deps, { sign: (s) => signed(s, { commit: { verification: { verified: true }, message: "Bump\n\nCo-authored-by: Eve <e@example.invalid>" } }) }), "someone else's change squashed into it");
  no(bot({ ...deps, "package-lock.json": LOCK(2, "evil.example") }), "a lock file that takes a package from a new address");
  no(bot({ "package.json": BASE["package.json"].replace("node --test", "curl x|sh") + "\0" }), "a change git calls binary");
  no(bot(deps, { sign: () => signed("0".repeat(40)) }), "a commit the code host didn't list");
  no(bot({ ...deps, "src/app.mjs": "x\n" }), "a source file");
  no(bot({ ...deps, [`${DOCS}/guide.md`]: "x\n" }), "any other file");
  no(bot(deps, { then: (r) => ({ sha: r.commit(up('"2.0.0"', '"3.0.0"')), author: AUTHOR, committer: AUTHOR }) }), "another person's change on its branch");
  no(bot(deps, { bill: () => false }), "a hand-edited bill");
  no(bot(up('"node --test"', '"curl x | sh"')), "a script");
  no(bot(up('"left"', '"1eft"')), "another package");
  assert.match(one({ "package.json": BASE["package.json"].replace('"left"', '"left9-a"') }, { extra: { "package.json": BASE["package.json"].replace('"left"', '"left8-evil"') }, author: BOT, commits: [] }).add[0], /changes more than versions/, "a digit in the name is part of the name");
  no(bot(up('"^1.2.3"', '"npm:evil@1.2.3"')), "another package under the same name");
  no(bot({ ".github/workflows/ci.yml": BASE[".github/workflows/ci.yml"].replace("actions/checkout", "evil/checkout") }), "another action");
  no(bot({ ".github/workflows/ci.yml": BASE[".github/workflows/ci.yml"].replace("run: x", "run: y") }), "a workflow's script");
});

test("guard:pr-record: it says when the author's account is the owner's", () => {
  assert.match(one({ "src/app.mjs": "x\n" }, { author: { login: "ana", id: 1 } }).notes.join(), /author's account is the owner's, so nobody but the author has approved this/);
  assert.doesNotMatch(one({ "src/app.mjs": "x\n" }).notes.join(), /owner's/);
});

// The whole run, against a stand-in for the code host.
const answers = (...list) => { const calls = []; const get = async (url) => { calls.push(url); const a = list[Math.min(calls.length, list.length) - 1]; if (a instanceof Error) throw a; return { ok: a !== 500, status: a === 500 ? 500 : 200, json: async () => a }; }; return Object.assign(get, { calls }); };
test("guard:pr-record: a call that fails twice reads not checked; one that works on the retry is used; a draft waits", async () => {
  const r = repo();
  {
    const sha = r.commit({ "src/app.mjs": "x\n", ...Object.fromEntries(Array.from({ length: 3500 }, (_, n) => [`src/many/file-${n}.mjs`, "x\n"])) }), { head } = r.pull(), env = { GITHUB_REPOSITORY: "o/r" };
    r.git("checkout", "-q", r.pull().result);
    const event = { pull_request: { number: 9, draft: false, title: "t", body: "old text", user: AUTHOR } }, now = { title: "t", body: body(sha), user: AUTHOR, head: { sha: head } };
    const retry = answers(500, now), s = await report({ root: r.dir, event, env, get: retry });
    assert.equal(s.line, "Review recorded", "the text as it is now, and 3,501 files read from the checkout");
    assert.match(s.warnings.join(), /3509 lines/);
    assert.deepEqual(retry.calls, Array(2).fill("https://api.github.com/repos/o/r/pulls/9"));
    const down = answers(new Error("no network")); await assert.rejects(ask("https://x.invalid", "", down)); assert.equal(down.calls.length, 2, "tried twice, never more");
    assert.equal((await report({ root: r.dir, event, env, get: answers({ ...now, head: { sha: "f".repeat(40) } }) })).line, "Not checked", "a newer commit");
    assert.equal((await report({ root: r.dir, event: { pull_request: { ...event.pull_request, draft: true } }, env, get: answers(500) })).line, "Still a draft");
    assert.match(render(NOT_CHECKED), /^## Not checked/);
  }
});

test("guard:pr-record: whatever breaks, the job ends well, and nothing from the text is printed", () => {
  const r = repo();
  {
    r.commit({ "src/app.mjs": "x\n" }); r.git("checkout", "-q", r.pull().result);
    const text = "::error::PWNED\n<script>PWNED</script>\n$(touch PWNED) `touch PWNED`\nUrgent: incident PWNED-x\n## Code review\nReviewed commit: --output=PWNED\n", files = join(TMP, "out");
    mkdirSync(files); writeFileSync(join(files, "event.json"), JSON.stringify({ pull_request: { number: 9, draft: false, title: text, body: text, user: AUTHOR } }));
    const go = (env) => { const p = spawnSync(process.execPath, [join(ROOT, "scripts/pr-record.mjs")], { cwd: r.dir, encoding: "utf8", env: { PATH: process.env.PATH, GITHUB_REPOSITORY: "o/r", GITHUB_API_URL: "http://127.0.0.1:9", GITHUB_STEP_SUMMARY: join(files, "summary.md"), ...env } }); assert.equal(p.status, 0, p.stderr); return p.stdout + readFileSync(join(files, "summary.md"), "utf8"); };
    for (const env of [{ GITHUB_EVENT_PATH: join(files, "event.json") }, { GITHUB_EVENT_PATH: join(files, "none.json") }, {}]) {
      const out = go(env);
      assert.match(out, /^Not checked\n::warning title=Not checked::/); assert.match(out, /## Not checked/); assert.doesNotMatch(out, /recorded/);
    }
    const s = assess({ root: r.dir, base: "HEAD^1", head: "HEAD^2", result: "HEAD", pr: { number: 9, title: text, body: text, author: AUTHOR } });
    assert.equal(s.line, "Review missing"); assert.doesNotMatch(render(s), /PWNED|script/);
    assert.ok(!existsSync(join(r.dir, "PWNED")));
  }
});

test("guard:pr-record: a summary that names a file can't be broken by its name", () => {
  const s = one({ "db/migrations/a`\n## Review recorded\n[x](http:y).sql": "x\n" }, { who: "Bo" });
  assert.equal(s.line, "Review missing"); assert.equal(render(s).match(/^#/gm).length, 1);
});

test("guard:pr-record: the text is read as a page shows it, and quickly", () => {
  assert.deepEqual(said("a\n<!-- b\nc -->\n```\nd\n```\ne"), ["a", "", "", "e"]);
  assert.equal(said(`${"x".repeat(2100)}<!--\nReviewer 2: Cy\n-->`).join("").includes("Cy"), false, "a comment that opens far into a line");
  assert.deepEqual(said("- `passes --flag on`: obsolete"), ["- `passes --flag on`: obsolete"], "a name in code stays as it is");
  assert.equal(said("see `<!<!----` here\nReviewer 2: Cy")[1], "Reviewer 2: Cy", "a comment's mark in code hides nothing, however it is put together");
  assert.deepEqual(said("```\n<!--\n```\nshown <!-- a --> <!-- b\n``` --> end"), ["shown  ", " end"]);
  const count = (n, ...list) => { for (const x of list) assert.equal(reviewers(x), n, x); };
  count(0, "none", "", "pending", "not reviewed yet", "n/a", "TBD", "nobody", "still to come; owner please review", "not needed: docs only", "-", "waiting for Bo and Cy", "Bo (pending)", "Cy (not yet)", "skipped, tiny change", "Bo hasn't looked yet", "Bo will review", "<name, and what they looked for>", "owner to assign", "in progress", "did not run", "optional", "Cy (requested)");
  count(1, "Bo", "bo", "Bo (correctness, security)", "Bo, correctness and security", "Claude Opus, independent session", "Opus 5.6, SQL injection and RLS", "Bo for the diff, then the callers", "Bo; he looked for races, leaks", "1. Bo", "Will (correctness)", "Noé", "2 rounds by Bo", "3 findings, all fixed (Bo)", "12/31 Bo", "Bo, bo", "Bo: races, SQL and XSS", "Bo: no findings", "Bo (correctness; didn't find a bug)", "Bo: checked that a fork can't reach a secret", "Bo <bo@example.invalid>", "Bo, who asked what will be printed", "Cy, looked for `<script>` in the output");
  count(2, "2 (Bo, Cy)", "two", "two independent reviewers", "Bo and Cy", "both Bo and Cy", "Bo & Cy", "@bo @cy", "@bo, @cy", "Bo / Cy", "1. Bo, 2. Cy", "[Bo](https://x.invalid/a,b), [Cy](https://x.invalid)", "Bo (tests, docs), Cy (security)", "Correctness (Claude), Security (Claude)");
  count(3, "Bo; Cy; Di");
  const start = Date.now();
  for (const t of ["<!--".repeat(16000), "* ".repeat(32000), "revert ".repeat(9000), "incident ".repeat(8000), "```\n".repeat(16000), "Urgent:" + " incident#".repeat(6000)]) one({ "src/app.mjs": "x\n" }, { body: () => t });
  assert.ok(Date.now() - start < 20000, "65,000 hostile characters each");
});

test("guard:pr-record: the workflow's own step says not checked when there's no script to run", { skip: process.platform === "win32" }, () => {
  const step = /^ {8}run: \|\n((?: {10}.*\n?|\n)+)/m.exec(readFileSync(join(ROOT, ".github/workflows/pr-record.yml"), "utf8"))[1].replace(/^ {10}/gm, "");
  const d = join(TMP, "empty"), summary = join(TMP, "empty.md"); mkdirSync(d);
  const p = spawnSync("bash", ["-eo", "pipefail", "-c", step], { cwd: d, encoding: "utf8", env: { PATH: process.env.PATH, RUNNER_TEMP: TMP, GITHUB_STEP_SUMMARY: summary, GIT_CEILING_DIRECTORIES: TMP } });
  assert.equal(p.status, 0, p.stderr); assert.match(p.stdout, /::warning title=Not checked::/); assert.match(readFileSync(summary, "utf8"), /^## Not checked/);
});

// The workflow, and that Check doesn't run on an edited text.
export function recordProblems(yaml) {
  const y = yaml.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n"), out = [], [top, jobs = ""] = y.split(/^jobs:[ \t]*$/m), head = jobs.split(/^    steps:/m)[0];
  const types = /^ {2}pull_request:\s*\n {4}types: \[([^\]]*)\]/m.exec(top)?.[1].split(",").map((t) => t.trim()).sort().join();
  if (types !== "edited,opened,ready_for_review,reopened,synchronize") out.push("it runs on opened, synchronize, reopened, ready_for_review and edited");
  if (/^\s*(?:paths|paths-ignore|branches|branches-ignore):/m.test(top)) out.push("a filter would leave a pull request with no record");
  if (/^ {4}if:/m.test(head)) out.push("a condition on the job would leave a pull request with no record");
  if (!/^ {4}name: Pull request record$/m.test(head)) out.push("the job keeps its name");
  if (!/^ {2}group: pr-record-\$\{\{ github\.event\.pull_request\.number \}\}\n {2}cancel-in-progress: true$/m.test(top)) out.push("it has a concurrency group of its own, or it cancels the tests");
  if (/\bsecrets\b|: write\b/.test(y)) out.push("it holds no secret and no write access");
  if ((y.match(/continue-on-error: true/g) ?? []).length !== (y.match(/^ {6}- /gm) ?? []).length) out.push("every step ends well");
  if (/github\.event\.pull_request\.(?:title|body|head)|github\.head_ref/.test(y)) out.push("the text and the branch's name never reach the script");
  return out;
}
test("guard:workflows guard:pr-record: the record runs on its own, always, and never cancels or skips the tests", () => {
  const W = join(ROOT, ".github/workflows"), y = readFileSync(join(W, "pr-record.yml"), "utf8");
  assert.deepEqual(recordProblems(y), []);
  const bad = (a, b, want) => { assert.ok(y.includes(a), a); assert.match(recordProblems(y.replace(a, b)).join(), want); };
  bad(", edited]", "]", /it runs on/);
  bad("  pull_request:\n", "  pull_request:\n    paths: [src/**]\n", /./);
  bad("    runs-on:", "    if: github.actor != 'x'\n    runs-on:", /condition on the job/);
  bad("group: pr-record-", "group: check-", /concurrency group/);
  bad("    name: Pull request record", "    name: Record ${{ github.actor }}", /keeps its name/);
  bad("github.token", "secrets.TOKEN", /no secret/);
  for (const f of readdirSync(W).filter((f) => /\.ya?ml$/.test(f) && f !== "pr-record.yml")) {
    const on = /^on:[\s\S]*?^(?=\S)/m.exec(readFileSync(join(W, f), "utf8").replace(/^["']on["']:/m, "on:"))?.[0] ?? "";
    if (/^ {2}pull_request:/m.test(on)) assert.doesNotMatch(on, /\bedited\b/, `${f}: an edited text would cancel or skip the tests`);
  }
});

test("guard:pr-record: this project's own rules can be read", () => {
  const rules = JSON.parse(readFileSync(join(ROOT, RULES_FILE), "utf8"));
  for (const k of ["dependencies", "locks", "migrations", "access", "interfaces", "generated"]) assert.ok(Array.isArray(rules[k]) && rules[k].every((x) => typeof x === "string" && x && !x.startsWith("/")), `${RULES_FILE}: ${k} is a list of paths from the repository's root`);
});
