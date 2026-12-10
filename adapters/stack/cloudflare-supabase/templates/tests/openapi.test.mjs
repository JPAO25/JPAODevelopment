// guard:openapi (playbook: core/engineering/api-design.md, "One contract for every interface"). From optIns.openApi
// on, docs/api/openapi.json describes every interface, and nothing else:
//   - external: each function the public key or a signed-in user may call (publicFunctions, signedInFunctions in
//     tests/playbook.config.mjs), as POST /rest/v1/rpc/<name>;
//   - internal: each function only this system calls with its service key (internalFunctions), the same way;
//   - each edge function (a folder in functionsDir): at least one operation on /functions/v1/<name> or under it,
//     with whichever methods it answers, tagged whichever it is;
//   - x-outbound: every https host written in the edge code (comments aside), plus outboundHosts in the config for
//     hosts the code builds at run time, which no scan can see.
// The rules for the document itself are in scripts/openapi.mjs. `node scripts/api-docs.mjs` renders it locally.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import C from "./playbook.config.mjs";
import { specProblems, coverageProblems } from "../scripts/openapi.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SPEC = join(ROOT, "docs/api/openapi.json");
const record = existsSync(join(ROOT, ".playbook.json")) ? JSON.parse(readFileSync(join(ROOT, ".playbook.json"), "utf8")) : {};
const skip = record.optIns?.openApi === true ? false : "optIns.openApi isn't set in .playbook.json";

// Comments aside: a link in a comment is reading, not a call. ("https://" keeps its "//": a colon comes before it.)
export const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");

// The interfaces this project has, read from its config and its code.
export function interfaces(root = ROOT, cfg = C) {
  const rpc = (names, audience) => (names ?? []).map((n) => ({ method: "post", path: `/rest/v1/rpc/${n}`, audience }));
  const have = [...rpc(cfg.publicFunctions, "external"), ...rpc(cfg.signedInFunctions, "external"), ...rpc(cfg.internalFunctions, "internal")];
  const fdir = join(root, cfg.functionsDir ?? "supabase/functions");
  if (existsSync(fdir)) for (const d of readdirSync(fdir)) if (!d.startsWith("_") && !d.startsWith(".") && statSync(join(fdir, d)).isDirectory()) have.push({ method: "*", path: `/functions/v1/${d}`, kind: "an edge function" });
  const hosts = new Set((cfg.outboundHosts ?? []).map((h) => h.toLowerCase()));
  const walk = (p) => {
    if (!existsSync(p)) return;
    if (statSync(p).isDirectory()) { for (const f of readdirSync(p)) if (f !== "node_modules") walk(join(p, f)); return; }
    if (!/\.[cm]?[jt]sx?$/.test(p) || /\.test\.|_test\./.test(p)) return;
    for (const m of stripComments(readFileSync(p, "utf8")).matchAll(/https:\/\/([a-z0-9.-]+\.[a-z]{2,})(?=[/:"'`\s]|$)/gi)) hosts.add(m[1].toLowerCase());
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
  assert.deepEqual(coverageProblems(base(), [have[0], { method: "post", path: "/rest/v1/rpc/purge" }], ["api.example.org"]), [], "an untagged interface may be either");
});

test("guard:openapi: an edge function is documented with the methods and paths it really has", () => {
  const s = base();
  s.paths["/functions/v1/hook"] = { get: { operationId: "hookCheck", summary: "Webhook check", tags: ["external"], security: [], responses: { 200: {}, 400: {} } } };
  s.paths["/functions/v1/hook/events"] = { post: { operationId: "hookEvent", summary: "Webhook event", tags: ["external"], security: [], responses: { 204: {}, 400: {} } } };
  const fn = { method: "*", path: "/functions/v1/hook", kind: "an edge function" };
  assert.deepEqual(coverageProblems(s, [...have, fn], ["api.example.org"]), []);
  assert.deepEqual(coverageProblems(base(), [...have, fn], ["api.example.org"]), ["/functions/v1/hook isn't in docs/api/openapi.json (an edge function)"]);
  s.paths["/functions/v1/hooks"] = s.paths["/functions/v1/hook"];
  assert.ok(coverageProblems(s, [...have, fn], ["api.example.org"]).some((m) => m.startsWith("GET /functions/v1/hooks is in")), "a neighbour's name isn't under it");
});

test("guard:openapi: the document's rules close the gaps found in review", () => {
  const ok = (f, why) => { const s = base(); f(s); assert.deepEqual(specProblems(s), [], why); };
  const bad = (f, why) => { const s = base(); f(s); assert.ok(specProblems(s).length, why); };
  bad((s) => { s.paths["/rest/v1/rpc/purge"].post.security = [{}, { serviceKey: [] }]; }, "{} lets anyone call an internal operation");
  bad((s) => { s["x-outbound"].push({ ...s["x-outbound"][0] }); }, "a host listed twice");
  ok((s) => { s["x-outbound"][0].host = "*.example.org"; }, "a wildcard for subdomains, as the allowlist writes it");
  ok((s) => { s.paths["/rest/v1/rpc/health"].post.responses = { "2XX": {}, "4XX": {} }; }, "range codes are OpenAPI");
});

test("guard:openapi: hosts come from the code (not its comments), the config, and every script extension", () => {
  const root = mkdtempSync(join(tmpdir(), "openapi-"));
  try {
    mkdirSync(join(root, "edge/hook"), { recursive: true });
    writeFileSync(join(root, "edge/hook/index.tsx"), '// see https://docs.example.com/guide\n/* and https://old.example.com */\nfetch("https://api.example.org/v1");\n');
    writeFileSync(join(root, "edge/hook/util.cjs"), "const u = `https://cdn.example.net/x`; // https://nope.example.com\n");
    const r = interfaces(root, { edgeCodeFolders: ["edge"], functionsDir: "edge", outboundHosts: ["Dynamic.Example.io"] });
    assert.deepEqual(r.hosts, ["api.example.org", "cdn.example.net", "dynamic.example.io"]);
    assert.deepEqual(r.have, [{ method: "*", path: "/functions/v1/hook", kind: "an edge function" }]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("guard:openapi: interfaces are read from the config and the code", () => {
  const r = interfaces(join(ROOT, "no-such-folder"), { publicFunctions: ["health"], signedInFunctions: ["my_items"], internalFunctions: ["purge"], edgeCodeFolders: [] });
  assert.deepEqual(r.have.map((h) => `${h.audience} ${h.path}`), ["external /rest/v1/rpc/health", "external /rest/v1/rpc/my_items", "internal /rest/v1/rpc/purge"]);
});

test("guard:openapi: the local page answers only this machine, and never lets the browser reach production", async () => {
  const { hostAllowed, tryOrigins } = await import("../scripts/api-docs.mjs");
  assert.ok(hostAllowed("127.0.0.1:8088", 8088) && hostAllowed("LOCALHOST:8088", 8088));
  for (const h of ["attacker.example:8088", "127.0.0.1:9999", "127.0.0.1", "", undefined]) assert.equal(hostAllowed(h, 8088), false, `Host ${h}`);
  const spec = { servers: [{ url: "https://stg.supabase.co" }, { url: "https://prd.supabase.co", "x-production": true }] };
  assert.deepEqual(tryOrigins(spec), ["https://stg.supabase.co"], "staging, never a server marked x-production");
  assert.deepEqual(tryOrigins({ servers: [{ url: "http://127.0.0.1:8000/" }, { url: "http://evil.example" }, { url: "https://{ref}.x.co" }] }), ["http://127.0.0.1:8000"]);
});
