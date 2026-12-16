# ADR-0005 security review, round 2

**Verdict — go for the revised design.** All four [round 1 findings](round1-security.md) are resolved in the [clarifications](design-clarification.md) and their corresponding [planned tests](round1-resolution.md).

| ID | Design verdict | Reason |
|---|---|---|
| SEC-01 | Resolved | §§2 and 5 bind protected single-use consent to the exact plan and independently validate exceptions and proof. |
| SEC-02 | Resolved | §3 separates trusted guards from approved, isolated project commands and requires pinned CI steps and read-only, secret-free PR jobs. |
| SEC-03 | Resolved | §7 requires supplier approval before contact, restricts HTTPS destinations, refuses redirects and redacts credentials. |
| SEC-04 | Resolved | §3 requires independent bundle verification before use and checks normalized paths without following links at each access. |

Implementation and live evidence remain outstanding. Owner decisions D1–D4 remain open.
