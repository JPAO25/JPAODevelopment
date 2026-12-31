// The parts of the code and what each may use (playbook: ADR-0004 rule 6). config/architecture.json declares them;
// tests/layers.test.mjs (guard:layers) checks the code and docs/architecture/overview.md against it. The analyzer
// guard reads the same list of source files.
//
//   {
//     "layers": [
//       { "name": "Core",                 the name docs/architecture/overview.md uses for this part
//         "paths": ["src/core.js"],       files or patterns: * within a folder, ** across folders
//         "mayImport": [],                other layers, by name; "playbook" is the files the playbook syncs
//         "packages": ["node:*"],         outside packages; a URL import is its host ("https://esm.sh")
//         "forbiddenNames": ["document"]  names its code may not use
//       } ],
//     "leftOut": [{ "path": "tools/gen.js", "reason": "why no layer holds it" }]
//   }
//
// It may report too much, never too little: JavaScript and TypeScript are read as raw text, strings included, because
// a reader that skips strings and comments can be led to skip code. Only a line that is nothing but a comment is
// passed over. An import whose target isn't a plain literal fails. It keeps honest code tidy; it isn't a security
// boundary: a name reached through `this`, a file started as a worker, or anything built at run time isn't seen, and
// scripts inside HTML or a component file (.vue, .svelte) aren't read.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { builtinModules } from "node:module";
import { join, posix } from "node:path";

export const CONFIG = "config/architecture.json", OVERVIEW = "docs/architecture/overview.md";
const JS = /\.(?:[cm]?[jt]s|[jt]sx)$/, CODE = /\.(?:[cm]?[jt]s|[jt]sx|pyw?)$/;
const TEST = /^tests\/|(?:^|\/)(?:test_[^/]*\.py|[^/]*\.(?:test|spec)\.[cm]?[jt]sx?)$/;
const SHEBANG = /^#!.*\b(?:node|deno|bun|python[\d.]*)\b/;
const IDENT = /^[\p{ID_Start}$_][\p{ID_Continue}$]*$/u;
const read = (root, f) => readFileSync(join(root, f), "utf8");

// Every file git tracks (and new ones it doesn't ignore yet). Outside a git checkout: every file but the usual output.
export function allFiles(root) {
  try {
    return execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 28 })
      .split("\0").filter((f) => f && existsSync(join(root, f)) && statSync(join(root, f)).isFile());
  } catch { /* not a git checkout */ }
  const out = [], walk = (d) => {
    for (const n of readdirSync(join(root, d))) {
      if ([".git", "node_modules", "dist", ".playbook", "__pycache__"].includes(n)) continue;
      const p = d ? `${d}/${n}` : n;
      if (statSync(join(root, p)).isDirectory()) walk(p); else out.push(p);
    }
  };
  walk("");
  return out;
}
// The project's own code: { source, tests, synced }. source is what a layer must hold.
export function codeFiles(root) {
  const rec = existsSync(join(root, ".playbook.json")) ? JSON.parse(read(root, ".playbook.json")).files ?? {} : {};
  const out = { source: [], tests: [], synced: [] };
  for (const f of [...new Set(allFiles(root))].sort()) {
    if (f.startsWith(".playbook/")) continue;
    if (!CODE.test(f) && !(!/\.[^/]*$/.test(f) && SHEBANG.test(read(root, f).slice(0, 200)))) continue;
    (rec[f]?.mode === "sync" ? out.synced : TEST.test(f) ? out.tests : out.source).push(f);
  }
  return out;
}

const globRe = (p) => new RegExp("^" + p.replace(/[.+^${}()|[\]\\?]/g, "\\$&").replace(/\*\*/g, "\0").replace(/\*/g, "[^/]*").replace(/\0/g, ".*") + "$");

