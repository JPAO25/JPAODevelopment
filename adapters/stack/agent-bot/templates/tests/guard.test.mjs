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
