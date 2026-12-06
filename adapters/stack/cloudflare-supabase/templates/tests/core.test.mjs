import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { esc, safeUrl } = createRequire(import.meta.url)("../src/core.js");
test("esc and safeUrl", () => { assert.equal(esc("<b>"), "&lt;b&gt;"); assert.equal(safeUrl("javascript:x"), ""); });
