// guard:platform-drift (playbook: ADR-0004 rule 11). The comparison of the code host's rules with config/platform.json
// (scripts/platform-drift.mjs), on stubbed answers; and this project's own file and its place in CI. The comparison itself
// runs in CI's check job and in Health. The cases are shared with the Python stack. It waits for optIns.platformDrift.
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { byHandItems, FILE, fileProblems, host, reason, run } from "../scripts/platform-drift.mjs";
import { platformStepProblems, PLATFORM_STEP } from "../scripts/static-analysis.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => (existsSync(join(ROOT, f)) ? readFileSync(join(ROOT, f), "utf8") : null);
const CASES = JSON.parse(read("tests/platform-cases.json"));

// Answers each path from the case, one per call when it lists several. A path it doesn't know is a failed test.
function stub(answers) {
  const all = { ...CASES.base, ...answers }, seen = {};
  return async (path) => {
    assert.ok(path in all, `asked for ${path}`);
    const n = seen[path] = (seen[path] ?? 0) + 1, a = Array.isArray(all[path]) ? all[path][n - 1] : all[path];
    if (a.error) throw new Error(a.error);
    return a;
  };
}

test("guard:platform-drift: each difference and each answer that can't be read fails, in its own words", async () => {
  for (const c of CASES.cases) {
    const r = await run({ file: JSON.stringify(CASES.file), record: c.record ?? {}, register: c.register ?? "", get: stub(c.answers), repo: "o/r", today: c.today ?? CASES.today, ci: c.ci ?? true, health: c.health ?? false, wait: 0 });
    const out = r.lines.join("\n");
    assert.equal(r.code, c.code, `${c.why}: ${out}`);
    for (const s of c.says) assert.ok(out.includes(s), `${c.why}: no "${s}" in: ${out}`);
    for (const s of c.never ?? []) assert.ok(!out.includes(s), `${c.why}: "${s}" in: ${out}`);
  }
});

