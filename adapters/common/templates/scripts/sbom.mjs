#!/usr/bin/env node
// Software bill of materials (playbook: core/security/supply-chain.md). Lists everything this project runs but didn't
// write, from the repository itself, as CycloneDX 1.5 JSON in sbom.cdx.json:
//   - packages in package.json (dependencies and devDependencies), at their declared versions;
//   - CI steps in .github/workflows/ ("uses: owner/repo@<sha> # vX"), pinned to the commit;
//   - packages CI installs by name ("npm install … name@version"), and from a tool's own lockfile
//     (tools/*/package-lock.json, for example the browser the smoke test drives);
//   - the code scan's packages, from its own lockfile (tools/sast/requirements.txt);
//   - files loaded from a CDN in src/ (<script> or <link> with src/href on https and an integrity hash).
// No timestamps or random serial numbers, so the same repository always gives the same file and tests/sbom.test.mjs
// can compare it on every check.
//
//   node scripts/sbom.mjs           write sbom.cdx.json
//   node scripts/sbom.mjs --check   fail if sbom.cdx.json isn't what the repository gives
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SCAN_LOCK, scanPins } from "./dependencies.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const SBOM = "sbom.cdx.json";
const read = (p) => readFileSync(join(ROOT, p), "utf8");

function files(dir, ext) {
  const out = [], abs = join(ROOT, dir);
  if (!existsSync(abs)) return out;
  for (const name of readdirSync(abs).sort()) {
    const p = join(dir, name);
    if (statSync(join(ROOT, p)).isDirectory()) out.push(...files(p, ext));
    else if (ext.some((e) => name.endsWith(e))) out.push(p);
  }
  return out;
}

const b64hex = (b) => Buffer.from(b, "base64").toString("hex");
const ALG = { sha256: "SHA-256", sha384: "SHA-384", sha512: "SHA-512" };

// Each finder returns components; generate() merges, dedupes by bom-ref and sorts them.
// ranges: with optIns.dependencyGuard, a range is recorded as the range it is (no version in its purl), not as the
// version it starts at: the bill of materials says only what the repository proves.
export function packages(pkg, { ranges = false } = {}) {
  const out = [];
  for (const [scope, deps] of [["required", pkg.dependencies], ["optional", pkg.devDependencies]])
    for (const [name, v] of Object.entries(deps ?? {})) {
      const exact = /^=?\d+\.\d+\.\d+(?:[-+][\w.+-]*)?$/.test(String(v));
      if (ranges && !exact) { out.push({ type: "library", "bom-ref": `pkg:npm/${name}`, name, version: String(v), purl: `pkg:npm/${name}`, scope, properties: [{ name: "cdx:npm:range", value: String(v) }] }); continue; }
      const version = String(v).replace(/^[~^=]/, "");
      out.push({ type: "library", "bom-ref": `pkg:npm/${name}@${version}`, name, version, purl: `pkg:npm/${name}@${version}`, scope });
    }
  return out;
}

