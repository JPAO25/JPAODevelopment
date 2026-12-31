// The bot's safety guards (playbook: core/runbooks/untrusted-data-pipeline.md, security baseline rules 9, 16 and 37):
// the functions in src/guard.mjs that every run goes through. This file is the playbook's (sync); the bot's own
// behaviour is tested in tests/bot.test.mjs, which the project owns.
import test from "node:test";
import assert from "node:assert/strict";
import { budget, chainAllowed, cleanItem, hostAllowed, killed } from "../src/guard.mjs";

const allow = ["api.example.org", "*.feeds.example.net"];

test("guard:fetch-allowlist: only https on an allowlisted host is fetched, and every redirect hop is checked", () => {
  assert.ok(hostAllowed("https://api.example.org/x", allow));
  assert.ok(hostAllowed("https://a.feeds.example.net/x", allow));
  for (const bad of ["http://api.example.org/x", "https://api.example.org.evil.test/x", "https://feeds.example.net.evil/x",
    "https://user:pw@api.example.org/x", "https://api.example.org:8443/x", "https://evil.test/?u=api.example.org", "not a url"])
    assert.ok(!hostAllowed(bad, allow), bad);
  assert.ok(chainAllowed(["https://api.example.org/a", "https://x.feeds.example.net/b"], allow));
  assert.ok(!chainAllowed(["https://api.example.org/a", "https://evil.test/b", "https://api.example.org/c"], allow));
  assert.ok(!chainAllowed([], allow));
});

test("guard:fetch-budget: the budget stops a run that fetches or reads too much", () => {
  const b = budget({ maxFetches: 2, maxBytes: 10 });
  b.fetch(); b.fetch();
  assert.throws(() => b.fetch(), /more than 2 fetches/);
  assert.throws(() => b.bytes(11), /more than 10 bytes/);
});

test("guard:kill-switch: the kill switch reads off from the config or the environment", () => {
  assert.ok(killed({ enabled: false }));
  assert.ok(killed({ enabled: true }, { KILL_SWITCH: "on" }));
  assert.ok(!killed({ enabled: true }, {}));
});

test("guard:untrusted-items: untrusted items keep only known fields, within limits", () => {
  assert.deepEqual(cleanItem({ title: " Fair\u0007 ", url: "https://api.example.org/e/1", date: "2027-05-01", admin: true }), { title: "Fair", url: "https://api.example.org/e/1", date: "2027-05-01" });
  for (const bad of [null, { title: "x".repeat(201), url: "https://a.b/", date: "2027-01-01" }, { title: "x", url: "javascript:alert(1)", date: "2027-01-01" }, { title: "x", url: "https://a.b/", date: "May 1" }])
    assert.equal(cleanItem(bad), null);
});

// A property test (playbook: core/validation.md): made-up items, hostile ones included. The seed is fixed, so a failure
// repeats; change SEED to try others.
test("guard:untrusted-items: whatever arrives, an item is refused or clean, and nothing crashes", { timeout: 10000 }, () => {
  const SEED = Number(process.env.SEED ?? 1);
  let s = SEED;
  const below = (n) => Math.floor(((s = (s * 48271) % 2147483647) / 2147483647) * n);
  const pick = (list) => list[below(list.length)];
  const PARTS = ["a", "é", "\u0000", "\u0007", "\n", " ", "\ud800", "\u202e", "<script>", "javascript:", "https://", "http://", "a.example", "/", "@", ":", "2027-01-01", "x".repeat(150)];
  const text = () => Array.from({ length: below(6) }, () => pick(PARTS)).join("");
  const value = () => pick([text, text, () => `https://a.example/${text()}`, () => "2027-05-01", () => null, () => 7, () => [], () => ({ toString: null })])();
  let kept = 0;
  for (let n = 0; n < 5000; n++) {
    const raw = pick([() => ({ title: value(), url: pick([value, () => "https://a.example/1"])(), date: pick([value, () => "2027-05-01"])(), admin: true, ["__proto__"]: value() }), value])();
    const at = `SEED=${SEED}, case ${n}: ${JSON.stringify(raw)}`;
    let item;
    try { item = cleanItem(raw); } catch (e) { assert.fail(`${at} crashed: ${e.message}`); }
    if (item === null) continue;
    kept++;
    assert.deepEqual(Object.keys(item), ["title", "url", "date"], at);
    assert.ok(item.title && item.title.length <= 200 && !/[\u0000-\u001f\u007f]/.test(item.title), at);
    assert.ok(new URL(item.url).protocol === "https:" && /^\d{4}-\d{2}-\d{2}$/.test(item.date), at);
  }
  assert.ok(kept > 100, `only ${kept} items were kept: the test proves little`);
});
