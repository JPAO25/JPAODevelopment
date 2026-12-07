# Security testing and security acceptance criteria

Security is tested like any other behaviour: written down as acceptance criteria before building, checked by tests on every change, and attacked by someone who didn't build it.

## Security acceptance criteria

Every requirement that touches access, data, input, secrets, outside services or a workflow lists security criteria beside its others, each with its proof. Ask of every such feature:

| Question | A criterion looks like |
|---|---|
| Who may do this, and who may not? | "A visitor without a session can't call `export_events`: the guard test lists it as private" |
| What input does it take, and what's refused? | "Titles over 200 characters, or with control characters, are refused with code `bad_title`" |
| What's the most one caller can do in a minute, and a day? | "More than 30 calls a minute from one address gets 'too many requests'" |
| What does it store, for how long, and who can read it? | "Stores a salted hash of the address for 24 hours; no one can read it back" |
| What does it send outside, and to whom? | "Fetches only from the allowlisted hosts; anything else is refused and logged" |
| What happens when it fails? | "If the database is down the page shows the saved copy and says it may be out of date" |

## Kinds of test

| Kind | What it catches | When |
|---|---|---|
| **Guard tests** on the baseline | Access granted by default, unpinned CI steps, secrets in the repository | Every change (the check) |
| **Hostile-input tests** per control (baseline rule 26) | Injection, path tricks, Unicode tricks, oversized input | Every change; rerun when the control changes |
| **Behaviour tests** as an anonymous caller, rolled back | Grants and limits that don't hold in the real database | After each migration (the **apply-migration** skill) |
| **Dependency and secret scans** | Known-vulnerable packages, leaked credentials | Every change, and on a clock (`security/supply-chain.md`) |
| **Diff-only attack** of security changes | What the author didn't think of | Every pull request that changes a security control (the **independent-review** skill) |
| **Security review** against the baseline | Drift, new risks, expired acceptances | Before each busy season, and after any change to who can reach what |
| **Penetration test** by an outsider | What insiders stopped seeing | Before handling payments or sensitive personal data, then yearly |

## Enforced by

review: the requirement template has a security acceptance criteria section, and a requirement isn't Ready without it when it touches any of the areas above (`process/requirements-and-traceability.md`). The guard tests, hostile-input tests and behaviour tests run as listed; the diff-only review records its attack in the pull request.
