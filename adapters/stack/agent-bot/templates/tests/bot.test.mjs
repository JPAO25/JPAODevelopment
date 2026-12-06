// The bot's own rules (playbook: core/runbooks/untrusted-data-pipeline.md, security baseline rules 34-37).
import test from "node:test";
import assert from "node:assert/strict";
import { budget, chainAllowed, cleanItem, hostAllowed, killed } from "../src/guard.mjs";
import { run } from "../src/bot.mjs";

const allow = ["api.example.org", "*.feeds.example.net"];

test("only https on an allowlisted host is fetched", () => {
  assert.ok(hostAllowed("https://api.example.org/x", allow));
  assert.ok(hostAllowed("https://a.feeds.example.net/x", allow));
  for (const bad of ["http://api.example.org/x", "https://api.example.org.evil.test/x", "https://feeds.example.net.evil/x",
    "https://user:pw@api.example.org/x", "https://api.example.org:8443/x", "https://evil.test/?u=api.example.org", "not a url"])
    assert.ok(!hostAllowed(bad, allow), bad);
});

test("every hop of a redirect is checked, not only the ends", () => {
  assert.ok(chainAllowed(["https://api.example.org/a", "https://x.feeds.example.net/b"], allow));
  assert.ok(!chainAllowed(["https://api.example.org/a", "https://evil.test/b", "https://api.example.org/c"], allow));
  assert.ok(!chainAllowed([], allow));
});

test("the budget stops a run that fetches or reads too much", () => {
  const b = budget({ maxFetches: 2, maxBytes: 10 });
  b.fetch(); b.fetch();
  assert.throws(() => b.fetch(), /more than 2 fetches/);
  assert.throws(() => b.bytes(11), /more than 10 bytes/);
});

test("the kill switch stops a run before anything is fetched", async () => {
  assert.ok(killed({ enabled: false }));
  assert.ok(killed({ enabled: true }, { KILL_SWITCH: "on" }));
  let fetched = 0;
  const out = await run({ config: { enabled: false, budget: { maxFetches: 5, maxBytes: 1e6 } }, sources: { allowlist: allow, sources: [{ id: "a", url: "https://api.example.org/a" }] }, fetchJson: async () => { fetched++; return { chain: [], body: {} }; } });
  assert.equal(out.status, "stopped");
  assert.equal(fetched, 0);
});

test("untrusted items keep only known fields, within limits", () => {
  assert.deepEqual(cleanItem({ title: " Fair\u0007 ", url: "https://api.example.org/e/1", date: "2027-05-01", admin: true }), { title: "Fair", url: "https://api.example.org/e/1", date: "2027-05-01" });
  for (const bad of [null, { title: "x".repeat(201), url: "https://a.b/", date: "2027-01-01" }, { title: "x", url: "javascript:alert(1)", date: "2027-01-01" }, { title: "x", url: "https://a.b/", date: "May 1" }])
    assert.equal(cleanItem(bad), null);
});

test("a run that redirects off the allowlist fails, and an empty run fails", async () => {
  const config = { enabled: true, budget: { maxFetches: 5, maxBytes: 1e6 } }, sources = { allowlist: allow, sources: [{ id: "a", url: "https://api.example.org/a" }] };
  await assert.rejects(run({ config, sources, fetchJson: async (u) => ({ chain: [u, "https://evil.test/x"], body: { items: [] } }) }), /redirected off the allowlist/);
  await assert.rejects(run({ config, sources, fetchJson: async (u) => ({ chain: [u], body: { items: [{ title: "" }] } }) }), /empty run/);
  const ok = await run({ config, sources, fetchJson: async (u) => ({ chain: [u], body: { items: [{ title: "Fair", url: "https://api.example.org/e", date: "2027-05-01" }] } }) });
  assert.equal(ok.items.length, 1);
});
