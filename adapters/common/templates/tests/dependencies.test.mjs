// guard:dependencies and guard:dependency-age (playbook: core/security/supply-chain.md; ADR-0001 rule 8, D1).
// From optIns.dependencyGuard on: package.json is exact, package-lock.json is complete and from the registry, and
// each direct dependency has a tech-stack row. The age rule runs in CI (scripts/dependencies.mjs --age); here it's
// proved on stubbed registry answers.
import test from "node:test";
import assert from "node:assert/strict";
import { offlineProblems, allOfflineProblems, newEntries, ageProblems, project, exceptionProblems, registryUrl, REGISTRY } from "../scripts/dependencies.mjs";

test("guard:dependency-age: only one encoded registry component per package", () => {
  assert.equal(registryUrl("tool-kit"), `${REGISTRY}/tool-kit`);
  assert.equal(registryUrl("@scope/a.b"), `${REGISTRY}/@scope%2Fa.b`);
  for (const name of ["", ".", "..", "a/b/c", "@scope/a/b", "a?query", "a#part", "a%2Fb", "a\\b", "a".repeat(215), null])
    assert.throws(() => registryUrl(name), /Invalid registry package name/);
});

const P = project();
const skip = P.on ? false : "optIns.dependencyGuard isn't set in .playbook.json";

test("guard:dependencies: this project's dependencies are exact, locked and from the registry", { skip }, () => {
  assert.deepEqual(allOfflineProblems(P), []);
});

const ok = (name, version) => ({ version, resolved: `${REGISTRY}/${name}/-/${name}-${version}.tgz`, integrity: "sha512-AAAA" });
const lockOf = (pkgs) => ({ lockfileVersion: 3, packages: { "": {}, ...Object.fromEntries(Object.entries(pkgs).map(([n, e]) => [`node_modules/${n}`, e])) } });
const fine = { pkg: { devDependencies: { tool: "1.2.3" } }, lock: lockOf({ tool: ok("tool", "1.2.3") }), techStack: null };

test("guard:dependencies: each bad specifier, host and hash fails", () => {
  assert.deepEqual(offlineProblems(fine), []);
  for (const spec of ["^1.2.3", "~1.2.3", ">=1", "1.x", "*", "latest", "", "git+https://github.com/a/b.git", "github:a/b", "a/b", "https://example.com/t.tgz", "file:../t", "link:../t", "npm:other@1.2.3", "workspace:*"])
    assert.ok(offlineProblems({ ...fine, pkg: { devDependencies: { tool: spec } } }).length, `"${spec}" fails`);
  assert.ok(offlineProblems({ ...fine, lock: null }).length, "no lockfile");
  assert.ok(offlineProblems({ ...fine, lock: lockOf({ tool: { ...ok("tool", "1.2.3"), integrity: undefined } }) }).length, "no integrity");
  assert.ok(offlineProblems({ ...fine, lock: lockOf({ tool: ok("tool", "1.2.3"), dep: { ...ok("dep", "2.0.0"), integrity: "sha1-AAAA" } }) }).length, "a transitive entry with only sha1");
  assert.ok(offlineProblems({ ...fine, lock: lockOf({ tool: { ...ok("tool", "1.2.3"), resolved: "https://npm.evil.example/tool/-/tool-1.2.3.tgz" } }) }).length, "resolved on another host");
  assert.ok(offlineProblems({ ...fine, lock: lockOf({ tool: { ...ok("tool", "1.2.3"), resolved: "https://registry.npmjs.org.evil.example/tool.tgz" } }) }).length, "a look-alike host");
  assert.ok(offlineProblems({ ...fine, lock: lockOf({ tool: { link: true, resolved: "../tool" } }) }).length, "a linked package");
  assert.ok(offlineProblems({ ...fine, lock: { lockfileVersion: 1, dependencies: {} } }).length, "an npm 6 lockfile");
  assert.ok(offlineProblems({ ...fine, lock: lockOf({}) }).length, "a direct dependency missing from the lockfile");
  assert.ok(offlineProblems({ ...fine, lock: lockOf({ tool: { ...ok("tool", "1.2.3"), resolved: `${REGISTRY}/evil/-/evil-3.0.1.tgz` } }) }).length, "another package's tarball on the registry");
  assert.ok(offlineProblems({ ...fine, lock: lockOf({ tool: { ...ok("tool", "1.2.3"), resolved: `${REGISTRY}/../evil.tgz` } }) }).length, "a path out of the package");
  assert.deepEqual(offlineProblems({ ...fine, lock: lockOf({ tool: ok("tool", "1.2.3"), "tool/node_modules/inner": { version: "1.0.0", inBundle: true } }) }), [], "a bundled package is covered by its parent's hash");
  const scoped = { pkg: { devDependencies: { "@s/x": "1.0.0" } }, lock: lockOf({ "@s/x": { version: "1.0.0", resolved: `${REGISTRY}/@s/x/-/x-1.0.0.tgz`, integrity: "sha512-AAAA" } }), techStack: null };
  assert.deepEqual(offlineProblems(scoped), [], "a scoped package's tarball");
});