// The settings file's own problems.
export function configProblems(c) {
  const out = [], bad = (m) => out.push(`${CONFIG}: ${m}`);
  const strings = (v) => Array.isArray(v) && v.every((x) => typeof x === "string" && x.trim());
  if (!c || typeof c !== "object" || !Array.isArray(c.layers) || !c.layers.length) return [`${CONFIG}: needs "layers", a list with at least one`];
  for (const k of Object.keys(c)) if (!["layers", "leftOut"].includes(k)) bad(`unknown key "${k}"`);
  const names = c.layers.map((l) => l?.name);
  c.layers.forEach((l, i) => {
    const at = `layers[${i}]${l?.name ? ` (${l.name})` : ""}`;
    if (!l || typeof l !== "object") return bad(`${at}: isn't an object`);
    for (const k of Object.keys(l)) if (!["name", "paths", "mayImport", "packages", "forbiddenNames"].includes(k)) bad(`${at}: unknown key "${k}"`);
    if (typeof l.name !== "string" || !l.name.trim() || l.name === "playbook") bad(`${at}: needs a name ("playbook" is taken)`);
    if (names.indexOf(l.name) !== i) bad(`${at}: the name is used twice`);
    if (!strings(l.paths) || !l.paths.length) bad(`${at}: paths lists at least one file or pattern`);
    for (const k of ["mayImport", "packages", "forbiddenNames"]) if (l[k] !== undefined && !strings(l[k])) bad(`${at}: ${k} is a list of names`);
    for (const n of strings(l.forbiddenNames) ? l.forbiddenNames : []) if (!IDENT.test(n)) bad(`${at}: forbiddenNames holds "${n}", which isn't one plain name`);
    for (const m of strings(l.mayImport) ? l.mayImport : []) if (m !== "playbook" && !names.includes(m)) bad(`${at}: mayImport names "${m}", which isn't a layer`);
  });
  if (c.leftOut !== undefined && !Array.isArray(c.leftOut)) bad("leftOut is a list");
  for (const [i, e] of (Array.isArray(c.leftOut) ? c.leftOut : []).entries()) {
    if (typeof e?.path !== "string" || !e.path.trim()) bad(`leftOut[${i}]: needs a path`);
    if (typeof e?.reason !== "string" || !e.reason.trim()) bad(`leftOut[${i}] (${e?.path ?? "?"}): needs a reason`);
    for (const k of Object.keys(e ?? {})) if (!["path", "reason"].includes(k)) bad(`leftOut[${i}]: unknown key "${k}"`);
  }
  return out;
}

