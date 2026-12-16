# UI/UX review of ADR-0005 (origin/main, 4c149db)

## Verdict — go, with conditions

The offline start and separate installation and release results address real owner needs. Two gaps block sign-off on the CLI and agent experience. This reviews the proposed interaction only. No visual interface or working initializer exists to test.

## A. Blocking issues

**UX-01 — The approval step needs a usable path without a terminal.** ADR §2 rule 5 and §7 promise scoped approval without an interactive terminal. The assessment offers “correct a fact” and pairs `init --dry-run` with `init`, but leaves the handoff unspecified (`docs/research/2026-12-16-project-independent-initialization.md:47,62,83`). AC-8 tests refusal only alongside preview parity. An agent needs to distinguish a correction from permission to apply.

**Condition** Define how both entry points identify the reviewed plan, accept a correction, show the revised diff and request explicit approval for that target and scope. Missing approval ends with the pending decision and next step. Test the payment-example conflict through both paths with redirected input and colour off. Silence, a correction and stale approval must each leave files and host unchanged. Fresh local approval must apply only that local diff.

**UX-02 — Offline owners cannot follow the rollback advice.** ADR §6 directs them to revert an initialization PR. The first fixture is an empty directory with no network or PR (`docs/requirements/REQ-005-project-independent-initialization.md:16,28`). Checklist D combines interruption and rollback without requiring this case (`docs/adr/verify-by-hand.md:171,175`).

**Condition** Preview an undo procedure for a directory without history. After interruption, show completed and pending paths, the safe next action and any edits requiring manual review. Test offline with no commit, a user edit to a generated file and an unrelated file. Following the report must preserve both and require explicit approval for deletion (`core/process/roles-and-go-aheads.md:22`).

## B. Should fix

**UX-03 — Distinguish the profile from action authority.** ADR §2 rules 2 and 5 use “tier” alongside profile names. Existing tiers describe actions (`core/process/roles-and-go-aheads.md:27–36`). Label the recommended and selected profiles separately from each action's T0–T3 approval requirement. Check both previews for a Foundation project requesting a T3 host change.

## C. Nice to have

No additional requests.

## D. Keep

Keep the explicit blocked release beside successful local installation, with a next action for each gap (assessment lines 64–71). Keep the plain-text and structured equivalents in §7.

## E. Claims checked against the implementation

No contrary claim found. The stack and profile precede the workflow and live release completes it (`workflows/new-project-initialization.json:6–9,80–89`). All three current `adapters/stack/*/new-project.sh` launchers require domain and bot arguments (lines 4–10).
