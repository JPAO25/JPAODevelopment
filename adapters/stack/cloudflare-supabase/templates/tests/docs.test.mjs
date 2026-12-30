// Docs guard (playbook: process/documentation-standard.md). Diagrams GitHub can draw, links that lead somewhere,
// paths in current docs that exist, an index that lists every page, and architecture pages that name every
// workflow, edge function and scheduled job, so a change that adds a part fails until its doc is updated.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import C from "./playbook.config.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SKIP = new Set([".git", "node_modules", "dist", "assets", ".playbook"]);
const read = (p) => readFileSync(join(ROOT, p), "utf8");
const rel = (p) => relative(ROOT, p);

function markdownFiles(dir = ROOT) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...markdownFiles(p));
    else if (name.endsWith(".md")) out.push(p);
  }
  return out;
}

// Fenced blocks, with the line each starts on. Unclosed fences are reported, not swallowed.
export function fencedBlocks(md) {
  const blocks = [];
  let open = null;
  md.split("\n").forEach((line, i) => {
    const m = line.match(/^(\s*)(`{3,}|~{3,})(.*)$/);
    if (!m) { if (open) open.body.push(line); return; }
    if (!open) open = { fence: m[2], lang: m[3].trim().split(/\s+/)[0] || "", line: i + 1, body: [] };
    else if (m[2][0] === open.fence[0] && m[2].length >= open.fence.length && !m[3].trim()) { blocks.push({ ...open, body: open.body.join("\n") }); open = null; }
    else open.body.push(line);
  });
  return { blocks, unclosed: open ? open.line : null };
}
const withoutCode = (md) => { let t = md; for (const b of fencedBlocks(md).blocks) t = t.replace(b.body, ""); return t; };

const DIAGRAM_TYPES = ["flowchart", "graph", "sequenceDiagram", "erDiagram", "stateDiagram-v2", "stateDiagram", "classDiagram", "gantt", "pie", "journey", "timeline", "mindmap", "gitGraph"];

export function mermaidProblems(body) {
  const problems = [];
  const lines = body.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("%%"));
  const type = (lines[0] || "").split(/\s+/)[0];
  if (!DIAGRAM_TYPES.includes(type)) problems.push(`starts with "${lines[0] || ""}", not a known diagram type`);
  if (type === "flowchart" || type === "graph") {
    const opened = lines.filter((l) => /^subgraph\b/.test(l)).length;
    const closed = lines.filter((l) => l === "end").length;
    if (opened !== closed) problems.push(`${opened} subgraph(s) but ${closed} "end"`);
    const others = lines.filter((l) => !/^class\s/.test(l));
    for (const l of lines) {
      const m = l.match(/^class\s+([\w,]+)\s+\w+$/);
      if (m) for (const id of m[1].split(",")) if (!others.some((x) => new RegExp(`\\b${id}\\b`).test(x))) problems.push(`class applied to unknown node "${id}"`);
    }
  }
  if (type === "sequenceDiagram") {
    const opens = lines.filter((l) => /^(alt|opt|loop|par|critical|rect|break)\b/.test(l)).length;
    const ends = lines.filter((l) => l === "end").length;
    if (opens !== ends) problems.push(`${opens} block(s) opened but ${ends} "end"`);
  }
  return problems;
}

test("the Mermaid checker catches a bad diagram", () => {
  assert.deepEqual(mermaidProblems("flowchart LR\n a --> b\n class a,b x"), []);
  assert.equal(mermaidProblems("flowchrt LR\n a --> b").length, 1);
  assert.equal(mermaidProblems("flowchart LR\n subgraph S\n a --> b").length, 1);
  assert.equal(mermaidProblems("flowchart LR\n a --> b\n class zz x").length, 1);
});

test("every Mermaid diagram starts with a known type and closes its blocks", () => {
  let count = 0;
  for (const file of markdownFiles()) {
    const { blocks, unclosed } = fencedBlocks(readFileSync(file, "utf8"));
    assert.equal(unclosed, null, `${rel(file)}: code fence opened on line ${unclosed} is never closed`);
    for (const b of blocks.filter((x) => x.lang === "mermaid")) {
      count++;
      const problems = mermaidProblems(b.body);
      assert.deepEqual(problems, [], `${rel(file)}, diagram on line ${b.line}: ${problems.join("; ")}`);
    }
  }
  assert.ok(count >= C.minDiagrams, `expected at least ${C.minDiagrams} Mermaid diagram(s), found ${count}`);
});

test("guard:docs: relative links in the docs lead to files that exist", () => {
  const broken = [];
  for (const file of markdownFiles()) {
    for (const m of withoutCode(readFileSync(file, "utf8")).matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = m[1];
      if (/^(https?:|mailto:|#)/.test(target)) continue;
      const path = decodeURIComponent(target.split("#")[0]);
      if (!existsSync(join(dirname(file), path))) broken.push(`${rel(file)} → ${target}`);
    }
  }
  assert.deepEqual(broken, []);
});

test("file paths named in the current docs exist", () => {
  const files = C.currentDocs.filter((p) => existsSync(join(ROOT, p)))
    .flatMap((p) => statSync(join(ROOT, p)).isDirectory() ? markdownFiles(join(ROOT, p)) : [join(ROOT, p)]);
  const re = new RegExp("`((?:" + C.pathPrefixes.map((p) => p.replace(".", "\\.")).join("|") + ")\\/[\\w./-]+)`", "g");
  const built = new Set(C.builtPaths), missing = [];
  for (const file of files) {
    for (const m of withoutCode(readFileSync(file, "utf8")).matchAll(re)) {
      const path = m[1].replace(/[.,]+$/, "");
      if (built.has(path) || path.includes("<") || existsSync(join(ROOT, path))) continue;
      missing.push(`${rel(file)}: ${path}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("guard:docs: docs/README.md lists every page in docs/", { skip: !existsSync(join(ROOT, "docs/README.md")) }, () => {
  const index = read("docs/README.md"), pages = [];
  for (const dir of C.indexedDocFolders) {
    const d = join(ROOT, "docs", dir);
    if (!existsSync(d)) continue;
    for (const name of readdirSync(d)) if (name.endsWith(".md") && !(dir === "" && name === "README.md")) pages.push(dir ? `${dir}/${name}` : name);
  }
  // A page the playbook syncs may arrive with an upgrade before the project's own index (a seed file) lists it.
  const P = join(ROOT, ".playbook.json"), synced = new Set(existsSync(P) ? Object.entries(JSON.parse(readFileSync(P, "utf8")).files ?? {}).filter(([, f]) => f.mode === "sync").map(([d]) => d) : []);
  assert.deepEqual(pages.filter((p) => !index.includes(`(${p})`) && !synced.has(`docs/${p}`)), [], "add these to docs/README.md");
});

test("the CI page names every workflow", { skip: !C.ciPage || !existsSync(join(ROOT, ".github/workflows")) }, () => {
  const page = read(C.ciPage);
  // A workflow the playbook syncs may arrive with an upgrade before the project's CI page (a seed file) describes it:
  // that one only warns.
  const P = join(ROOT, ".playbook.json"), synced = new Set(existsSync(P) ? Object.entries(JSON.parse(readFileSync(P, "utf8")).files ?? {}).filter(([, f]) => f.mode === "sync").map(([d]) => d) : []);
  const missing = readdirSync(join(ROOT, ".github/workflows")).filter((f) => /\.ya?ml$/.test(f) && !page.includes(f));
  for (const f of missing.filter((f) => synced.has(`.github/workflows/${f}`))) console.log(`- guard:docs warning: ${C.ciPage} doesn't describe ${f} yet (the playbook syncs it)`);
  assert.deepEqual(missing.filter((f) => !synced.has(`.github/workflows/${f}`)), [], `describe these workflows in ${C.ciPage}`);
});

test("the edge functions page names every function", { skip: !C.functionsPage || !existsSync(join(ROOT, C.functionsDir || "-")) }, () => {
  const page = read(C.functionsPage), dir = join(ROOT, C.functionsDir);
  const missing = readdirSync(dir).filter((f) => !f.startsWith("_") && statSync(join(dir, f)).isDirectory() && !page.includes(`\`${f}\``));
  assert.deepEqual(missing, [], `describe these functions in ${C.functionsPage}`);
});

test("the database page shows every scheduled job", { skip: !C.databasePage || !existsSync(join(ROOT, C.migrationsDir || "-")) }, () => {
  const page = read(C.databasePage), jobs = new Set();
  for (const f of readdirSync(join(ROOT, C.migrationsDir))) {
    for (const m of read(`${C.migrationsDir}/${f}`).matchAll(/cron\.schedule\(\s*'([\w-]+)'/g)) jobs.add(m[1]);
  }
  assert.deepEqual([...jobs].filter((j) => !page.includes(j)), [], `add these jobs to ${C.databasePage}`);
});

// ── Decision → requirements trace (playbook: process/decisions-and-reviews.md, "From decision to requirements") ──
// Every numbered rule of an accepted ADR is carried by acceptance criteria in a requirement, or says why not;
// each requirement names the ADR back; a built ADR's requirements are all Done or Cancelled. A Rejected ADR decides
// nothing, so it traces nothing; a Deprecated one was built, says when, and keeps its trace.
const LATER = /^(Accepted|Implemented|Verified|Complete|Deprecated)/, BUILT = /^(Implemented|Verified|Complete|Deprecated)/;
// An Implemented ADR may wait for the check by hand, which is what makes it Verified. Nothing else may be missing.
const HAND_ONLY = /^Partial \(only the check by hand is left\)/;
const section = (md, name) => {
  const m = md.match(new RegExp(`^##\\s+(?:\\d+\\.\\s+)?${name}\\b.*$`, "m"));
  if (!m) return null;
  const rest = md.slice(m.index + m[0].length), end = rest.search(/^## /m);
  return end < 0 ? rest : rest.slice(0, end);
};
const adrNumbers = (text) => new Set([...text.matchAll(/ADR-(\d+)/g)].map((m) => Number(m[1])));

// adrs: [{file, text}], reqs: [{file, text}]; from: the first ADR number that must trace (undefined: only ADRs with a table).
export function traceProblems(adrs, reqs, from) {
  const problems = [], byId = new Map();
  for (const r of reqs) {
    const id = (r.file.match(/REQ-\d+/) || [])[0];
    if (id) byId.set(id, { ...r, status: ((r.text.match(/\*\*Status:\*\*\s*(\w+)/) || [])[1] || ""), handOnly: HAND_ONLY.test((r.text.match(/\*\*Status:\*\*\s*(.*)/) || [])[1] || ""), adrs: adrNumbers(r.text) });
  }
  const listed = new Map();
  for (const a of adrs) {
    const num = Number((a.text.match(/^# ADR-(\d+)/) || [])[1]);
    if (!num) continue;
    const status = ((a.text.match(/\*\*Status:\*\*\s*([^·\n]*)/) || [])[1] || "").trim();
    const table = section(a.text, "Requirements");
    if (/^(Superseded|Rejected)/.test(status) || (!table && !(from !== undefined && num >= from))) continue;
    // "Deprecated" with no built date: a mistake in an ADR from the newer template ("Revisit when"), the project's own word in an older one.
    const undated = /^Deprecated/.test(status) && !/^Deprecated \(built \d{4}-\d{2}-\d{2}/.test(status), ours = /^\*\*Revisit when:\*\*/m.test(a.text);
    if (undated && ours) problems.push(`${a.file} (ADR-${num}): Deprecated is for a decision that was built: write "Deprecated (built YYYY-MM-DD; …)", or Superseded or Rejected`);
    const later = LATER.test(status) && !(undated && !ours), where = `${a.file} (ADR-${num})`;
    if (!table) { if (later) problems.push(`${where}: no Requirements section mapping its rules to acceptance criteria`); continue; }
    const rows = table.split("\n").filter((l) => /^\|/.test(l) && !/^\|\s*:?-/.test(l)).slice(1).map((l) => l.split("|").slice(1, -1).map((c) => c.trim()));
    const covered = new Set(), reqsHere = new Set();
    for (const [ruleCell = "", reqCell = "", acCell = ""] of rows) {
      const ids = reqCell.match(/REQ-\d+/g) || [];
      const reason = /^No requirement:\s*\S/.test(reqCell);
      if (!ids.length && !reason) { if (later && !/…/.test(reqCell)) problems.push(`${where}: rule(s) "${ruleCell}" name no requirement and no reason`); continue; }
      for (const n of ruleCell.match(/\d+/g) || []) covered.add(Number(n));
      for (const id of ids) {
        reqsHere.add(id);
        const r = byId.get(id);
        if (!r) { problems.push(`${where}: ${id} has no file in docs/requirements/`); continue; }
        if (!r.adrs.has(num)) problems.push(`${r.file}: doesn't name ADR-${num} back in its Trace`);
        if (BUILT.test(status) && !/^(Done|Cancelled)$/.test(r.status) && !(/^(Implemented|Deprecated)/.test(status) && r.handOnly)) problems.push(`${where} is ${status.split(/\s/)[0]} but ${id} is ${r.status || "unset"}`);
      }
      for (const ac of acCell.match(/\b(?:AC|SEC|QAS)-\d+\b/g) || []) {
        if (ids.length && !ids.some((id) => byId.get(id) && new RegExp(`\\|\\s*${ac}\\s*\\|`).test(byId.get(id).text))) problems.push(`${where}: ${ac} isn't a criterion of ${ids.join(", ")}`);
      }
    }
    if (later) {
      const decision = withoutCode(section(a.text, "Decision") || "");
      for (const m of decision.matchAll(/^(\d+)\.\s/gm)) if (!covered.has(Number(m[1]))) problems.push(`${where}: rule ${m[1]} of the Decision has no row in the Requirements table`);
      listed.set(num, reqsHere);
    }
  }
  for (const [id, r] of byId) {
    const decisionRow = (r.text.match(/^\|\s*Decision\s*\|.*$/m) || [""])[0];
    for (const n of adrNumbers(decisionRow)) if (listed.has(n) && !listed.get(n).has(id)) problems.push(`${r.file}: traces to ADR-${n}, whose Requirements table doesn't list ${id}`);
  }
  return problems;
}

test("the trace checker catches a rule with no requirement and a one-way link", () => {
  const adr = (status, rows) => ({ file: "docs/adr/0002-x.md", text: `# ADR-0002: x\n\n**Status:** ${status}\n\n## 2. Decision\n\n1. **A.** x\n2. **B.** y\n\n## 11. Requirements\n\n| Rule (§2) | Requirement | Acceptance criteria | Notes |\n|---|---|---|---|\n${rows}\n\n## 12. Reviews\n` });
  const req = (status, adrRef = "ADR-0002") => ({ file: "docs/requirements/REQ-001-x.md", text: `# REQ-001: x\n\n**Status:** ${status}\n\n| ID | Criterion | Proof | Evidence |\n|---|---|---|---|\n| AC-1 | x | t | — |\n\n| Kind | Link |\n|---|---|\n| Decision | ${adrRef}, rule 1 |\n` });
  const ok = "| 1 | REQ-001 | AC-1 | |\n| 2 | No requirement: enforced by `tests/x.test.mjs` | — | |";
  assert.deepEqual(traceProblems([adr("Accepted (2027-01-01)", ok)], [req("Open")], 2), []);
  assert.equal(traceProblems([adr("Accepted (2027-01-01)", "| 1 | REQ-001 | AC-1 | |")], [req("Open")], 2).length, 1, "rule 2 uncovered");
  assert.equal(traceProblems([adr("Accepted (2027-01-01)", ok)], [req("Open", "ADR-0009")], 2).length, 1, "no link back");
  assert.equal(traceProblems([adr("Accepted (2027-01-01)", "| 1 | REQ-001 | AC-7 | |\n| 2 | No requirement: x | — | |")], [req("Open")], 2).length, 1, "unknown criterion");
  assert.equal(traceProblems([adr("Implemented (merged 2027-02-01)", ok)], [req("Partial")], 2).length, 1, "built before Done");
  assert.deepEqual(traceProblems([adr("Implemented (merged 2027-02-01)", ok)], [req("Partial (only the check by hand is left)")], 2), [], "Implemented may wait for the check by hand");
  assert.equal(traceProblems([adr("Verified (checked by hand 2027-02-01)", ok)], [req("Partial (only the check by hand is left)")], 2).length, 1, "Verified may not");
  assert.equal(traceProblems([adr("Implemented (merged 2027-02-01)", ok)], [{ ...req("Open"), text: req("Open").text + "\n**Status:** Partial (only the check by hand is left)\n" }], 2).length, 1, "only the first status line counts");
  assert.equal(traceProblems([{ file: "docs/adr/0003-y.md", text: "# ADR-0003: y\n\n**Status:** Accepted\n\n## 2. Decision\n\n1. x\n" }], [], 2).length, 1, "no table");
  assert.deepEqual(traceProblems([{ file: "docs/adr/0001-b.md", text: "# ADR-0001: b\n\n**Status:** Accepted\n\n## Decision\n\n1. x\n" }], [], 2), [], "before the starting number");
  assert.deepEqual(traceProblems([adr("Proposed", "| 1 | REQ-… | AC-1 | |")], [], 2), [], "a draft isn't held to coverage");
  const scenario = { ...req("Open"), text: req("Open").text.replace("| AC-1 | x | t | — |", "| AC-1 | x | t | — |\n| QAS-01 | 100 callers at once: 95% answered in 300 ms | t | — |") };
  const qas = (id) => adr("Accepted (2027-01-01)", `| 1 | REQ-001 | AC-1, ${id} | |\n| 2 | No requirement: x | — | |`);
  assert.deepEqual(traceProblems([qas("QAS-01")], [scenario], 2), [], "a quality scenario is a criterion");
  assert.equal(traceProblems([qas("QAS-02")], [scenario], 2).length, 1, "one that doesn't exist fails");
  assert.deepEqual(traceProblems([{ file: "docs/adr/0003-y.md", text: "# ADR-0003: y\n\n**Status:** Rejected (2027-01-01: too costly)\n\n## 2. Decision\n\n1. x\n" }], [], 2), [], "a rejected one needs no trace");
  assert.deepEqual(traceProblems([adr("Deprecated (built 2027-02-01; use ADR-0009)", ok)], [req("Done")], 2), [], "a deprecated one that was built");
  assert.equal(traceProblems([adr("Deprecated (built 2027-02-01; use ADR-0009)", ok)], [req("Open")], 2).length, 1, "with an unmet requirement");
  const newer = adr("Deprecated (2027-02-01)", ok);
  assert.equal(traceProblems([{ ...newer, text: newer.text.replace("\n\n**Status:**", "\n\n**Revisit when:** x\n**Status:**") }], [req("Done")], 2).length, 1, "never built");
  assert.deepEqual(traceProblems([{ file: "docs/adr/0002-x.md", text: "# ADR-0002: x\n\n**Status:** Deprecated by ADR-0009\n" }], [], 2), [], "one from before this template keeps its own wording");
  const extra = { file: "docs/requirements/REQ-002-y.md", text: "# REQ-002: y\n\n**Status:** Open\n\n| Kind | Link |\n|---|---|\n| Decision | ADR-0002, rule 2 |\n" };
  assert.equal(traceProblems([adr("Accepted (2027-01-01)", ok)], [req("Open"), extra], 2).length, 1, "a requirement the ADR doesn't list");
});

test("guard:adr-trace: every accepted ADR's rules trace to acceptance criteria, and back", () => {
  const load = (dir, keep) => existsSync(join(ROOT, dir)) ? readdirSync(join(ROOT, dir)).filter(keep).map((f) => ({ file: `${dir}/${f}`, text: read(`${dir}/${f}`) })) : [];
  const adrs = load("docs/adr", (f) => f.endsWith(".md")), reqs = load("docs/requirements", (f) => /^REQ-\d+.*\.md$/.test(f));
  assert.deepEqual(traceProblems(adrs, reqs, C.adrTraceFrom), [], "map each rule to a requirement's criteria, or say why not");
});
