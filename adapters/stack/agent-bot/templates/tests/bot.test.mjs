// The bot's own behaviour: a run stops on the kill switch before fetching, fails off the allowlist and on an empty
// run. The safety functions themselves are tested in tests/guard.test.mjs (the playbook's).
import test from "node:test";
import assert from "node:assert/strict";
import { run } from "../src/bot.mjs";

const allow = ["api.example.org", "*.feeds.example.net"];

test("the kill switch stops a run before anything is fetched", async () => {
  let fetched = 0;
  const out = await run({ config: { enabled: false, budget: { maxFetches: 5, maxBytes: 1e6 } }, sources: { allowlist: allow, sources: [{ id: "a", url: "https://api.example.org/a" }] }, fetchJson: async () => { fetched++; return { chain: [], body: {} }; } });
  assert.equal(out.status, "stopped");
  assert.equal(fetched, 0);
});

test("a run that redirects off the allowlist fails, and an empty run fails", async () => {
  const config = { enabled: true, budget: { maxFetches: 5, maxBytes: 1e6 } }, sources = { allowlist: allow, sources: [{ id: "a", url: "https://api.example.org/a" }] };
  await assert.rejects(run({ config, sources, fetchJson: async (u) => ({ chain: [u, "https://evil.test/x"], body: { items: [] } }) }), /redirected off the allowlist/);
  await assert.rejects(run({ config, sources, fetchJson: async (u) => ({ chain: [u], body: { items: [{ title: "" }] } }) }), /empty run/);
  const ok = await run({ config, sources, fetchJson: async (u) => ({ chain: [u], body: { items: [{ title: "Fair", url: "https://api.example.org/e", date: "2027-05-01" }] } }) });
  assert.equal(ok.items.length, 1);
});
