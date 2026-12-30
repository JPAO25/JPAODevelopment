// The bot's own behaviour: a run stops on the kill switch before fetching, fails off the allowlist and on an empty
// run. The safety functions themselves are tested in tests/guard.test.mjs (the playbook's).
import test from "node:test";
import assert from "node:assert/strict";
import { realFetch, run } from "../src/bot.mjs";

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

test("a redirect off the allowlist is refused before it is requested, and one inside it is followed", async () => {
  const asked = [];
  const web = (to) => async (u) => { asked.push(u); return u === "https://api.example.org/a" ? new Response(null, { status: 302, headers: { location: to } }) : Response.json({ items: [] }); };
  await assert.rejects(realFetch("https://api.example.org/a", allow, web("https://evil.test/x")), /off the allowlist/);
  await assert.rejects(realFetch("https://evil.test/x", allow, web("/b")), /off the allowlist/);
  assert.deepEqual(asked, ["https://api.example.org/a"], "the refused address was never requested");
  assert.deepEqual((await realFetch("https://api.example.org/a", allow, web("https://x.feeds.example.net/b"))).chain, ["https://api.example.org/a", "https://x.feeds.example.net/b"]);
});