// A tool's lockfile: every entry it installs, with its integrity hash.
export function toolLock(lock) {
  return Object.entries(lock?.packages ?? {}).filter(([p, e]) => p && e.version).map(([p, e]) => {
    const name = e.name ?? p.replace(/^.*node_modules\//, ""), version = e.version;
    const sha = /^sha512-(.+)$/.exec(e.integrity ?? "")?.[1];
    return { type: "library", "bom-ref": `pkg:npm/${name}@${version}`, name, version, purl: `pkg:npm/${name}@${version}`, scope: "excluded", ...(sha ? { hashes: [{ alg: "SHA-512", content: b64hex(sha) }] } : {}), properties: [{ name: "cdx:ci:install", value: "true" }] };
  });
}

// The code scan's lockfile. Each package has a hash per prebuilt file; CI installs one of them.
export const scanPackages = (text) => scanPins(text).map(({ name, version }) => ({ type: "library", "bom-ref": `pkg:pypi/${name}@${version}`, name, version, purl: `pkg:pypi/${name}@${version}`, scope: "excluded", properties: [{ name: "cdx:ci:install", value: "true" }] }));

export function ciSteps(yaml) {
  const out = [];
  for (const m of yaml.matchAll(/uses:\s*([\w.-]+\/[\w./-]+)@([0-9a-f]{40})(?:\s*#\s*(\S+))?/g)) {
    const [, name, sha, tag] = m, [owner, repo] = name.split("/");
    out.push({ type: "application", "bom-ref": `pkg:github/${owner}/${repo}@${sha}`, name, version: tag ?? sha, purl: `pkg:github/${owner}/${repo}@${sha}`, scope: "excluded", properties: [{ name: "cdx:ci:step", value: "true" }] });
  }
  for (const m of yaml.matchAll(/npm install[^\n]*?\s((?:@[\w.-]+\/)?[\w.-]+)@(\d[\w.+-]*)/g)) {
    const [, name, version] = m;
    out.push({ type: "library", "bom-ref": `pkg:npm/${name}@${version}`, name, version, purl: `pkg:npm/${name}@${version}`, scope: "excluded", properties: [{ name: "cdx:ci:install", value: "true" }] });
  }
  return out;
}

// Inventory static HTML without executing it. Walk start tags and their attributes
// in source order, respecting quotes, comments and raw text inside elements.
function* resourceTags(html) {
  let i = 0, svgDepth = 0;
  const skipSpace = () => { while (i < html.length && /\s/.test(html[i])) i++; };
  const rawEnd = /<\/(script|style|title|textarea)(?=[\s/>])/gi;
  while (i < html.length) {
    const start = html.indexOf("<", i);
    if (start < 0) return;
    i = start + 1;
    if (html.startsWith("!--", i)) {
      const end = html.indexOf("-->", i + 3);
      if (end < 0) return;
      i = end + 3;
      continue;
    }
    if (html[i] === "/" && html.slice(i + 1, i + 4).toLowerCase() === "svg" && /[\s>]/.test(html[i + 4] ?? ""))
      svgDepth = Math.max(0, svgDepth - 1);
    if (!/[a-z]/i.test(html[i] ?? "")) continue;
    while (i < html.length && !/[\s/>]/.test(html[i])) i++;
    const tag = html.slice(start + 1, i).toLowerCase();
    const attrs = new Map();
    while (i < html.length) {
      skipSpace();
      if (html[i] === ">") break;
      if (html[i] === "/") { i++; continue; }
      const key = i;
      while (i < html.length && !/[\s=/>]/.test(html[i])) i++;
      const name = html.slice(key, i).toLowerCase();
      skipSpace();
      let value = "";
      if (html[i] === "=") {
        i++;
        skipSpace();
        const quote = html[i];
        if (quote === '"' || quote === "'") {
          const end = html.indexOf(quote, i + 1);
          if (end < 0) return;
          value = html.slice(i + 1, end);
          i = end + 1;
        } else {
          const begin = i;
          while (i < html.length && !/[\s>]/.test(html[i])) i++;
          value = html.slice(begin, i);
        }
      }
      if (!attrs.has(name)) attrs.set(name, value);
    }
    if (i >= html.length) return;
    i++;
    // Unlike HTML script tags, SVG elements can be self-closing.
    const selfClosing = html[i - 2] === "/";
    if (tag === "svg" && !selfClosing) svgDepth++;
    if (tag === "script" || tag === "link") yield { tag, attrs };
    if (svgDepth && selfClosing) continue;
    if (["script", "style", "title", "textarea"].includes(tag)) {
      rawEnd.lastIndex = i;
      let close;
      do { close = rawEnd.exec(html); } while (close && close[1].toLowerCase() !== tag);
      if (!close) return;
      i = rawEnd.lastIndex;
    }
  }
}

export function cdnFiles(html) {
  const out = [];
  for (const { tag, attrs } of resourceTags(html)) {
    const url = attrs.get(tag === "script" ? "src" : "href");
    if (!url || !/^https:\/\//i.test(url)) continue;
    const hashes = [];
    for (const token of (attrs.get("integrity") ?? "").split(/\s+/)) {
      const [alg, content] = token.split("-");
      if (Object.hasOwn(ALG, alg) && content) hashes.push({ alg: ALG[alg], content: b64hex(content) });
    }
    out.push({ type: "file", "bom-ref": url, name: url, ...(hashes.length ? { hashes } : {}), externalReferences: [{ type: "distribution", url }] });
  }
  return out;
}

export function generate() {
  const pkg = existsSync(join(ROOT, "package.json")) ? JSON.parse(read("package.json")) : {};
  const record = existsSync(join(ROOT, ".playbook.json")) ? JSON.parse(read(".playbook.json")) : {};
  const tools = existsSync(join(ROOT, "tools")) ? readdirSync(join(ROOT, "tools")).sort().map((d) => `tools/${d}/package-lock.json`).filter((p) => existsSync(join(ROOT, p))) : [];
  const all = [
    ...packages(pkg, { ranges: record.optIns?.dependencyGuard === true }),
    ...tools.flatMap((p) => toolLock(JSON.parse(read(p)))),
    ...(existsSync(join(ROOT, SCAN_LOCK)) ? scanPackages(read(SCAN_LOCK)) : []),
    ...files(".github/workflows", [".yml", ".yaml"]).flatMap((p) => ciSteps(read(p))),
    ...files("src", [".html"]).flatMap((p) => cdnFiles(read(p))),
  ];
  const byRef = new Map();
  for (const c of all) if (!byRef.has(c["bom-ref"])) byRef.set(c["bom-ref"], c);
  return {
    bomFormat: "CycloneDX",
    specVersion: "1.5",
    version: 1,
    metadata: { component: { type: "application", "bom-ref": pkg.name ?? "project", name: pkg.name ?? "project", version: pkg.version ?? "0.0.0" } },
    components: [...byRef.values()].sort((a, b) => a["bom-ref"].localeCompare(b["bom-ref"])),
  };
}

export const render = (bom) => JSON.stringify(bom, null, 2) + "\n";

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const text = render(generate());
  if (process.argv.includes("--check")) {
    const have = existsSync(join(ROOT, SBOM)) ? read(SBOM) : null;
    if (have !== text) { console.error(`${SBOM} is ${have === null ? "missing" : "out of date"}: run node scripts/sbom.mjs and commit it`); process.exit(1); }
    console.log(`${SBOM} is up to date`);
  } else {
    writeFileSync(join(ROOT, SBOM), text);
    console.log(`${SBOM}: ${JSON.parse(text).components.length} components`);
  }
}
