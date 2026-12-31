// guard:layers (playbook: core/engineering/coding-and-naming.md; ADR-0004 rule 6). Every code file is in exactly one
// layer of config/architecture.json, no layer imports or uses what it may not, and docs/architecture/overview.md names
// every layer. The rules are in scripts/layers.mjs. It waits for optIns.layers.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { codeFiles, configProblems, jsImports, jsNames, layerProblems, packageOf } from "../scripts/layers.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PAGE = ["document", "window", "globalThis", "self", "fetch", "XMLHttpRequest", "navigator", "localStorage", "eval", "Function"];
const targets = (s) => jsImports(s).map((i) => i.target);
const used = (s) => jsNames(s, PAGE).map((n) => n.name);

// A small project in a scratch folder: two layers, a test, a synced file and an overview, changed by files and config.
function project(files = {}, config = {}, overview = "The Core and the Page.") {
  const dir = mkdtempSync(join(tmpdir(), "layers-"));
  const all = {
    "config/architecture.json": JSON.stringify({ layers: [
      { name: "Core", paths: ["src/core.js"], forbiddenNames: PAGE },
      { name: "Page", paths: ["src/ui/**"], mayImport: ["Core"], packages: ["node:fs"] }], ...config }),
    "docs/architecture/overview.md": overview, "src/core.js": "export const a = 1;\n", "src/ui/app.js": 'import { a } from "../core.js";\n',
    "tests/a.test.mjs": 'import "../src/core.js";\n', "scripts/synced.mjs": "export default 1;\n",
    ".playbook.json": JSON.stringify({ files: { "scripts/synced.mjs": { mode: "sync" } } }), ...files };
  for (const [f, text] of Object.entries(all)) if (text !== null) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); }
  try { return layerProblems(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
const one = (r, re, why) => { assert.equal(r.problems.length, 1, `${why}: ${JSON.stringify(r.problems)}`); assert.match(r.problems[0], re, why); };

test("the import reader finds every import, whatever is around it", () => {
  assert.deepEqual(targets('import a from "x";\nimport "y";\nimport {\n  b,\n  c as d,\n} from \'z\';\nimport * as e from "w"; import f, { g } from "v"'), ["x", "y", "z", "w", "v"]);
  assert.deepEqual(targets('export { a } from "x";\nexport * from "y";\nexport * as n from "z";\nexport { b };\nexport const c = 1;\nexport default c;'), ["x", "y", "z"]);
  assert.deepEqual(targets('const a = require("x"), b = await import("y"), c = require.resolve("z"), d = import(`w`);'), ["x", "y", "z", "w"]);
  assert.deepEqual(targets('import type { T } from "x";\nimport t = require("y");\nimport j from "./a.json" with { type: "json" };'), ["x", "y", "./a.json"]);
  assert.deepEqual(targets('const q = /["]/;\nimport a from "x";'), ["x"], "after a regular expression that holds a quote");
  assert.deepEqual(targets('/* c */ import a from "x"; }import("y")'), ["x", "y"]);
  assert.deepEqual(targets('x\n// */ import a from "x";'), ["x"], "a line starting // that ends a block comment");
  assert.deepEqual(targets("`\n// ${require(\"x\")}\n`"), ["x"], "a line starting // inside a template");
  assert.deepEqual(targets("// hidden\u2028import a from 'x';"), ["x"], "a line separator ends a comment");
  assert.deepEqual(targets('// import a from "x";\n  /* import b from "y"; */\nconst s = "nothing to import here", t = o.import("z"), u = import.meta.url; // they require it'), [], "comments, words and properties aren't imports");
  assert.deepEqual(targets('import a from /* c */ "x";').includes(null), true, "a comment before the target");
  for (const s of ['import("x");', 'require("x");', 'import "x";', 'module.require("x");']) assert.deepEqual(targets(`f(); // Loads it.\n${s}`), ["x"], `after a comment that ends in a full stop: ${s}`);
  assert.deepEqual(targets('const b = `\n// Built by hand`; import("x");'), ["x"], "a line starting // that closes a template");
  assert.deepEqual(targets('module.require("x"); module?.require("y"); process.getBuiltinModule("fs");'), ["x", "y", "fs"]);
  for (const s of ['import.defer("x")', "import(name)", "import(`./${name}.js`)", 'import("a" + b)', "require(name)", "const r = require;", 'require /* c */ ("x")', 'import /* c */ ("x")', 'import "\\x61"', "createRequire(import.meta.url)", 'export * /* c */ from "x"', "const { a } = [require][0]"]) assert.ok(targets(s).includes(null), `can't be read: ${s}`);
});

test("the name reader finds a forbidden name, whatever is around it", () => {
  for (const s of ["document.title", "x = `a ${document.title}`", "s = 'open\ndocument.title", "[...document.querySelectorAll('a')]", "[... document.all]", "x\n// */ document.title", "`\n// ${document.title}\n`",
    "a = b /document/ c", 'const s = "document"', "fetch(url)", "fetch(f(url)).then(x => { })", "new Function('x')", "// note\rdocument.title", "x = globalThis", "n = 1; // Counts the rows.\ndocument.title = n", "b = `\n// Built by hand`; document.title = b", "fetch(url)\n{ }", "\\u0064ocument.title", "\\u{64}ocument.title"]) assert.ok(used(s).length, `found: ${s}`);
  for (const s of ["row.document", "row?.document", "row\n  .document", "// document", "  /* the window */", "const o = { fetch() { return 1; }, async fetch(a, b) { } }", "documents", "$document", "refetch()", "/[\\u0000-\\u001f]/"]) assert.deepEqual(used(s), [], `not a use: ${s}`);
  // Between tags, // is text and {…} is code.
  for (const s of ["<p>\n// {document.title}\n</p>", "<p>\n/* {document.title} */\n</p>", "<p>\n// <document.body />\n</p>"]) assert.ok(used(s).length, `found: ${s}`);
  assert.deepEqual(targets("<p>\n// {import('x')}\n</p>"), ["x"]);
  for (const s of ["// the document\n<p></p>", "// {document}"]) assert.deepEqual(used(s), [], `a comment: ${s}`);
  assert.deepEqual(jsNames("a\n\n// x\nb = document", PAGE), [{ name: "document", line: 4 }], "with its line");
  assert.deepEqual(jsNames("document", []), []);
});

test("an outside package is its name, a runtime module or a URL's host", () => {
  for (const [t, p] of [["fs", "node:fs"], ["node:fs", "node:fs"], ["fs/promises", "node:fs/promises"], ["a/b", "a"], ["@s/p/x", "@s/p"], ["npm:a@1.2", "npm:a"], ["npm:@s/p@1/x", "npm:@s/p"], ["jsr:@s/p@1", "jsr:@s/p"], ["https://esm.sh/a@1", "https://esm.sh"]]) assert.equal(packageOf(t), p);
});

test("every code file is in exactly one layer, or left out with a reason", () => {
  assert.deepEqual(project(), { problems: [], count: 2 });
  one(project({ "src/new.ts": "" }), /src\/new\.ts: in no layer/, "a file in no layer");
  for (const e of ["js", "mjs", "cjs", "jsx", "ts", "mts", "cts", "tsx", "py", "pyw"]) one(project({ [`src/new.${e}`]: "" }), /in no layer/, `.${e} is code`);
  for (const f of ["supabase/functions/hello/index.ts", "scripts/build.mjs"]) one(project({ [f]: "" }), /in no layer/, f);
  one(project({ "bin/run": "#!/usr/bin/env node\n" }), /bin\/run: in no layer/, "a script with no extension");
  assert.deepEqual(project({ "src/new.ts": "" }, { leftOut: [{ path: "src/new.ts", reason: "generated" }] }).problems, []);
  one(project({}, { leftOut: [{ path: "src/new.ts", reason: " " }] }), /needs a reason/, "left out with no reason");
  one(project({}, { layers: [{ name: "Core", paths: ["src/**"] }, { name: "Page", paths: ["src/ui/**"] }] }), /src\/ui\/app\.js: in Core and Page/, "a file in two layers");
  one(project({ "src/core.js": null, "src/ui/app.js": null }), /no code file was read/, "a run that read nothing");
  one(project({ "src/ui/a.py": "" }), /can't read Python/, "another stack's language");
  one(project({ "config/architecture.json": null }), /is missing/, "no settings file");
  one(project({ "config/architecture.json": "{" }), /can't be read/, "a broken settings file");
  for (const n of ["document ", "fetch(", "a.b", "1a"]) assert.equal(configProblems({ layers: [{ name: "A", paths: ["a"], forbiddenNames: [n] }] }).length, 1, `not a plain name: "${n}"`);
  assert.equal(configProblems({ layers: [{ name: "A", paths: [], mayimport: [] }, { name: "A", paths: ["a"], mayImport: ["B"] }], other: 1 }).length, 5, "unknown keys, no paths, a name twice, an unknown layer");
});

test("a layer imports only what its row allows", () => {
  one(project({ "src/core.js": 'import "./ui/app.js";' }), /src\/core\.js:1: Core may not import Page/, "a layer it may not");
  one(project({ "src/ui/app.js": 'export * from "left";' }), /outside package left/, "a package");
  one(project({ "src/ui/app.js": 'import "https://esm.sh/left";' }), /outside package https:\/\/esm\.sh/, "a URL");
  one(project({ "src/ui/app.js": 'import "../../tests/a.test.mjs";' }), /a test/, "a test");
  one(project({ "src/ui/app.js": 'import "../../scripts/synced.mjs";' }), /a playbook file/, "a playbook file");
  one(project({ "src/ui/app.js": 'import "./gone.js";' }), /isn't a file here/, "a file that isn't there");
  one(project({ "src/ui/app.js": 'import "../new.ts";', "src/new.ts": "" }, { leftOut: [{ path: "src/new.ts", reason: "generated" }] }), /in no layer/, "a file left out");
  for (const t of ["../../dist/g.js", "../../node_modules/left/i.js"]) one(project({ "src/ui/app.js": `import "${t}";`, [t.slice(6)]: "" }), /in no layer/, `a file git ignores: ${t}`);
  assert.deepEqual(project({ "src/ui/app.js": 'import "../../dist/g.js";', "dist/g.js": "" }, { layers: [{ name: "Core", paths: ["src/core.js", "dist/**"] }, { name: "Page", paths: ["src/ui/**"], mayImport: ["Core"] }] }).problems, [], "unless a layer's paths hold it");
  one(project({ "src/ui/app.js": "import(name);" }), /can't be read/, "a target that can't be read");
  one(project({ "src/core.js": "\nexport const t = document.title;\n" }), /src\/core\.js:2: Core may not use document/, "a forbidden name");
  assert.deepEqual(project({ "src/ui/app.js": 'import fs from "fs"; import d from "./d.json"; import "./b";', "src/ui/d.json": "{}", "src/ui/b.ts": "" }).problems, [], "its own files, data, and a package it may use");
});

test("the overview names every layer, outside its diagrams", () => {
  one(project({}, {}, "The Core and the Pages.\n\n```mermaid\nflowchart LR\n a[Page]\n```\n"), /doesn't name the layer "Page"/, "named only in a diagram");
  one(project({}, {}, "The Core. <!-- <!-- a --> <!-- the Page"), /doesn't name the layer "Page"/, "named only in a comment");
  one(project({}, {}, "The Core.\n\n```mermaid\nflowchart LR\n a[Page]\n"), /doesn't name the layer "Page"/, "a diagram that never closes");
  one(project({}, {}, "The Core.\n\n> ```mermaid\n> flowchart LR\n> a[Page]\n> ```\n"), /doesn't name the layer "Page"/, "a diagram in a quote");
  one(project({}, {}, "The Core.\n\n- ```mermaid\n  flowchart LR\n  a[Page]\n  ```\n"), /doesn't name the layer "Page"/, "a diagram in a list");
  assert.deepEqual(project({}, {}, "1. ```sh\n   run\n   ```\n\nThe Core and the Page.").problems, [], "text after a list's code block");
  one(project({ "docs/architecture/overview.md": null }), /overview\.md is missing/, "no overview");
});

test("guard:layers: every code file is in one layer, uses only what it may, and the overview names each part", () => {
  const P = join(ROOT, ".playbook.json"), on = existsSync(P) && JSON.parse(readFileSync(P, "utf8")).optIns?.layers === true;
  if (!on) { console.log("- guard:layers is off: optIns.layers isn't set"); return; }
  const { problems, count } = layerProblems(ROOT);
  console.log(`- guard:layers read ${count} of ${codeFiles(ROOT).source.length} code file(s)`);
  assert.deepEqual(problems, []);
});
