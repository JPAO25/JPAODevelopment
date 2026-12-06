#!/usr/bin/env node
// Software bill of materials (playbook: core/security/supply-chain.md). Lists everything this project runs but didn't
// write, from the repository itself, as CycloneDX 1.5 JSON in sbom.cdx.json:
//   - packages in package.json (dependencies and devDependencies), at their declared versions;
//   - CI steps in .github/workflows/ ("uses: owner/repo@<sha> # vX"), pinned to the commit;
//   - packages CI installs by name ("npm install … name@version", for example the browser-test tool);
//   - files loaded from a CDN in src/ (<script> or <link> with src/href on https and an integrity hash).
// No timestamps or random serial numbers, so the same repository always gives the same file and tests/sbom.test.mjs
// can compare it on every check.
//
//   node scripts/sbom.mjs           write sbom.cdx.json
//   node scripts/sbom.mjs --check   fail if sbom.cdx.json isn't what the repository gives
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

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
export function packages(pkg) {
  const out = [];
  for (const [scope, deps] of [["required", pkg.dependencies], ["optional", pkg.devDependencies]])
    for (const [name, v] of Object.entries(deps ?? {})) {
      const version = String(v).replace(/^[~^=]/, "");
      out.push({ type: "library", "bom-ref": `pkg:npm/${name}@${version}`, name, version, purl: `pkg:npm/${name}@${version}`, scope });
    }
  return out;
}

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

export function cdnFiles(html) {
  const out = [];
  for (const tag of html.match(/<(?:script|link)\b[^>]*>/g) ?? []) {
    const url = /\b(?:src|href)="(https:\/\/[^"]+)"/.exec(tag)?.[1], integrity = /\bintegrity="([^"]+)"/.exec(tag)?.[1];
    if (!url) continue;
    const hashes = (integrity ?? "").split(/\s+/).filter(Boolean).map((h) => { const [alg, b] = h.split("-"); return ALG[alg] ? { alg: ALG[alg], content: b64hex(b) } : null; }).filter(Boolean);
    out.push({ type: "file", "bom-ref": url, name: url, ...(hashes.length ? { hashes } : {}), externalReferences: [{ type: "distribution", url }] });
  }
  return out;
}

export function generate() {
  const pkg = existsSync(join(ROOT, "package.json")) ? JSON.parse(read("package.json")) : {};
  const all = [
    ...packages(pkg),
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
