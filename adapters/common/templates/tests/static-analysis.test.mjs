// guard:static-analysis (playbook: ADR-0004 rule 9). What the code scan's report means, how it's installed, and where
// CI runs it. The scan itself runs in CI's check job (scripts/static-analysis.mjs --scan). The cases are shared with the
// Python stack: static-analysis-cases.json.
import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { newPins, pinAgeProblems, scanLockProblems } from "../scripts/dependencies.mjs";
import { install, installProblems, judge, LOCK, marks, nameProblems, newOnes, NOT_HERE, optIn, orderProblems, RULES, scan, summary } from "../scripts/static-analysis.mjs";
import { scanPackages } from "../scripts/sbom.mjs";

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, "..");
const CASES = JSON.parse(readFileSync(join(HERE, "static-analysis-cases.json"), "utf8"));
const starts = (got, want, why) => { assert.equal(got.length, want.length, `${why}: ${JSON.stringify(got)}`); for (const w of want) assert.ok(got.some((g) => g.startsWith(w)), `${why}: ${w} in ${JSON.stringify(got)}`); };

test("guard:static-analysis: a finding, a file not read and a suppression with no reason each fail", () => {
  for (const { why, files, status, report, problems, suppressed = 0 } of CASES.judge) {
    const r = judge({ files, status, report });
    starts(r.problems, problems, why); assert.equal(r.suppressed.length, suppressed, why);
  }
});

test("guard:static-analysis: the summary names every new suppression, with no markup from its reason", () => {
  const { path, base, head, lines } = CASES.new, all = marks(path, head), fresh = newOnes(all, () => base);
  assert.deepEqual(fresh.map((m) => m.line), lines);
  assert.equal(newOnes(all, () => null).length, 3, "no base: all are new");
  for (const [why, was, now, line, end, isNew] of CASES.changed.cases) {
    const r = judge({ files: { "a.js": now }, status: 0, report: { results: [{ check_id: CASES.changed.rule, path: "a.js", start: { line }, end: { line: end } }], errors: [], paths: { scanned: ["a.js"] } } });
    assert.deepEqual(r.problems, [], why); assert.equal(newOnes(r.suppressed, () => was).length, isNew ? 1 : 0, why);
  }
  const text = summary(all, fresh);
  assert.match(text, /2 finding\(s\) newly suppressed/); assert.match(text, /a\.js:3/); assert.doesNotMatch(text, /\]\(http/);
  assert.match(summary(all, []), /No finding is newly suppressed/);
});

test("guard:dependencies: the code scan's lockfile has exact versions, hashes and one index", () => {
  for (const good of CASES.lock.good) assert.deepEqual(scanLockProblems(good), [], good);
  for (const [why, text, problem] of CASES.lock.bad) assert.ok(scanLockProblems(text).some((p) => p.includes(problem)), `${why}: ${scanLockProblems(text)}`);
  assert.equal(scanLockProblems(null).length, 1);
  if (optIn()) assert.deepEqual(scanLockProblems(readFileSync(join(ROOT, LOCK), "utf8")), []);
});

test("guard:dependency-age: a new or changed package of the code scan is old enough", async () => {
  const { base, head, new: want } = CASES.lock.changes, pins = newPins(head, base), now = Date.parse("2027-01-30T00:00:00Z");
  assert.deepEqual(pins.map((e) => `${e.name}@${e.version}`), want);
  const meta = (...days) => async () => ({ urls: days.map((d) => ({ upload_time_iso_8601: new Date(now - d * 86400000).toISOString() })) });
  assert.deepEqual(await pinAgeProblems(pins, { meta: meta(15, 40), now }), []);
  assert.equal((await pinAgeProblems(pins, { meta: meta(40, 13), now })).length, 2, "one file of an old release is new");
  assert.deepEqual(await pinAgeProblems(pins, { meta: meta(13), now, allowed: want }), [], "an exception that hasn't expired");
  assert.equal((await pinAgeProblems(pins, { meta: async () => ({ urls: [] }), now })).length, 2, "no upload time");
  assert.equal((await pinAgeProblems(pins, { meta: async () => ({ urls: [{ upload_time_iso_8601: "soon" }] }), now })).length, 2, "an upload time that can't be read");
  assert.equal((await pinAgeProblems(pins, { meta: async () => ({ urls: [{ upload_time_iso_8601: "2026-01-01T00:00:00Z" }, {}] }), now })).length, 2, "one file with no upload time");
  assert.equal((await pinAgeProblems(pins, { meta: async () => { throw new Error("HTTP 503"); }, now })).length, 2, "the index can't be reached");
});

