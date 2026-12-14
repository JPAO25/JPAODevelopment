#!/usr/bin/env node
// The local interface page (playbook: core/engineering/api-design.md, "One contract for every interface").
// It renders docs/api/openapi.json with Swagger UI, on this machine only:
//
//   npm ci --prefix tools/api-docs --ignore-scripts      once: the page's files, from their lockfile, scripts off
//   node scripts/api-docs.mjs [--port 8088] [--try]      then open http://127.0.0.1:8088
//
// - It listens on 127.0.0.1 alone, and answers only requests addressed to 127.0.0.1 or localhost: internal interfaces
//   are described here, and a web page elsewhere mustn't read them through a name that resolves to this machine.
// - It serves only the document and Swagger UI's own files, under a strict Content-Security-Policy, with no CDN.
// - "Try it out" is off. --try turns it on for the document's servers, except any marked "x-production": true, which
//   the page can't reach at all: the calls go from your browser with whatever key you type in, so use staging and the
//   publishable key, never a service key.
// The document is reloaded on every request, so edits show on refresh.
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// The Host header a request may carry: this machine by its loopback names, on this port.
export const hostAllowed = (host, port) => [`127.0.0.1:${port}`, `localhost:${port}`].includes(String(host ?? "").toLowerCase());
// The origins "Try it out" may call: the document's https servers and a service running on this machine, production
// left out.
export const tryOrigins = (spec) => (spec?.servers ?? []).filter((s) => s?.["x-production"] !== true && /^(https:\/\/[^/{}]+|http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$))/.test(s?.url ?? "")).map((s) => new URL(s.url).origin);

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SPEC = join(ROOT, "docs/api/openapi.json");
const UI = join(ROOT, "tools/api-docs/node_modules/swagger-ui-dist");
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg("--port", "8088")), TRY = process.argv.includes("--try");

if (process.argv[1] === fileURLToPath(import.meta.url)) main();

function main() {
if (!Number.isInteger(PORT) || PORT < 1024 || PORT > 65535) { console.error(`--port ${arg("--port")}: a port from 1024 to 65535`); process.exit(1); }
if (!existsSync(join(UI, "swagger-ui-bundle.js"))) {
  console.error("The page's files aren't installed. Run, once:\n  npm ci --prefix tools/api-docs --ignore-scripts");
  process.exit(1);
}
if (!existsSync(SPEC)) { console.error("docs/api/openapi.json is missing: start it from the playbook's template"); process.exit(1); }

const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Interfaces (local)</title>
<link rel="stylesheet" href="/swagger-ui.css"><link rel="icon" href="/favicon-32x32.png"></head>
<body><div id="api"></div><script src="/swagger-ui-bundle.js"></script><script src="/init.js"></script></body></html>`;
const init = `window.ui = SwaggerUIBundle({ url: "/openapi.json", dom_id: "#api", deepLinking: true,
  tryItOutEnabled: false, supportedSubmitMethods: ${TRY ? '["get", "post", "put", "patch", "delete"]' : "[]"},
  defaultModelsExpandDepth: 1, displayOperationId: true, filter: true });`;
const FILES = {
  "/": [() => page, "text/html; charset=utf-8"],
  "/init.js": [() => init, "text/javascript; charset=utf-8"],
  "/openapi.json": [() => readFileSync(SPEC), "application/json; charset=utf-8"],
  "/swagger-ui.css": [() => readFileSync(join(UI, "swagger-ui.css")), "text/css; charset=utf-8"],
  "/swagger-ui-bundle.js": [() => readFileSync(join(UI, "swagger-ui-bundle.js")), "text/javascript; charset=utf-8"],
  "/favicon-32x32.png": [() => readFileSync(join(UI, "favicon-32x32.png")), "image/png"],
};
// With --try, the browser may call the document's https servers, and nothing else.
const servers = () => { try { return tryOrigins(JSON.parse(readFileSync(SPEC, "utf8"))); } catch { return []; } };
const csp = () => ["default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "font-src 'self'",
  `connect-src 'self'${TRY ? " " + servers().join(" ") : ""}`, "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'"].join("; ");

const server = createServer((req, res) => {
  if (!hostAllowed(req.headers.host, PORT)) { res.writeHead(421, { "content-type": "text/plain" }); res.end("open it as http://127.0.0.1:" + PORT); return; }
  const path = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
  const f = FILES[path];
  if (req.method !== "GET" || !f) { res.writeHead(req.method === "GET" ? 404 : 405, { "content-type": "text/plain" }); res.end("not here"); return; }
  try {
    const body = f[0]();
    if (path === "/openapi.json") JSON.parse(body.toString("utf8"));   // a broken document says so, not a blank page
    res.writeHead(200, { "content-type": f[1], "content-security-policy": csp(), "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "no-store" });
    res.end(body);
  } catch (e) {
    console.error(`${path}: ${e.message}`);
    res.writeHead(500, { "content-type": "text/plain" }); res.end(`${path}: ${e.message}`);
  }
});
server.listen(PORT, "127.0.0.1", () => console.log(`Interfaces: http://127.0.0.1:${PORT}  (docs/api/openapi.json; "Try it out" ${TRY ? "on, for the document's servers" : "off"}; Ctrl+C to stop)`));
}