// The text with every line that is only a comment blanked, offsets and line numbers kept. A line starting // that holds
// */, ${ or a backtick may be the end of a block comment, or belong to a template, so it stays. So does everything else:
// in a file with a closing tag (JSX), "// {document.title}" between tags is text around live code, so a comment holding
// { or < stays there too.
export function uncommented(text) {
  const jsx = /<\/|\/>/.test(text);
  return text.split(/(\r\n|[\n\r\u2028\u2029])/).map((l, i) => {
    if (i % 2) return l.replace(/[^\n]/g, " ").replace(/^ +$/, (s) => s.slice(1) + "\n");
    const t = l.trim(), only = !/\$\{|`/.test(t) && !(jsx && /[{<]/.test(t)) && ((t.startsWith("//") && !t.includes("*/")) || /^\/\*(?:(?!\*\/).)*\*\/$/.test(t));
    return only ? " ".repeat(l.length) : l;
  }).join("");
}
const lineOf = (text, i) => text.slice(0, i).split("\n").length;
const LITERAL = /^\s*(?:"([^"\\\n]*)"|'([^'\\\n]*)'|`([^`\\$]*)`)/;
const literal = (s) => { const m = LITERAL.exec(s); return m ? { target: m[1] ?? m[2] ?? m[3], end: m[0].length } : null; };

// What a JavaScript or TypeScript file imports: [{ target, line }], target null when it can't be read.
export function jsImports(text) {
  const t = uncommented(text), out = [], used = new Set();
  const add = (at, target, from = at) => { used.add(from); out.push({ target, line: lineOf(t, at) }); };
  const isProperty = (i) => /(?:^|[^.])\.[^\S\n]*$/.test(t.slice(Math.max(0, i - 40), i));
  const startsStatement = (i) => /(?:^|\n|;|\}|\*\/)[^\S\n]*$/.test(t.slice(Math.max(0, i - 200), i));
  for (const m of t.matchAll(/(?<![\w$])(import|export|require|getBuiltinModule|createRequire|importScripts)(?![\w$])/g)) {
    const at = m.index, rest = t.slice(at + m[1].length), next = rest.trimStart()[0] ?? "";
    if (isProperty(at) && m[1] !== "getBuiltinModule" && !(m[1] === "require" && /\bmodule\s*(?:\?\s*)?\.\s*$/.test(t.slice(Math.max(0, at - 200), at)))) continue;
    if (m[1] === "createRequire" || m[1] === "importScripts") { if (next === "(") add(at, null); continue; }
    if (m[1] === "require" || m[1] === "getBuiltinModule") {
      const call = /^\s*(?:\.\s*resolve\s*)?\(/.exec(rest), lit = call && literal(rest.slice(call[0].length));
      if (lit && /^\s*[,)]/.test(rest.slice(call[0].length + lit.end))) add(at, lit.target);
      else if (!/[\w$"']/.test(next)) add(at, null);
      continue;
    }
    if (m[1] === "import" && next === "(") {
      const open = rest.indexOf("(") + 1, lit = literal(rest.slice(open));
      add(at, lit && /^\s*[,)]/.test(rest.slice(open + lit.end)) ? lit.target : null);
      continue;
    }
    if (m[1] === "import" && (next === "/" || /^\s*\.\s*(?:defer|source)\s*\(/.test(rest))) { add(at, null); continue; }
    if (/^\s*[:=]/.test(rest) || (m[1] === "import" && /^\s*\.\s*meta\b/.test(rest)) || !startsStatement(at)) continue;
    if (m[1] === "import") {
      const bare = literal(rest);
      if (bare) { add(at, bare.target); continue; }
      if (/^\s+(?:type\s+)?[\w$]+\s*=\s*(?:require\b|[\w$.]+\s*;)/.test(rest)) continue;   // TypeScript: the require is read on its own
      const c = /^[^"'`;()/]*?(?<![\w$])from(?![\w$])/.exec(rest), lit = c && literal(rest.slice(c[0].length));
      add(at, lit ? lit.target : null, lit ? at + m[1].length + c[0].length : at);
      continue;
    }
    const names = /^\s*(?:type\s+)?(?:\{[^}]*\}|\*(?:\s*as\s+(?:[\w$]+|"[^"\n]*"|'[^'\n]*'))?)/.exec(rest);
    if (!names) continue;                                             // export const, export default, export function…
    const after = rest.slice(names[0].length), from = /^\s*from(?![\w$])/.exec(after);
    if (from) { const lit = literal(after.slice(from[0].length)); add(at, lit ? lit.target : null, at + m[1].length + names[0].length + from[0].length); }
    else if (/^\s*\//.test(after) || /\*\s*(?:as\b.*)?$/.test(names[0]) || /[/"'`]/.test(names[0])) add(at, null);
  }
  // Anything else written like the end of an import, so odd spacing or a comment can't hide one.
  for (const m of t.matchAll(/(?<![\w$.])from\s*(?:"([^"\\\n]*)"|'([^'\\\n]*)')/g)) if (!used.has(m.index + 4)) add(m.index, m[1] ?? m[2]);
  return out;
}

// Where a JavaScript or TypeScript file uses one of the names: [{ name, line }]. A property (row.document) and a method
// named the same (fetch() { … }) aren't uses; a spread (...document) is. A letter written as an escape could spell any
// name, so it's reported.
export function jsNames(text, names) {
  const t = uncommented(text), out = [];
  if (!names.length) return out;
  const re = new RegExp(`(?<![\\w$])(?:${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\w$])`, "g");
  for (const m of t.matchAll(re)) {
    const before = t.slice(Math.max(0, m.index - 40), m.index), after = t.slice(m.index + m[0].length, m.index + m[0].length + 400);
    if (/\.[^\S\n]*$/.test(before) && !/\.\.\.[^\S\n]*$/.test(before)) continue;
    if (/^\s*\([^()]*\)[^\S\n]*\{/.test(after)) continue;
    out.push({ name: m[0], line: lineOf(t, m.index) });
  }
  for (const m of t.matchAll(/\\u(?:\{0*([0-9a-fA-F]{1,6})\}|([0-9a-fA-F]{4}))/g)) if (/[\w$]/.test(String.fromCodePoint(Math.min(parseInt(m[1] ?? m[2], 16), 0x10ffff)))) out.push({ name: `${m[0]} (a letter written as an escape)`, line: lineOf(t, m.index) });
  return out;
}

// The outside package an import names: a URL's host, a runtime module as node:x, or the package without its version or path.
export function packageOf(target) {
  if (/^https?:\/\//.test(target)) { try { return new URL(target).origin; } catch { return target; } }
  if (builtinModules.includes(target.split("/")[0]) && !target.startsWith("node:")) return `node:${target}`;
  const [, scheme = "", rest] = /^((?:npm|jsr):\/?)?(.*)$/.exec(target);
  if (/^[a-z]+:/.test(rest)) return rest;
  const parts = rest.split("/"), name = parts[0].startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
  return scheme.replace("/", "") + name.replace(/(?!^)@.*$/, "");
}
const allowed = (list, pkg) => list.some((p) => globRe(p).test(pkg));
function resolveLocal(from, target, exists) {
  const clean = target.replace(/[?#].*$/, ""), p = clean.startsWith("/") ? clean.slice(1) : posix.join(posix.dirname(from), clean);
  const ext = ["js", "mjs", "cjs", "jsx", "ts", "tsx", "mts", "cts"];
  return [p, ...ext.map((e) => `${p}.${e}`), p.replace(/\.([cm]?)js$/, ".$1ts"), p.replace(/\.jsx?$/, ".tsx"), ...ext.map((e) => `${p}/index.${e}`)].find(exists) ?? null;
}

// Every problem in the project at root, and how many files were read.
export function layerProblems(root) {
  if (!existsSync(join(root, CONFIG))) return { problems: [`${CONFIG} is missing: declare the parts of the code (start it with node scripts/playbook-drift.mjs --playbook <dir> --seed ${CONFIG})`], count: 0 };
  let config;
  try { config = JSON.parse(read(root, CONFIG)); } catch (e) { return { problems: [`${CONFIG} can't be read: ${e.message}`], count: 0 }; }
  const problems = configProblems(config);
  if (problems.length) return { problems, count: 0 };
  const holders = (f) => config.layers.filter((l) => l.paths.some((p) => globRe(p).test(f)));
  const { source, tests, synced } = codeFiles(root), layerOf = new Map(), leftOut = config.leftOut ?? [];
  for (const f of source) {
    const held = holders(f);
    const out = leftOut.some((e) => globRe(e.path).test(f));
    if (held.length === 1 && !out) layerOf.set(f, held[0]);
    else if (!held.length && !out) problems.push(`${f}: in no layer. Add it to one in ${CONFIG}, or to leftOut with a reason`);
    else if (held.length) problems.push(`${f}: in ${held.map((l) => l.name).join(" and ")}${out ? " and leftOut" : ""}. A file is in exactly one`);
  }
  let count = 0;
  for (const [f, layer] of layerOf) {
    if (/\.pyw?$/.test(f) || (!JS.test(f) && /python/.test(read(root, f).split("\n")[0]))) { problems.push(`${f}: this stack's guard can't read Python. Leave it out with a reason in ${CONFIG}`); continue; }
    count++;
    const text = read(root, f), packages = layer.packages ?? [], may = layer.mayImport ?? [];
    for (const { target, line } of jsImports(text)) {
      const at = `${f}:${line}`;
      if (target === null) { problems.push(`${at}: an import whose target can't be read. Write it as a plain string, with no comment before it`); continue; }
      if (/^\.{0,2}\//.test(target) || target === "." || target === "..") {
        const to = resolveLocal(f, target, (p) => existsSync(join(root, p)) && statSync(join(root, p)).isFile());
        if (!to) problems.push(`${at}: imports ${target}, which isn't a file here`);
        else if (synced.includes(to)) { if (!may.includes("playbook")) problems.push(`${at}: ${layer.name} may not import ${to} (a playbook file: "playbook" isn't in its mayImport)`); }
        else if (tests.includes(to)) problems.push(`${at}: imports ${to}, a test`);
        else if (layerOf.has(to) || (!source.includes(to) && CODE.test(to) && holders(to).length === 1)) { const other = layerOf.get(to) ?? holders(to)[0]; if (other !== layer && !may.includes(other.name)) problems.push(`${at}: ${layer.name} may not import ${other.name} (${to})`); }
        else if (source.includes(to) || CODE.test(to)) problems.push(`${at}: imports ${to}, which is in no layer`);   // a built file git ignores can be held by a layer's paths
      } else { const pkg = packageOf(target); if (!allowed(packages, pkg)) problems.push(`${at}: ${layer.name} may not import the outside package ${pkg}`); }
    }
    for (const { name, line } of jsNames(text, layer.forbiddenNames ?? [])) problems.push(`${f}:${line}: ${layer.name} may not use ${name}`);
  }
  if (!count) problems.push("no code file was read: a run that read nothing proves nothing");
  return { problems: [...problems, ...overviewProblems(config, existsSync(join(root, OVERVIEW)) ? read(root, OVERVIEW) : null)], count };
}

// A page's text without its comments, one that never closes included.
const withoutComments = (page) => page.split("<!--").map((part, i) => (i === 0 ? part : part.includes("-->") ? part.slice(part.indexOf("-->") + 3) : "")).join("");
// The overview names every layer, in its text (a diagram's label alone isn't enough to say what the part is). A diagram
// that never closes runs to the end of the page.
export function overviewProblems(config, page) {
  if (page === null) return [`${OVERVIEW} is missing: it names every layer in ${CONFIG}`];
  const text = withoutComments(page.replace(/^(?:[ \t>]|[-*+][ \t]|\d{1,9}[.)][ \t])*(`{3,}|~{3,})[\s\S]*?(?:^[ \t>]*\1[`~]*[ \t]*\r?$|(?![\s\S]))/gm, ""));
  return config.layers.filter((l) => !new RegExp(`(?<![\\w-])${l.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`).test(text)).map((l) => `${OVERVIEW} doesn't name the layer "${l.name}" (${CONFIG})`);
}
