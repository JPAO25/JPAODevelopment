# REQ-011: The owner sees when platform settings change, and how delivery is going, from the record

**Status:** Open (computed from the evidence below, never set by hand)
**Owner:** the owner. **Charter goal:** the Definition of Success, items 1, 6 and 9. **Priority:** Must. **Release:** v4.0.0 ([ADR-0004](../adr/0004-checkable-architecture.md), §15)
**From:** [ADR-0004](../adr/0004-checkable-architecture.md), rules 11 to 14
**Depends on:** REQ-009 AC-1 and SEC-1 (how a guard arrives and is protected); the owner's answers to D1, D3 and D4

## Why

The branch and tag rules that protect a project can change with nobody noticing, and its delivery measures are typed by hand. The owner should learn both from the record. These criteria assume D1 (a), D3 (a) and D4 (a). If the owner picks D1 (b), AC-3 and AC-4 are redrafted, and the round-1 conditions of SRE-01 and SEC-07 become criteria as written.

## Acceptance criteria

One practice per criterion. Each new guard has a known-bad and a known-good fixture, and is broken once on purpose. Names of new test files are proposals; the guard IDs are fixed.

| ID | Criterion | Proof | Evidence |
|---|---|---|---|
| AC-1 | **A changed ruleset is found** (rule 11). Each of these fails: a missing ruleset, `main` added to a ruleset's exclusions, enforcement off, zero approvals, code-owner review off, and the check no longer required. An extra ruleset nobody declared only warns. Every page of the host's list is read. Each stack ships its own expected values, with its own rule on who tags. The message says the order: change the setting, merge the file, update the other branches | `guard:platform-drift` (`tests/platform-drift.test.mjs`, `tests/test_platform_drift.py`): stubbed answers, one per case, with a ruleset on the second page | #PRNUM: `platform-drift` tests, one case each, on shared stubbed answers |
| AC-2 | **"Couldn't read" is never "matches"** (rule 11). A refused call, a timeout, an empty list and an answer without the field that says which branches a ruleset covers each fail, with their own words. One failure followed by an answer passes. A plan with no rulesets is told apart from all of these: it fails until the project records an expiring exception and a risk, and is then reported as "not available", never as a match | `guard:platform-drift`: a stub per case | #PRNUM: `platform-drift` tests, the same cases, and a real slow server |
| AC-3 | **A failed comparison hides nothing and doesn't stop `main`** (rules 9 and 11). In the required job the comparison runs on every pull request that isn't a draft, docs-only ones included, and never on a push to `main`. It comes right after the analyzer, and before the playbook's direct guards and the project's own check (ADR-0004 §15, 2026-12-31). When it fails, those still run and report, and the job fails | `guard:workflows`, on every stack: a fixture with the step missing, in the wrong place, on a push, allowed to pass on failure, or with later steps that stop when it fails | #PRNUM: `workflows` and `platform-drift` tests, ten wrong versions of the step. Its place moved: right after the code scan, before the direct guards (ADR-0004 §15) |
| AC-4 | **In Health, a settings difference never hides an outage** (rule 11). Settings, `byHand` included, have their own issue, commented on only when the difference changes, and closed when it's gone. An hour that couldn't be read changes nothing in an open issue, unless a check by hand is newly due. The comparison has its own limit, its own "timed out" line, and room inside the job's limit | `guard:health-fails-loud`, with a stand-in for the host's program. Five hours (settings differ, the same, site down too, site back, all well) give two issues; the outage's opens in hour 3 and closes in hour 4, and an unchanged difference adds no comment | #PRNUM: `dated` tests, eleven hours with a stand-in, some of them unread, the five here among them |
| AC-5 | **What a token can't see is checked by hand, and the check goes out of date** (rule 11). The seeded `byHand` list names: default workflow permissions, whether workflows may approve pull requests, environment branch limits, who and what can write (people, deploy keys and apps), each ruleset's bypass list, and private reporting. An entry older than 92 days warns in the check, and fails in Health and at Release. A future or malformed date fails everywhere. **status-report** lists old entries on every stack. A bypass field the host doesn't return prints "not visible" | `guard:dated`: a fixture per date and place; `guard:platform-drift`; `review` of the seed and of **status-report** | #PRNUM: `dated` and `platform-drift` tests; the review |
| AC-6 | **It works on the real code host** (rule 11). On a throwaway repository, following the setup steps, whose last one turns `platformDrift` on after every ruleset exists ("Protect production" included): the check passes; with a ruleset changed the comparison fails while the tests still report; restored, it passes | By hand: a checklist in [verify-by-hand.md](../adr/verify-by-hand.md), written at build time | Not run yet: [checklist G](../adr/verify-by-hand.md#g-adr-0004-platform-settings-on-the-real-code-host) |
| AC-7 | **The full check's duration is reported and never fails** (rule 12). From 5 draft, 2 docs-only, 1 cancelled and 3 full runs, the figure is the median of the 3, with its count. It ships on cloudflare-supabase only | `guard:measures` (`tests/measures.test.mjs`): that fixture | #PRNUM: `measures` tests |
| AC-8 | **The runtime claim is true** (rule 12). `core/validation.md` and cloudflare-supabase's tech-stack page say the workflows pin the runtime, and no page says a version file does | `guard:wrong-claims`: the old text is absent | #PRNUM: `guard:wrong-claims`, W-15 |
| AC-9 | **The five delivery measures are computed from the record** (rule 13). Each matches an answer worked out by hand for: an incident undone without a release; undone now and fixed later; two incidents under one release (it failed once); closed then reopened; still open; an unlabelled Health issue; releases A, B, A, B (one rollback; the return to B is neither a rollback nor a new release in the frequency); and one fix merged an hour before each weekly release (lead time one hour: the bot's own commits are left out). Shares are of all trusted releases, rollbacks included. A release is live from its merge to production, not from its tag | `guard:measures`: one fixture for each case, with its working | #PRNUM: `measures` tests, each answer worked out beside it, and a real git history |
| AC-10 | **A measure never guesses** (rule 13). Each figure has its count, or "no data", or "couldn't read" (a refused call, a shallow clone, no tags fetched). Ignored tags are printed with the reason, and so is a move of production that no tag records. Rework prints its limit beside it. The standard's definitions replace the old ones with no net new line | `guard:measures`: a fixture per case; `review` of the standard's diff | #PRNUM: `measures` tests; the review |
| AC-11 | **One version is supported, and a project learns it's behind** (rule 14). `core/process/playbook-versions.md` says that the newest release is the supported one and that nothing is backported; with the rollback steps (REQ-009 AC-3), it gains no net new line. **status-report** says when a project is behind a release whose tag is more than 90 days old | `review` of the standard's diff and of **status-report**; `guard:upgrade` | #PRNUM: the review; `guard:upgrade` |

## Security acceptance criteria

| ID | Who may and may not | Input accepted and refused | Limits per caller | Data stored, how long, who reads it | Sent outside, to whom | When it fails | Proof | Evidence |
|---|---|---|---|---|---|---|---|---|
| SEC-1 | (Rules 11 and 13) The comparison and the measures use a read-only token (contents, issues, actions: read), given to their own step only. In Health, the job's existing token can also write issues, and nothing more. Nothing here can change a setting | A `byHand` entry with any field beyond the setting, the role and the date is refused, and so is a person's handle | One retry and a short time limit | `config/platform.json` holds rulesets, names and dates; never a value found wrong, a person or a cost | Only the code host. In a public repository, or when that can't be read, the log, the summary and Health's issue say of the host's answer only "settings differ", a warning about an extra ruleset included; the order to fix it may be added | Fails, with the same short text | `guard:platform-drift`: the same difference run as public, unknown and private, and bad `byHand` entries; `guard:workflows`: a token set on the whole job, or a permission to write added to Check, fails | #PRNUM: `platform-drift` tests. The measures run in no workflow, so they're given no workflow token |

## Out of scope

A weekly job and infrastructure as code (D1); unit cost, a runtime version file, and measures on agent-bot and python-service (D3); paging and an incident practice (ADR-0003).

## Ready to start (Definition of Ready)

- [x] Every criterion has its proof named
- [x] One owner
- [x] Split: the owner asked for all of ADR-0004 in v4.0.0, one pull request for each of its three parts. This is the third. Its first slice was AC-1, AC-2 and SEC-1, as a script, before any workflow used it
- [x] Dependencies: ADR-0004 accepted; REQ-009 AC-1 and SEC-1
- [x] An ADR
- [x] Security acceptance criteria filled in

## Trace

| Kind | Link |
|---|---|
| Decision | [ADR-0004](../adr/0004-checkable-architecture.md), rules 11 to 14 |
| Pull requests | #PRNUM |
| Tests | In each stack: `platform-drift`, `workflows`, `control-files`, `opt-in`; on cloudflare-supabase also `dated` and `measures`. [The review](../research/2026-12-31-adr-0004-part-3-review.md) |
| Depends on | REQ-009 |
