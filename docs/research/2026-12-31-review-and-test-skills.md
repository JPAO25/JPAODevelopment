# Skill review: code-review, test-generation and project-playbook

2026-12-31. Trigger: changed skills (ADR-0002 step 7). **code-review** asks for a refactor in its own pull request, treats a feature that calls a model as High risk, and asks for property tests on a parser of untrusted input. **test-generation** writes those tests. **project-playbook** routes to the new standard, `core/engineering/ai-features.md`.

**Verdict: improve** for code-review and test-generation, and improved; **keep** for project-playbook. One assessor who took no part in the change read the three skills, their contracts and the standards they point to.

| Criterion | code-review | test-generation | project-playbook |
|---|---|---|---|
| Purposeful | 3 | 3 | 3 |
| Effective | 2 (F1) | 2 (F6) | 3 |
| Efficient | 3 | 3 | 3 |
| Secure and trusted | 3 | 3 | 3 |
| Scalable | 3 | 3 | 3 |
| Platform-agnostic | 3 | 3 | 3 |
| Composable | 3 | 3 | 3 |

## Findings

| # | Severity | Finding | Outcome |
|---|---|---|---|
| F1 | Blocking | The author withholds the pull request's text from the reviewer, yet the reviewer judges the eight answers in it | Fixed: the answers are handed over, as claims to check |
| F2 | Should fix | "No other user's data" in a prompt could be read as banning public text | The owner's wording stays; the standard now says what it covers: nothing the user who asks may not see |
| F3 | Should fix | An evaluation set that calls a paid model could end up in the check | Fixed: it's run on purpose, outside the check, with its own spending cap |
| F4 | Should fix | Nothing said who checks rights on stored text before it enters a prompt | Fixed: code does, for the user who asks |
| F5 | Should fix | The naming standard gave a feature "turned off for now" a kill switch, not a toggle with a date | Fixed |
| F6 | Should fix | Tests of pure logic had no place to record their mutation | Fixed in the skill's Output |
| F7 | Note | "A key in the repository fails the check" promised more than known formats | Reworded |
| F8 | Note | The pull request procedure said to group related changes, with no word on refactors | Fixed |
| F9 | Note | A changed prompt could pass as wording, with no review | Fixed: it's High |
| F10 | Note | Images in a model's answer can carry data out, like links | Fixed |
| F11 | Note | A line about quiet weeks in the configuration standard | Cut |
| F12 | Note | This report was missing | Written |

## Benchmark

One reading by the same assessor, not fresh sessions, so weak evidence. On the new case `evals/code-review/refactor-and-a-model-feature`, the previous skill leads to 5 of its 7 assertions and the new one to all 7.

## Left

No project has a feature that calls a model yet, so the eight points haven't met a real pull request.
