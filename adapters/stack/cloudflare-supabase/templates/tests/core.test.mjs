import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { esc, safeUrl } = createRequire(import.meta.url)("../src/core.js");
import { execFileSync } from "node:child_process";
import { builtCommit, siteEnv } from "../scripts/build.mjs";
test("the built site says which commit it came from, the value the smoke test waits for", () => {
  let head = "";
  try { head = execFileSync("git", ["rev-parse", "--short=8", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { /* no commit yet */ }
  if (head) assert.equal(builtCommit(), head.slice(0, 8));
});
test("staging is built as staging, under the setting's new name or its old one", () => {
  assert.equal(siteEnv({ SITE_ENV: "staging" }), "staging");
  assert.equal(siteEnv({ SL_ENV: "staging" }), "staging");
  assert.equal(siteEnv({}), "production");
});
test("esc and safeUrl", () => { assert.equal(esc("<b>"), "&lt;b&gt;"); assert.equal(safeUrl("javascript:x"), ""); });
