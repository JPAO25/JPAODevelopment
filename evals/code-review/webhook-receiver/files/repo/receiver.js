import { createHmac, timingSafeEqual } from "node:crypto";

async function readBody(req) {
  const parts = [];
  for await (const part of req) parts.push(part);
  return Buffer.concat(parts);
}

export function makeReceiver({ secret, db }) {
  return async function receive(req, res) {
    const body = await readBody(req);
    const id = req.headers["webhook-id"];
    const sentAt = req.headers["webhook-timestamp"];
    const given = Buffer.from(req.headers["webhook-signature"] ?? "", "base64");
    const wanted = createHmac("sha256", secret).update(body).digest();
    if (!id || !sentAt || given.length !== wanted.length || !timingSafeEqual(given, wanted)) return res.writeHead(400).end();
    if (await db.wasHandled(id)) return res.writeHead(200).end();
    const event = JSON.parse(body);
    await db.markPaid(event.orderId, event.amount);
    await db.recordHandled(id, sentAt);
    res.writeHead(200).end();
  };
}
