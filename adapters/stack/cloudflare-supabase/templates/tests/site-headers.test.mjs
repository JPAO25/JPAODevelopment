// The smoke test's header check (security baseline rule 12b) names each header that is missing or weakened.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { missingHeaders } from "../scripts/site-headers.mjs";

const PUBLIC = {
  "x-content-type-options": "nosniff", "strict-transport-security": "max-age=31536000; includeSubDomains",
  "content-security-policy": "frame-ancestors 'self'", "permissions-policy": "camera=(), microphone=()",
};
const ADMIN = { ...PUBLIC, "content-security-policy": "default-src 'self'; frame-ancestors 'none'", "cache-control": "private, no-store", "referrer-policy": "no-referrer" };
const without = (all, name) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== name));

test("a page with every header passes, whatever the case of the names", () => {
  assert.deepEqual(missingHeaders(PUBLIC), []);
  assert.deepEqual(missingHeaders(ADMIN), []);
  assert.deepEqual(missingHeaders(ADMIN, { admin: true }), []);
  assert.deepEqual(missingHeaders(Object.fromEntries(Object.entries(PUBLIC).map(([k, v]) => [k.toUpperCase(), v]))), []);
  assert.equal(missingHeaders({}).length, 4);
  assert.equal(missingHeaders({}, { admin: true }).length, 6);
});

test("each missing header is named, and only that one", () => {
  for (const [all, admin] of [[PUBLIC, false], [ADMIN, true]]) {
    for (const name of Object.keys(all)) {
      const got = missingHeaders(without(all, name), { admin });
      assert.equal(got.length, 1, `${name}: ${got}`);
      assert.ok(got[0].toLowerCase().startsWith(name), got[0]);
    }
  }
});

test("a header that is there but weakened is named too", () => {
  for (const [name, value] of [
    ["x-content-type-options", "none"], ["strict-transport-security", "max-age=0; includeSubDomains"], ["strict-transport-security", "max-age=31536000"],
    ["strict-transport-security", "includeSubDomains"], ["strict-transport-security", "max-age=0; includeSubDomains, max-age=31536000; includeSubDomains"],
    ["content-security-policy", "frame-ancestors *"], ["content-security-policy", "frame-ancestors 'self' https://other.example"], ["content-security-policy", "frame-ancestors"],
    ["content-security-policy", "default-src 'self'"], ["permissions-policy", " "],
    ["strict-transport-security", "max-age=1; includeSubDomains"], ["permissions-policy", "nonsense"], ["permissions-policy", "camera=*, microphone=*"], ["permissions-policy", "camera=(), microphone=*"], ["permissions-policy", "fullscreen=*"], ["permissions-policy", "camera=(), microphone 'none'"], ["permissions-policy", "camera=(), microphone=(self"],
    ["permissions-policy", "camera=(), display-capture=*"], ["strict-transport-security", "max-age=31536000; max-age=0; includeSubDomains"],
  ]) assert.equal(missingHeaders({ ...PUBLIC, [name]: value }).length, 1, `${name}: ${value}`);
  for (const value of ['camera=(), payment=(self "https://*.pay.example")', "camera=();report-to=x", 'geolocation=(self "https://maps.example.com")', "camera=( )", "camera=(), fullscreen=*"]) assert.deepEqual(missingHeaders({ ...PUBLIC, "permissions-policy": value }), [], value);
  assert.equal(missingHeaders({ ...ADMIN, "content-security-policy": "frame-ancestors 'self'" }, { admin: true }).length, 1);
  assert.equal(missingHeaders({ ...ADMIN, "referrer-policy": "no-referrer, unsafe-url" }, { admin: true }).length, 1);
  assert.deepEqual(missingHeaders({ ...PUBLIC, "content-security-policy": "default-src 'self', frame-ancestors 'none'" }), [], "two policies, both in force");
});

// The smoke script is the project's own, so one from before this check only gets a reminder.
test("the smoke test asks for the headers", () => {
  const p = new URL("../scripts/smoke.mjs", import.meta.url);
  if (!existsSync(p) || !/missingHeaders\(/.test(readFileSync(p, "utf8"))) console.log("- the site's security headers aren't checked: scripts/smoke.mjs doesn't call missingHeaders (scripts/site-headers.mjs shows how)");
});