test("guard:sbom: the code scan's packages are listed", () => {
  assert.deepEqual(scanPackages(CASES.lock.changes.head).map((c) => c.purl), ["pkg:pypi/a@1.0", "pkg:pypi/b@1.0", "pkg:pypi/c@2.0"]);
});

test("guard:workflows: the code scan runs in the check job, before the project's own code, and can't be skipped", () => {
  const put = (s) => s.replace("{{DIRECT}}", "node --test tests/secrets.test.mjs").replace("tests/mine", "tests/mine.test.mjs").replace("{{SELF}}", "tests/static-analysis.test.mjs").replace("{{AGE}}", "node scripts/dependencies.mjs --age").replace("{{SCAN}}", "node scripts/static-analysis.mjs --scan");
  const { yaml, bad, installs } = CASES.order;
  assert.deepEqual(orderProblems(put(yaml)), []);
  for (const [why, from, to] of CASES.order.good) assert.deepEqual(orderProblems(put(yaml).replaceAll(from, () => to)), [], why);
  for (const [why, from, to, problem] of bad) {
    assert.ok(yaml.includes(from), why);
    const got = orderProblems(put(yaml.replace(from, () => to)));
    assert.ok(got.some((p) => p.includes(problem)), `${why}: ${JSON.stringify(got)}`);
  }
  for (const [file, text, bad] of CASES.order.names) assert.equal(nameProblems(file, text).length, bad ? 1 : 0, text);
  for (const l of installs.good) assert.deepEqual(installProblems(l), [], l);
  for (const l of installs.bad) assert.equal(installProblems(l).length, 1, l);
  const dir = join(ROOT, ".github/workflows"), here = (f) => readFileSync(join(dir, f), "utf8");
  if (!optIn()) return;
  assert.deepEqual(readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)).flatMap((f) => [...installProblems(here(f)).map((p) => `${f}: ${p}`), ...nameProblems(f, here(f))]), []);
  assert.deepEqual(orderProblems(here("ci.yml")), []);
});

// A stand-in for Python, and for the scanner: it writes down what it was called with. Downloads fail as often as told.
const STUB = `#!/usr/bin/env bash
echo "$* | PIP_INDEX_URL=\${PIP_INDEX_URL:-} PIP_CONFIG_FILE=\${PIP_CONFIG_FILE:-}" >> "$(dirname "$(readlink -f "$0")")/log"
here="$(dirname "$(readlink -f "$0")")"
case "$*" in
  *"-m venv "*) mkdir -p "\${!#}/bin"; ln -s "$here/python" "\${!#}/bin/python" ;;
  *" pip "*" download "*) n=$(cat "$here/fails"); if [ "$n" -gt 0 ]; then echo $((n - 1)) > "$here/fails"; echo "ERROR: no route" >&2; exit 1; fi; touch "$here/got" ;;
  *" pip "*" install "*) [ -e "$here/got" ] || exit 1 ;;
esac
`;
const inTemp = (fn) => { const d = mkdtempSync(join(tmpdir(), "sast-")); try { return fn(d); } finally { rmSync(d, { recursive: true, force: true }); } };

