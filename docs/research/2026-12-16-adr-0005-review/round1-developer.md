# Developer review of ADR-0005, round 1

Reviewed the proposal on `origin/main` at `4c149db`.

## Verdict — go, with conditions

Keep one engine and existing profile IDs. Two gaps need design decisions before implementation. They concern existing risk signals and ownership of shared files.

## A. Blocking issues

**DEV-01 — Preserve existing risk signals (§2 rules 2–3, 8).** The assessment's rule list (`docs/research/2026-12-16-project-independent-initialization.md:36`) leaves a second agent without privileged access ambiguous. The current policy explicitly calls for reassessment on a second agent and identifies multi-agent builds, figures people act on and security tooling as Advanced cases (`core/process/adoption-profiles.md:11,19`, `profiles/advanced.json:6–10`).

**Condition.** Include these cases in the versioned decision table. In AC-4 and AC-12, test each signal alone and when added later. Expect an explained Advanced recommendation and a promotion preview requiring approval where applicable.

**DEV-02 — Resolve shared destinations before writing (§2 rules 4, 6, 8).** Two providers can claim the same sync file, for example `AGENTS.md` in `adapters/stack/agent-bot/files.json:5–7` and `adapters/stack/python-service/files.json:5–7`. The current drift engine indexes by destination. An occupied new path is reported but omitted from the pending list, allowing the version to advance (`adapters/stack/cloudflare-supabase/templates/scripts/playbook-drift.mjs:80,98–100,109,149–155`).

**Condition.** Assign each destination one explicit owner or approved composition. Preserve conflicting files, keep unresolved required paths pending and block upgrade completion and readiness. In AC-7, AC-9 and AC-13, reverse provider order and test a pre-existing custom file. Require identical plans, unchanged bytes and a pending conflict until resolution.

## B. Should fix

**DEV-03 — Define local proof (§2 rules 1, 7).** Lightweight requires CI parity and owner-merged changes (`profiles/lightweight.json:27–36`). In AC-3 and AC-11, specify what local evidence satisfies owner review and when hosted checks are inapplicable. Test a confirmed local-only project separately from a hosted project with denied access.

## C. Nice to have

None.

## D. What should stay

Separate installation from release. The current workflow requires a production check (`workflows/new-project-initialization.json:80–89`). Retain stored profile IDs for existing records (`schemas/project.schema.json:25–31`).

## E. Claims checked against the code

No incorrect current-behaviour claim found. All three stack launchers require five arguments including domain and bot and invoke a stack check (`adapters/stack/{agent-bot,cloudflare-supabase,python-service}/new-project.sh:7–15`).
