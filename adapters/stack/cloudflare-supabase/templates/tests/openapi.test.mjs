// guard:openapi (playbook: core/engineering/api-design.md, "One contract for every interface"). From optIns.openApi
// on, docs/api/openapi.json describes every interface, and nothing else:
//   - external: each function the public key or a signed-in user may call (publicFunctions, signedInFunctions in
//     tests/playbook.config.mjs), as POST /rest/v1/rpc/<name>;
//   - internal: each function only this system calls with its service key (internalFunctions), the same way;
//   - each edge function (a folder in functionsDir), as POST /functions/v1/<name>, tagged whichever it is;
//   - x-outbound: every https host the edge code calls.
// The rules for the document itself are in scripts/openapi.mjs. `node scripts/api-docs.mjs` renders it locally.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import C from "./playbook.config.mjs";
import { specProblems, coverageProblems } from "../scripts/openapi.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SPEC = join(ROOT, "docs/api/openapi.json");
const record = existsSync(join(ROOT, ".playbook.json")) ? JSON.parse(readFileSync(join(ROOT, ".playbook.json"), "utf8")) : {};
const skip = record.optIns?.openApi === true ? false : "optIns.openApi isn't set in .playbook.json";

// The interfaces this project has, read from its config and its code.
export function interfaces(root = ROOT, cfg = C) {
  const rpc = (names, audience) => (names ?? []).map((n) => ({ method: "post", path: `/rest/v1/rpc/${n}`, audience }));
  const have = [...rpc(cfg.publicFunctions, "external"), ...rpc(cfg.signedInFunctions, "external"), ...rpc(cfg.internalFunctions, "internal")];
  const fdir = join(root, cfg.functionsDir ?? "supabase/functions");
  if (existsSync(fdir)) for (const d of readdirSync(fdir)) if (!d.startsWith("_") && !d.startsWith(".") && statSync(join(fdir, d)).isDirectory()) have.push({ method: "post", path: `/functions/v1/${d}` });
  const hosts = new Set();
  const walk = (p) => {
    if (!existsSync(p)) return;
    if (statSync(p).isDirectory()) { for (const f of readdirSync(p)) if (f !== "node_modules") walk(join(p, f)); return; }
    if (!/\.(m?[jt]s)$/.test(p) || /\.test\.|_test\./.test(p)) return;
    for (const m of readFileSync(p, "utf8").matchAll(/https:\/\/([a-z0-9.-]+\.[a-z]{2,})(?=[/:"'`\s]|$)/gi)) hosts.add(m[1].toLowerCase());
  };
  for (const f of cfg.edgeCodeFolders ?? []) walk(join(root, f));
  return { have, hosts: [...hosts].sort() };
}

test("guard:openapi: docs/api/openapi.json describes every interface, and nothing else", { skip }, () => {
  assert.ok(existsSync(SPEC), "docs/api/openapi.json is missing: start it from the playbook's template");
  const spec = JSON.parse(readFileSync(SPEC, "utf8"));
  const { have, hosts } = interfaces();
  assert.deepEqual([...specProblems(spec), ...coverageProblems(spec, have, hosts)], []);
});

// ── The checker itself ─────────────────────────────────────────────────────────────────────────────────────────
const base = () => ({
  openapi: "3.1.0", info: { title: "x", version: "1.0.0" },
  tags: [{ name: "external", description: "anyone" }, { name: "internal", description: "only us" }],
  components: { securitySchemes: { publishableKey: { type: "apiKey", in: "header", name: "apikey" }, serviceKey: { type: "http", scheme: "bearer" } } },
  paths: {
    "/rest/v1/rpc/health": { post: { operationId: "health", summary: "Is it up", tags: ["external"], security: [{ publishableKey: [] }], responses: { 200: { description: "ok" }, 429: { description: "slow down" } } } },
    "/rest/v1/rpc/purge": { post: { operationId: "purge", summary: "Purge old rows", tags: ["internal"], security: [{ serviceKey: [] }], responses: { 200: { description: "ok" }, 500: { description: "failed" } } } },
  },
  "x-outbound": [{ host: "api.example.org", purpose: "events", docs: "https://api.example.org/docs" }],
});
const have = [{ method: "post", path: "/rest/v1/rpc/health", audience: "external" }, { method: "post", path: "/rest/v1/rpc/purge", audience: "internal" }];

test("guard:openapi: the document's own rules", () => {
  assert.deepEqual(specProblems(base()), []);
  const bad = (f, why) => { const s = base(); f(s); assert.ok(specProblems(s).length, why); };
  bad((s) => { s.openapi = "3.0.3"; }, "not 3.1");
  bad((s) => { s.tags = [{ name: "external", description: "x" }]; }, "no internal tag");
  bad((s) => { s.paths["/rest/v1/rpc/health"].post.tags = ["external", "internal"]; }, "both audiences");
  bad((s) => { s.paths["/rest/v1/rpc/health"].post.tags = []; }, "no audience");
  bad((s) => { delete s.paths["/rest/v1/rpc/health"].post.operationId; }, "no operationId");
  bad((s) => { s.paths["/rest/v1/rpc/purge"].post.operationId = "health"; }, "a duplicate operationId");
  bad((s) => { s.paths["/rest/v1/rpc/health"].post.responses = { 200: { description: "ok" } }; }, "no error response");
  bad((s) => { s.paths["/rest/v1/rpc/health"].post.responses = { 429: { description: "x" } }; }, "no success response");
  bad((s) => { s.paths["/rest/v1/rpc/purge"].post.security = []; }, "an open internal operation");
  bad((s) => { delete s.paths["/rest/v1/rpc/health"].post.security; }, "no security said at all");
  bad((s) => { s.paths["/rest/v1/rpc/health"].post.security = [{ nope: [] }]; }, "an undefined scheme");
  bad((s) => { s["x-outbound"] = [{ host: "https://api.example.org", purpose: "x", docs: "https://x" }]; }, "a URL, not a host");
  bad((s) => { s["x-outbound"][0].docs = "http://api.example.org/docs"; }, "docs not https");
});

test("guard:openapi: missing, stale and mis-tagged interfaces fail", () => {
  assert.deepEqual(coverageProblems(base(), have, ["api.example.org"]), []);
  assert.ok(coverageProblems(base(), [...have, { method: "post", path: "/rest/v1/rpc/new_one", audience: "external" }], ["api.example.org"]).length, "an interface the document lacks");
  assert.ok(coverageProblems(base(), have.slice(0, 1), ["api.example.org"]).length, "an operation the code doesn't have");
  assert.ok(coverageProblems(base(), [{ ...have[0], audience: "internal" }, have[1]], ["api.example.org"]).length, "tagged external, private in the code");
  assert.ok(coverageProblems(base(), have, ["api.example.org", "other.example.com"]).length, "a host the code calls that x-outbound lacks");
  assert.ok(coverageProblems(base(), have, []).length, "a listed host the code doesn't call");
  assert.deepEqual(coverageProblems(base(), [have[0], { method: "post", path: "/rest/v1/rpc/purge" }], ["api.example.org"]), [], "an edge function may be either");
});

test("guard:openapi: interfaces are read from the config and the code", () => {
  const r = interfaces(join(ROOT, "no-such-folder"), { publicFunctions: ["health"], signedInFunctions: ["my_items"], internalFunctions: ["purge"], edgeCodeFolders: [] });
  assert.deepEqual(r.have.map((h) => `${h.audience} ${h.path}`), ["external /rest/v1/rpc/health", "external /rest/v1/rpc/my_items", "internal /rest/v1/rpc/purge"]);
});
