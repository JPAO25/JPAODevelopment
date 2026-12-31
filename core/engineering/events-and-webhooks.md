# Events and webhooks

An event says that something happened. A webhook delivers one to an address outside the system. Both are contracts (`engineering/api-design.md`), and both arrive over a network that repeats, reorders and loses things, from senders anyone can pretend to be.

## Events

1. **Delivery is at least once.** Every event has a stable, opaque ID that is the same on each retry. A receiver ignores an ID it has already handled from that sender, and records the ID and the event's effect together, so a crash between the two can't lose or double one.
2. **Order isn't promised.** An event carries the time it happened. A receiver that depends on order compares that time, or reads the current state from its source.
3. **Each event names its type, its time, its schema and its version.** It changes by addition; a change a receiver must adapt to is a new version sent beside the old, until a stated end date.
4. **An event holds the least it can.** IDs and what changed, with no secret and no personal data the receiver doesn't need. It's described, with a true example, in the interface document.

## Webhooks: receiving

5. **https only, and signed.** One fixed algorithm, a keyed hash of at least 256 bits, covers the event's ID, the timestamp and the raw body, joined by a separator that the first two can't contain. The receiver never takes the algorithm from the message.
6. **Refuse before reading.** In this order:
   1. cap the body's size while it's being read, whatever length the message claims;
   2. refuse a missing or malformed ID, timestamp or signature;
   3. refuse a timestamp more than five minutes from now, either way;
   4. compute the signature over the raw bytes and compare it in constant time;
   5. only then parse the body, validate it against the event's schema, and check whether the ID was handled.
7. **Keep handled IDs, each with its endpoint,** for at least twice the time tolerance, and for as long as the sender may send the event again, whichever is longer. One sender's ID never blocks another's.
8. **Answer fast.** Store the event and its ID in one transaction, answer success, and do the work afterwards. The work is tried again until it's done, and takes effect once. A refusal says only that it was refused, never which check failed. Limit each caller (baseline rule 4), and log refusals without the body, the signature or the secret.

**When an outside provider sets the format**, verify it exactly as the provider documents, with its own library where there is one. Take the ID from what the signature covers. Record what this section asks for and the format lacks (a timestamp, a signed ID) as a risk, with what makes up for it, such as reading the event back from the provider before acting on it.

## Webhooks: sending

9. **A customer's address is untrusted.** It can't be on baseline rule 9's list in advance, so this is that rule's one exception. It needs an ADR, and the checks here take the list's place. Check the network address actually connected to, not only the name, and on every attempt, because a name can point somewhere else a second later. Use https only. Refuse any address that isn't publicly routable (internal, loopback, link-local, private, shared or reserved), in every notation. Follow no redirect that hasn't passed the same check.
10. **Retries are bounded**: growing gaps with some randomness, a stated last attempt, and a time limit on each. Each retry keeps its ID and is signed afresh with a new timestamp. After the last one, the event is kept where the owner can see it and send it again until a stated date, and an endpoint that keeps failing is switched off and its owner told.

## Secrets

11. **Random, 24 to 64 bytes, one per endpoint** and per environment, kept under baseline rule 6 and shown once.
12. **Rotation overlaps, a leak doesn't.** In a planned rotation the sender signs with both secrets for a stated period, and the receiver accepts either. A leaked secret stops being accepted at once, even if deliveries fail until the new one is in place.

## Hostile cases a receiver's tests must refuse

| Case | Expected |
|---|---|
| No signature, an empty one, one of the wrong length, or one made with another endpoint's secret | Refused |
| One byte of the body, the ID or the timestamp changed after signing | Refused |
| The message names a weaker algorithm, or none | Refused |
| A valid signature with a timestamp six minutes old, or six minutes ahead | Refused |
| The same message twice, one after the other and at the same moment | One effect; the second is answered as a success |
| A handled message sent again just inside the time tolerance | No second effect |
| Another endpoint's sender uses an ID that this one also uses | Both take effect |
| A crash after the answer and before the work | The work is still done, once |
| A body over the cap, with a true length, a false one, and none | Refused before it's all read |
| A secret that was revoked, during a rotation and after it | Refused |
| A validly signed body that isn't well formed, or doesn't fit the schema | Refused, with no effect |

And for a sender: an address that is internal, a name that resolves to one, a name that changes after the check, and a redirect to one are each refused with no connection made.

## Enforced by

review: the security reviewer checks a design against these rules, and the first part that sends or receives a webhook ships the hostile cases above as tests (baseline rule 26). No stack adapter ships one today.
