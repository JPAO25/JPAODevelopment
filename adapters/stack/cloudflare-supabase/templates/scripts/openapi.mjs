// The interface contract (playbook: core/engineering/api-design.md, "One contract for every interface").
// docs/api/openapi.json is one OpenAPI 3.1 document for every interface the project has:
//   - each operation is tagged exactly one of "external" (anyone outside may call it) or "internal" (only this
//     system's own parts may: a service key, another service, a scheduled job), has an operationId and a summary, and
//     lists a success response and at least one error response (errors are part of the contract);
//   - an internal operation requires a security scheme; an external one says so with `security: []` when it's open;
//   - x-outbound lists every outside host the project calls, each with its purpose and where its own docs live.
// tests/openapi.test.mjs (guard:openapi) checks the document against what the code actually has.
// scripts/api-docs.mjs renders it as a local page.
export const AUDIENCES = ["external", "internal"];
const METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"];

// [{ method, path, op }] for every operation in the document.
export function operations(spec) {
  return Object.entries(spec?.paths ?? {}).flatMap(([path, item]) => METHODS.filter((m) => item && typeof item[m] === "object").map((method) => ({ method, path, op: item[method] })));
}

// Problems with the document itself, whatever the code has.
export function specProblems(spec) {
  const out = [];
  if (!spec || typeof spec !== "object") return ["docs/api/openapi.json isn't a JSON object"];
  if (typeof spec.openapi !== "string" || !/^3\.1\.\d+$/.test(spec.openapi)) out.push(`openapi is "${spec.openapi}": write "3.1.0" (OpenAPI 3.1)`);
  if (typeof spec.info?.title !== "string" || !spec.info.title.trim()) out.push("info.title is missing");
  if (typeof spec.info?.version !== "string" || !spec.info.version.trim()) out.push("info.version is missing");
  for (const a of AUDIENCES) if (!(spec.tags ?? []).some((t) => t?.name === a && typeof t.description === "string" && t.description.trim())) out.push(`tags needs "${a}", with a description of who may call it`);
  const schemes = Object.keys(spec.components?.securitySchemes ?? {});
  const ids = new Map();
  for (const { method, path, op } of operations(spec)) {
    const at = `${method.toUpperCase()} ${path}`;
    if (typeof op.operationId !== "string" || !/^[A-Za-z][\w]*$/.test(op.operationId)) out.push(`${at}: operationId is missing or isn't a plain name`);
    else if (ids.has(op.operationId)) out.push(`${at}: operationId ${op.operationId} is also ${ids.get(op.operationId)}`);
    else ids.set(op.operationId, at);
    if (typeof op.summary !== "string" || !op.summary.trim()) out.push(`${at}: summary is missing`);
    const aud = (op.tags ?? []).filter((t) => AUDIENCES.includes(t));
    if (aud.length !== 1) out.push(`${at}: tag it exactly one of ${AUDIENCES.join(" or ")}`);
    const codes = Object.keys(op.responses ?? {});
    if (!codes.some((c) => /^2\d\d$/.test(c))) out.push(`${at}: no success (2xx) response`);
    if (!codes.some((c) => /^[45]\d\d$/.test(c) || c === "default")) out.push(`${at}: no error response: errors are part of the contract`);
    const sec = op.security ?? spec.security;
    if (sec === undefined) out.push(`${at}: say who may call it: a security requirement, or security: [] for an open external operation`);
    else if (!Array.isArray(sec)) out.push(`${at}: security is a list`);
    else {
      for (const req of sec) for (const name of Object.keys(req ?? {})) if (!schemes.includes(name)) out.push(`${at}: security names ${name}, which components.securitySchemes doesn't define`);
      if (aud[0] === "internal" && !sec.some((r) => Object.keys(r ?? {}).length)) out.push(`${at}: an internal operation must require a security scheme`);
    }
  }
  const outbound = spec["x-outbound"];
  if (outbound !== undefined && !Array.isArray(outbound)) out.push("x-outbound is a list of { host, purpose, docs }");
  for (const [i, o] of (Array.isArray(outbound) ? outbound : []).entries()) {
    if (typeof o?.host !== "string" || !/^[a-z0-9.-]+$/.test(o.host)) out.push(`x-outbound[${i}]: host is a bare host name`);
    if (typeof o?.purpose !== "string" || !o.purpose.trim()) out.push(`x-outbound[${i}] (${o?.host}): purpose is missing`);
    if (typeof o?.docs !== "string" || !/^https:\/\//.test(o.docs)) out.push(`x-outbound[${i}] (${o?.host}): docs is the https link to that API's own documentation`);
  }
  return out;
}

// The document against the code. have: [{ method, path, audience }] the code serves; hosts: outside hosts it calls.
export function coverageProblems(spec, have, hosts = []) {
  const out = [], ops = operations(spec);
  const key = (m, p) => `${m.toLowerCase()} ${p}`;
  const documented = new Map(ops.map(({ method, path, op }) => [key(method, path), (op.tags ?? []).find((t) => AUDIENCES.includes(t))]));
  for (const h of have) {
    const k = key(h.method, h.path);
    if (!documented.has(k)) out.push(`${h.method.toUpperCase()} ${h.path} isn't in docs/api/openapi.json (an ${h.audience} interface)`);
    else if (h.audience && documented.get(k) !== h.audience) out.push(`${h.method.toUpperCase()} ${h.path} is tagged ${documented.get(k)}, and the code makes it ${h.audience}`);
  }
  const served = new Set(have.map((h) => key(h.method, h.path)));
  for (const { method, path } of ops) if (!served.has(key(method, path))) out.push(`${method.toUpperCase()} ${path} is in docs/api/openapi.json, and the code has no such interface (remove it, or build it)`);
  const listed = new Set((Array.isArray(spec?.["x-outbound"]) ? spec["x-outbound"] : []).map((o) => o?.host));
  for (const h of hosts) if (!listed.has(h)) out.push(`the code calls ${h}, which x-outbound doesn't list`);
  for (const h of listed) if (!hosts.includes(h)) out.push(`x-outbound lists ${h}, which the code doesn't call`);
  return out;
}