test("guard:dependencies: each direct dependency has a tech-stack row (when the page exists)", () => {
  assert.deepEqual(offlineProblems({ ...fine, techStack: "| Package | For |\n|---|---|\n| `tool` | building |\n" }), []);
  assert.ok(offlineProblems({ ...fine, techStack: "| Package | For |\n|---|---|\n| `other` | x |\n" }).length, "no row");
  assert.ok(offlineProblems({ ...fine, techStack: "We use tool for building.\n" }).length, "a mention outside a table isn't a row");
  assert.ok(offlineProblems({ ...fine, techStack: "| `mytool` | x |\n| other | uses tool |\n" }).length, "another package's row isn't its row");
});

const DAY = 86400000, NOW = Date.parse("2027-01-30T00:00:00Z");
const meta = (days, scripts = {}) => async (name) => ({ time: { "1.0.0": new Date(NOW - days * DAY).toISOString() }, versions: { "1.0.0": { scripts } } });
const one = [{ name: "dep", version: "1.0.0", script: false }];

test("guard:dependency-age: young, old, install script, network error and exception", async () => {
  assert.deepEqual(await ageProblems(one, { meta: meta(20), now: NOW }), [], "20 days old");
  assert.equal((await ageProblems(one, { meta: meta(3), now: NOW })).length, 1, "3 days old");
  assert.equal((await ageProblems(one, { meta: meta(20, { postinstall: "node x" }), now: NOW })).length, 1, "20 days old with an install script");
  assert.equal((await ageProblems([{ ...one[0], script: true }], { meta: meta(20), now: NOW })).length, 1, "the lockfile says it has an install script");
  assert.deepEqual(await ageProblems(one, { meta: meta(31, { install: "x" }), now: NOW }), [], "31 days old with an install script");
  assert.equal((await ageProblems(one, { meta: async () => { throw new Error("ECONNRESET"); }, now: NOW })).length, 1, "a network error fails");
  assert.equal((await ageProblems(one, { meta: async () => ({ time: {} }), now: NOW })).length, 1, "no publish time fails");
  assert.deepEqual(await ageProblems(one, { meta: meta(3), now: NOW, allowed: ["dep@1.0.0"] }), [], "a young package with an exception passes");
});

test("guard:dependency-age: only entries new against the base are read", () => {
  const base = lockOf({ a: ok("a", "1.0.0"), b: ok("b", "1.0.0") });
  const head = lockOf({ a: ok("a", "1.0.0"), b: ok("b", "1.1.0"), c: ok("c", "2.0.0") });
  assert.deepEqual(newEntries(head, base).map((e) => `${e.name}@${e.version}`), ["b@1.1.0", "c@2.0.0"]);
  assert.equal(newEntries(head, null).length, 3, "no lockfile at the base: all are new");
  const swapped = lockOf({ a: { ...ok("a", "1.0.0"), integrity: "sha512-BBBB" }, b: ok("b", "1.0.0") });
  assert.deepEqual(newEntries(swapped, base).map((e) => e.name), ["a"], "the same version with another hash is new");
});

test("guard:dependencies: an age exception expires within 30 days", () => {
  const ex = (expires) => ({ exceptions: [{ id: "EX-D1", rule: "dependency-age:x@1.0.0", owner: "o", reason: "CVE", expires }] });
  assert.deepEqual(exceptionProblems(ex("2027-02-01"), "2027-01-10"), []);
  assert.equal(exceptionProblems(ex("2999-01-01"), "2027-01-10").length, 1);
});

test("guard:dependencies: the tools the workflows install are locked and from the registry, opted in or not", () => {
  const tools = P.packages.filter((x) => x.dir);
  assert.deepEqual(tools.flatMap((x) => offlineProblems({ pkg: x.pkg, lock: x.lock, techStack: null }).map((m) => `${x.dir}${m}`)), []);
});
