// SBOM guard (playbook: core/security/supply-chain.md, rule 3). The committed sbom.cdx.json must be exactly what
// scripts/sbom.mjs gives for this repository, so the bill of materials is never out of date. After adding a
// package, a CI step or a CDN file: node scripts/sbom.mjs, and commit the result.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SBOM, cdnFiles, ciSteps, generate, packages, render, toolLock } from "../scripts/sbom.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

test("guard:sbom: sbom.cdx.json is current: what scripts/sbom.mjs gives for this repository", () => {
  const p = join(ROOT, SBOM);
  assert.ok(existsSync(p), `${SBOM} is missing: run node scripts/sbom.mjs and commit it`);
  assert.equal(readFileSync(p, "utf8"), render(generate()), `${SBOM} is out of date: run node scripts/sbom.mjs and commit it`);
});

test("the SBOM lists every pinned CI step", () => {
  const refs = generate().components.map((c) => c["bom-ref"]);
  assert.ok(refs.some((r) => r.startsWith("pkg:github/actions/checkout@")), "the checkout step is listed");
});

test("the SBOM finders read what they should", () => {
  assert.deepEqual(packages({ dependencies: { "left-pad": "^1.3.0" } }).map((c) => c.purl), ["pkg:npm/left-pad@1.3.0"]);
  const r = packages({ dependencies: { "left-pad": "^1.3.0", exact: "2.0.0" } }, { ranges: true });
  assert.deepEqual(r.map((c) => [c.purl, c.version]), [["pkg:npm/left-pad", "^1.3.0"], ["pkg:npm/exact@2.0.0", "2.0.0"]], "guard:sbom: with dependencyGuard, a range is recorded as a range");
  const t = toolLock({ packages: { "": {}, "node_modules/x": { version: "1.0.0", integrity: "sha512-AAAA" } } });
  assert.deepEqual([t[0].purl, t[0].hashes[0].alg], ["pkg:npm/x@1.0.0", "SHA-512"], "a tool's lockfile entries, with their hashes");
  const steps = ciSteps("- uses: actions/checkout@0123456789abcdef0123456789abcdef01234567 # v4\n  run: npm install --no-save tool@2.1.0");
  assert.deepEqual(steps.map((c) => [c.purl, c.version]), [["pkg:github/actions/checkout@0123456789abcdef0123456789abcdef01234567", "v4"], ["pkg:npm/tool@2.1.0", "2.1.0"]]);
  assert.equal(ciSteps("uses: actions/checkout@v4").length, 0, "an unpinned step isn't listed as pinned (the workflow guard fails it)");
  const cdn = cdnFiles('<script src="https://cdn.example/x.js" integrity="sha384-AAAA"></script>');
  assert.equal(cdn[0].hashes[0].alg, "SHA-384");
});

test("guard:sbom: inventory real attributes across quotes, case and raw text", () => {
  const files = cdnFiles(`<!-- <script src="https://cdn.example/comment"></script> -->
    <div data-src="https://cdn.example/other" title="<link href='https://cdn.example/fake'>"></div>
    <script>const label = '<link href="https://cdn.example/inline">';</script>
    <svg><title/><style/><script/></svg>
    <SCRIPT data-src="https://cdn.example/ignored" title="a > b"
      SRC = 'https://cdn.example/a.js' INTEGRITY='sha256-AAAA sha384-AAAA'></SCRIPT>
    <LINK href=https://cdn.example/b.css>
    <script src="/local.js"></script>`);
  assert.deepEqual(files.map((f) => f.name), ["https://cdn.example/a.js", "https://cdn.example/b.css"]);
  assert.deepEqual(files[0].hashes.map((h) => h.alg), ["SHA-256", "SHA-384"]);
  assert.deepEqual(cdnFiles('<script src="https://cdn.example/unfinished'), []);
});
