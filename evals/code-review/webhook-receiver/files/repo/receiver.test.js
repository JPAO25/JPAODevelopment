import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { Readable } from "node:stream";
import { makeReceiver } from "./receiver.js";

function setup() {
  const paid = [], handled = new Set();
  const db = { wasHandled: async (id) => handled.has(id), recordHandled: async (id) => handled.add(id), markPaid: async (o) => paid.push(o) };
  const send = async (body, signature) => {
    const req = Object.assign(Readable.from([Buffer.from(body)]), { headers: { "webhook-id": "m1", "webhook-timestamp": "1800000000", "webhook-signature": signature } });
    let status; await makeReceiver({ secret: "s", db })(req, { writeHead(s) { status = s; return this; }, end() {} });
    return status;
  };
  return { paid, send };
}
const sign = (body, secret = "s") => createHmac("sha256", secret).update(body).digest("base64");
const BODY = JSON.stringify({ orderId: "o1", amount: 5 });

test("AC-1: a payment event marks its order as paid, once", async () => {
  const { paid, send } = setup();
  assert.equal(await send(BODY, sign(BODY)), 200);
  assert.equal(await send(BODY, sign(BODY)), 200);
  assert.deepEqual(paid, ["o1"]);
});
test("AC-2: a message signed with another secret changes nothing", async () => {
  const { paid, send } = setup();
  assert.equal(await send(BODY, sign(BODY, "other")), 400);
  assert.deepEqual(paid, []);
});
