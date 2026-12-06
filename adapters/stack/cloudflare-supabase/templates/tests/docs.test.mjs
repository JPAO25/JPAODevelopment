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

test("relative links in the docs lead to files that exist", () => {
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

test("docs/README.md lists every page in docs/", { skip: !existsSync(join(ROOT, "docs/README.md")) }, () => {
  const index = read("docs/README.md"), pages = [];
  for (const dir of C.indexedDocFolders) {
    const d = join(ROOT, "docs", dir);
    if (!existsSync(d)) continue;
    for (const name of readdirSync(d)) if (name.endsWith(".md") && !(dir === "" && name === "README.md")) pages.push(dir ? `${dir}/${name}` : name);
  }
  assert.deepEqual(pages.filter((p) => !index.includes(`(${p})`)), [], "add these to docs/README.md");
});

test("the CI page names every workflow", { skip: !C.ciPage || !existsSync(join(ROOT, ".github/workflows")) }, () => {
  const page = read(C.ciPage);
  const missing = readdirSync(join(ROOT, ".github/workflows")).filter((f) => /\.ya?ml$/.test(f) && !page.includes(f));
  assert.deepEqual(missing, [], `describe these workflows in ${C.ciPage}`);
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