test("guard:static-analysis: the install checks every hash, uses one index, and tries it twice", () => {
  const run = (fails, got) => inTemp((d) => {
    writeFileSync(join(d, "python"), STUB); chmodSync(join(d, "python"), 0o755); writeFileSync(join(d, "fails"), String(fails)); if (got) writeFileSync(join(d, "got"), "");
    process.env.PIP_INDEX_URL = "https://x.example/simple";
    const err = console.error; console.error = () => {};
    let result; try { result = install({ python: join(d, "python"), dir: d, lock: "L", wait: 0 }); } catch (e) { result = e.message; } finally { console.error = err; delete process.env.PIP_INDEX_URL; }
    return { result, log: readFileSync(join(d, "log"), "utf8").trim().split("\n") };
  });
  const count = (r, word) => r.log.filter((l) => l.includes(` ${word} `)).length;
  const kept = run(0, true); assert.match(kept.result, /sast\/bin\/semgrep$/); assert.equal(count(kept, "download"), 0, "packages kept from an earlier run need no index");
  const fresh = run(0); assert.match(fresh.result, /semgrep$/); assert.equal(count(fresh, "download"), 1);
  const once = run(1); assert.match(once.result, /semgrep$/); assert.equal(count(once, "download"), 2);
  const down = run(9); assert.match(down.result, /couldn't install the scanner/); assert.equal(count(down, "download"), 2);
  for (const l of [...kept.log, ...fresh.log].filter((l) => l.includes(" pip "))) {
    assert.ok(l.includes("--isolated") && l.includes("--require-hashes --only-binary :all: -r L"), l);
    assert.ok(l.includes(" download ") ? l.includes("--index-url https://pypi.org/simple ") : l.includes("--no-index "), l);
    assert.match(l, /PIP_INDEX_URL= PIP_CONFIG_FILE=\/dev\/null$/);
  }
});

test("guard:static-analysis: the scan contacts nobody, ignores no file, and names each file as the project does", () => inTemp((d) => {
  writeFileSync(join(d, "semgrep"), `#!/usr/bin/env node
const { writeFileSync } = require("node:fs"), a = process.argv.slice(2), out = a.find((x) => x.startsWith("--output=")).slice(9), t = a.slice(a.indexOf("--config") + 2);
writeFileSync(${JSON.stringify(join(d, "seen"))}, JSON.stringify({ a, env: process.env }));
writeFileSync(out, JSON.stringify({ results: [{ check_id: "x.js-eval", path: t[1], start: { line: 1 } }], errors: [], paths: { scanned: t } }));`); chmodSync(join(d, "semgrep"), 0o755);
  const files = { "a.js": "", "b.mts": "eval(x)", tool: "#!/usr/bin/env python3\n", "tests/c.test.js": "" };
  for (const f of ["a.js", "b.mts", "tool"]) writeFileSync(join(d, f), files[f]);
  process.env.SOME_TOKEN = "t";
  const { report } = scan({ semgrep: join(d, "semgrep"), root: d, files, dir: d, rules: "R" }); delete process.env.SOME_TOKEN;
  const { a, env } = JSON.parse(readFileSync(join(d, "seen"), "utf8"));
  assert.deepEqual(report.paths.scanned, Object.keys(files)); assert.equal(report.results[0].path, "b.mts");
  for (const flag of ["--metrics=off", "--disable-version-check", "--disable-nosem", "--max-target-bytes=0", "--json"]) assert.ok(a.includes(flag), flag);
  assert.deepEqual([env.SEMGREP_SEND_METRICS, env.SEMGREP_ENABLE_VERSION_CHECK, env.SOME_TOKEN], ["off", "0", undefined]);
  assert.match(a.find((x) => x.includes("b.mts")), /b\.mts\.ts$/); assert.match(a.find((x) => x.includes("tool")), /tool\.py$/);
}));

test("guard:static-analysis: the project has its rules and lockfile, and says where the scan runs", () => {
  if (!optIn()) { console.log("- guard:static-analysis is off: optIns.staticAnalysis isn't set"); return; }
  for (const f of [LOCK, RULES]) assert.ok(existsSync(join(ROOT, f)), `${f} is missing`);
  assert.ok(readFileSync(join(ROOT, RULES), "utf8").match(/^  - id: /gm)?.length >= 15, `${RULES} has the playbook's rules`);
  if (!process.env.GITHUB_ACTIONS) console.log(NOT_HERE);
});