test("guard:platform-drift: the file holds what's needed and nothing about a person or a value", () => {
  for (const c of CASES.files) {
    const got = fileProblems(JSON.stringify(c.file), CASES.today);
    if (c.says === null) assert.deepEqual(got, [], c.why);
    else assert.ok(got.some((p) => p.includes(c.says)), `${c.why}: ${JSON.stringify(got)}`);
  }
  assert.match(fileProblems(null)[0], /is missing/);
  assert.match(fileProblems("{")[0], /isn't valid JSON/);
});

test("guard:platform-drift: the token goes to one host, and a slow answer is a timeout", async () => {
  const seen = [];
  const s = createServer((req, res) => {
    seen.push(req.url, req.headers.authorization);
    if (req.url === "/moved") { res.writeHead(301, { location: "/other" }); res.end("{}"); } else if (req.url === "/ok") res.end('{"a":1}'); else if (req.url === "/html") res.end("<html>");
  });
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
  try {
    const get = host({ base: `http://127.0.0.1:${s.address().port}`, token: "t", ms: 300 });
    assert.deepEqual(await get("/ok"), { status: 200, body: { a: 1 } });
    assert.equal((await get("/moved")).status, 301);
    assert.ok(!seen.includes("/other"), "a redirect isn't followed");
    assert.ok(seen.includes("Bearer t"));
    await assert.rejects(get("/html"), /isn't JSON/);
    await assert.rejects(host({ base: "http://127.0.0.1:1", token: "ab\ncd" })("/ok"), (e) => /space or a line break/.test(e.message) && !/ab|cd/.test(e.message), "a broken token isn't quoted");
    assert.equal(reason(new TypeError('Headers.append: "Bearer ab" is an invalid header value')), "no answer (TypeError)");
    await assert.rejects(get("/slow"), /timeout|timed out|abort/i);
    await assert.rejects(host({ base: "http://127.0.0.1:1", until: 0 })("/ok"), /timed out/, "past the whole run's limit");
  } finally { s.closeAllConnections(); s.close(); }
});

test("guard:platform-drift: an argument it doesn't know is refused, and in CI it waits for its key", async () => {
  const sh = (args, env) => new Promise((ok) => execFile(process.execPath, [join(ROOT, "scripts/platform-drift.mjs"), ...args], { env: { PATH: process.env.PATH, ...env } }, (e, out, err) => ok({ code: e?.code ?? 0, out: out + err })));
  for (const a of [[], ["--compare\u00a0"], ["--compare", "--health"], ["--compare", "--repo"]]) assert.equal((await sh(a, {})).code, 2, a.join(" "));
  if (JSON.parse(read(".playbook.json") ?? "{}").optIns?.platformDrift === true) return;
  const r = await sh(["--compare"], { GITHUB_ACTIONS: "true" });
  assert.equal(r.code, 0); assert.match(r.out, /off\. It waits for optIns\.platformDrift/);
});

test("guard:workflows: the platform comparison runs on every pull request, reports, and stops nothing", () => {
  const good = `on: push\njobs:\n  check:\n    permissions:\n      contents: read\n    steps:\n      - name: Get the code\n        uses: actions/checkout@${"a".repeat(40)}\n      - ${PLATFORM_STEP.split("\n").join("\n        ").replace(/^( +)GH_TOKEN/m, "$1  GH_TOKEN").replace("timeout-minutes: N", "timeout-minutes: 1").replace(/^- /, "")}\n      - name: Playbook guards no check script can drop\n        if: "!cancelled()"\n        run: node --test tests/secrets.test.mjs\n`;
  const fixed = good.replace('"!cancelled()"', "a && !cancelled()");
  assert.deepEqual(platformStepProblems(fixed), []);
  const step = /      - name: Platform settings[\s\S]*?--compare\n/.exec(fixed)[0];
  for (const [why, bad] of [["missing", fixed.replace(step, "")], ["after the guards", fixed.replace(step, "") + step], ["on a push too", fixed.replace(" && github.event_name == 'pull_request'", "")],
    ["skipped on docs", fixed.replace("github.event_name == 'pull_request'", "github.event_name == 'pull_request' && steps.scope.outputs.scope != 'docs'")],
    ["allowed to fail", fixed.replace("        timeout-minutes: 1\n", "        timeout-minutes: 1\n        continue-on-error: true\n")], ["later steps stop when it fails", fixed.replace("a && !cancelled()", "a")],
    ["the token for the whole job", fixed.replace("    steps:", "    env:\n      GH_TOKEN: ${{ github.token }}\n    steps:")], ["the token for the whole workflow", `env:\n  GH_TOKEN: \${{ github.token }}\n${fixed}`],
    ["the token in another step", fixed.replace("        run: node --test", "        env:\n          T: ${{ github.token }}\n        run: node --test")], ["a script before it", fixed.replace(step, `      - name: Build\n        run: node scripts/build.mjs\n${step}`)], ["a first step whose dash is alone", fixed.replace("    steps:\n", "    steps:\n      -\n        name: Prepare\n        run: ./x.sh\n")], ["a setting that loads code", fixed.replace("    steps:", "    env:\n      NODE_OPTIONS: --import ./x.mjs\n    steps:")], ["another shell", `defaults:\n  run:\n    shell: bash -c true {0}\n${fixed}`],
    ["a permission to write", fixed.replace("contents: read", "contents: read\n      issues: write")], ["every permission", fixed.replace("    permissions:\n      contents: read\n", "    permissions: write-all\n")]])
    { assert.notEqual(bad, fixed, why); assert.ok(platformStepProblems(bad).length, why); }
});

test("guard:platform-drift: this project's own file and its step", (t) => {
  const record = JSON.parse(read(".playbook.json") ?? "{}"), today = new Date().toISOString().slice(0, 10), text = read(FILE);
  if (record.optIns?.platformDrift !== true) {
    // The file may be there before its setup is done: only the dates may still be missing.
    if (text !== null) assert.deepEqual(fileProblems(text, today).filter((p) => !p.includes("has no date")), []);
    return t.skip("off: it waits for optIns.platformDrift (set it after the last setup step)");
  }
  assert.deepEqual(fileProblems(text, today), []);
  assert.deepEqual(platformStepProblems(read(".github/workflows/ci.yml") ?? ""), []);
  for (const x of byHandItems(JSON.parse(text), today)) {
    const left = Math.round((Date.parse(x.due) - Date.parse(today)) / 86400000);
    if (left <= 14) console.log(`- guard:platform-drift warning: ${x.what} on ${x.due}${left < 0 ? ` (${-left} days ago)` : ""}: check it, then write the new date in ${FILE}`);
  }
});
