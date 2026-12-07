// Output safety (security baseline rules 9 and 11).
import test from "node:test";
import assert from "node:assert/strict";
import { esc, safeUrl, jsonForHtml, cleanText, allowedFetch } from "../scripts/safety.mjs";

test("guard:html-escape: esc escapes every HTML-special character", () => {
  assert.equal(esc(`<a href="x" onclick='y'>&</a>`), "&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;");
  assert.equal(esc(null), "");
});

test("safeUrl lets through only plain http(s) links", () => {
  assert.equal(safeUrl(" https://example.com/a?b=1 "), "https://example.com/a?b=1");
  for (const bad of ["javascript:alert(1)", "data:text/html,x", "//evil.com", "https://a b", "ftp://x", "", null]) assert.equal(safeUrl(bad), "", String(bad));
});

test("jsonForHtml can't break out of a <script> element and reads back the same", () => {
  const v = { t: "</script><script>alert(1)</script>", amp: "a&b", ls: "x\u2028y\u2029z" };
  const s = jsonForHtml(v);
  assert.ok(!/[<>&\u2028\u2029]/.test(s));
  assert.deepEqual(JSON.parse(s), v);
});

test("cleanText leaves no line breaks that could start a new field", () => {
  assert.equal(cleanText("a\rSUMMARY:evil\nb\r\nc"), "a SUMMARY:evil b c");
});

test("guard:fetch-allowlist: allowedFetch: https, allowlisted hosts and their subdomains only", () => {
  const allow = ["example.org", "api.partner.com"];
  assert.ok(allowedFetch("https://example.org/x", allow));
  assert.ok(allowedFetch("https://www.example.org/x", allow));
  assert.ok(!allowedFetch("http://example.org/x", allow));
  assert.ok(!allowedFetch("https://example.org.evil.com/", allow));
  assert.ok(!allowedFetch("https://user:pw@example.org/", allow));
  assert.ok(!allowedFetch("https://partner.com/", allow));
  assert.ok(!allowedFetch("not a url", allow));
});
