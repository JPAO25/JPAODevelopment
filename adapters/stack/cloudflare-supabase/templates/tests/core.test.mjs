import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { esc, safeUrl } = createRequire(import.meta.url)("../src/core.js");
import { execFileSync } from "node:child_process";
import { builtCommit, HEADERS, siteEnv } from "../scripts/build.mjs";
import { missingHeaders } from "../scripts/site-headers.mjs";
test("the built site says which commit it came from, the value the smoke test waits for", () => {
  let head = "";
  try { head = execFileSync("git", ["rev-parse", "--short=8", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { /* no commit yet */ }
  if (head) assert.equal(builtCommit(), head.slice(0, 8));
});
test("the built site asks for every header the smoke test looks for", () => {
  const sent = Object.fromEntries(HEADERS.split("\n").filter((l) => /^ .*: /.test(l)).map((l) => l.trim().split(/: (.*)/)));
  assert.deepEqual(missingHeaders(sent), []);
});
test("staging is built as staging, under the setting's new name or its old one", () => {
  assert.equal(siteEnv({ SITE_ENV: "staging" }), "staging");
  assert.equal(siteEnv({ SL_ENV: "staging" }), "staging");
  assert.equal(siteEnv({}), "production");
});
test("esc and safeUrl", () => { assert.equal(esc("<b>"), "&lt;b&gt;"); assert.equal(safeUrl("javascript:x"), ""); });
