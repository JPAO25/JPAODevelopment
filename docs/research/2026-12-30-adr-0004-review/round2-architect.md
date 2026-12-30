# Architecture review: ADR-0004, checkable architecture (draft v2, `9ff176b`, round 2)

## Verdict: go

All four blocking findings are closed, and no new one blocks. The revision mostly cuts: no weekly workflow, no version file, one owner for the parts of the code, six new guards instead of seven. What's left is four small text fixes and two criteria. This reviewer didn't write the draft or the resolution.

**ADR-0001's carried blocking ARCH-03 (context budgets): answered, and this role agrees to close it.** The two statuses fit with no added line. In a scratch copy of PR 70's branch (`66d8161`) I defined Rejected and Deprecated inside two existing lines of `decisions-and-reviews.md`. `validate.py` passed, `guard:budgets` included, with independent-review still at 300 of 300 (round 1's two added rows gave 302). The other skills at or near the limit measure as §1 says: adr-review 296, validate-acceptance 287. decompose-requirements is 221, so rule 2's new standard has 79 lines of room.

## Round-1 findings

| Finding | State | Evidence in draft v2 |
|---|---|---|
| ARCH-01 (blocking) | Closed | Rule 4 "with no line added"; §12's row covers rules 2 to 4; the scratch run above |
| ARCH-02 (blocking) | Closed | Rule 12 cuts the version file, so nothing is asked of a project's own workflows |
| ARCH-03 (blocking) | Closed | Rule 1: every guard's script, settings, rules and lockfile are control files on every stack; a new path only warns until its key is on. The list per stack is a criterion |
| ARCH-04 (blocking) | Closed | Rule 9 extends the dependency guards on all three stacks and says they don't read such a file today; `staticAnalysis` needs `dependencyGuard` |
| ARCH-05 | Closed | Rule 6: `config/architecture.json` is the only list of parts; source is every code file git tracks |
| ARCH-06 | Closed | `techStack` is its own key; `contractExamples` needs `openApi` |
| ARCH-07 | Closed | Unit cost cut (D3) |
| ARCH-08 | Closed | Rule 11: each stack ships its values and the setup steps point to them; "Protect production" named |
| ARCH-09 | Closed | Rule 13: the standard owns the definitions. See ARCH-R2-05 for the line count |
| ARCH-10 | Closed for rule 12 | "Amends" line and D5; `byHand` follows rule 12 as it stands. Two other accepted rules change too: ARCH-R2-01 |
| ARCH-11 | Closed | Rule 1, `guard:openapi` included |
| ARCH-12 | Closed | Rule 1 and §9: a retired key stays accepted until the next major release |
| ARCH-13 | Closed | Rule 5: platforms and runtimes seeded; an empty table fails |
| ARCH-14 | Closed | Rule 13: trusted tags only, on the one stack with a Release workflow |
| ARCH-15 | Closed | Every merge and cut taken; D3 leaves the last word to the owner |
| ARCH-16 | Closed | Rule 4: Deprecated keeps the same trace, and only a built ADR can become it |
| ARCH-17, 18, 19 | Closed | Rule 14 (the tag's date); rule 9 (the local check says so); §10 phase 4 |

## Findings carried by REQ-004

| Finding | Answered? |
|---|---|
| ARCH-03 (blocking) | **Yes** (above) |
| ARCH-07 | Yes: all fourteen rules end with a guard ID or `review` |
| ARCH-09 | By the rules, yes. The proof is still to come: §11 is empty and REQ-009 to REQ-011 don't exist. Check them for one practice per criterion before acceptance |
| ARCH-10, ARCH-11 | Yes: BP-23 is out of scope; the delivery measures are rule 13 |
| ARCH-12 | Yes: §9 covers all fourteen rules, and §6 the rollback |
| DEV-13 | Yes in substance: rule 12 never fails on a duration. Closing it is the developer's call |

**All eleven practices are still decided:** BP-02 (rule 2), BP-03 (3), BP-04 (4), BP-05 and BP-15 (6), BP-06 (5), BP-12 (12), BP-16 (7, 8), BP-17 (9, 10), BP-27 (11), BP-34 (13, 14). The parts not built are named in D3, except the one in ARCH-R2-03. Q-1 is D1.

## A. Blocking issues

None.

## B. Should fix

1. **ARCH-R2-01: two more accepted rules change, and "Amends" names only rule 12 (header, rule 1, §6).** ADR-0001 rule 3 says "new scaffolds set every key"; rule 1 leaves `platformDrift` out. ADR-0001 rule 13 says a playbook release is rolled back "by reverting its one pull request"; §6 says that isn't enough. §6 is right: with `layers` set, today's `optInProblems` returns `unknown key "layers"`, and removing the key with an exception passes both checks (run here). **Fix:** add rules 3 and 13 to "Amends" and to the dated row in ADR-0001 §15. These two don't depend on D5.
2. **ARCH-R2-02: the webhook standard has no reader (rule 8).** It's enforced by the security reviewer, but that role's skill, independent-review, is at 300 of 300 and can't load it. No rule names which skill does; rule 2 does for its own standard. ADR-0001 rule 15 says new standards are loaded by the skills that need them. **Fix:** name the loader. code-review has room (177 of 300), and so does security-assessment (179), which also suits rule 10's SSDF map. For design reviews, reword an existing line of independent-review's Security row to point to the standard.
3. **ARCH-R2-03: the check's duration is dropped on two stacks for a reason that doesn't apply (rules 12, 13, D3).** Rule 12 puts it in the measures script, which ships only on cloudflare-supabase. D3's reason is "nothing there records a deploy", but all three stacks run Check on the code host, which records its duration. **Fix:** keep the cut, and say in rule 12 and D3 that BP-12's duration is reported on that one stack only. No script for the others until one asks.
4. **ARCH-R2-04: the plan waits for a decision that isn't written (§10).** "ADR-0002's build … goes first", but no ADR-0002 exists on `main` or PR 70's branch. ADR-0001 rule 15 makes each release depend on Release A only, and REQ-004 allows any order. **Fix:** cut it to "whichever of ADR-0002 and this one builds second rebases".

## C. Criteria for REQ-009 to REQ-011

5. **ARCH-R2-05 (criterion): edits to existing standards replace lines, and three places here add text.** ADR-0001 rule 15 requires it. `scaling-and-measurement.md` has four delivery rows and rule 13 needs five; `playbook-versions.md` gains the rollback steps (§6) and the support rule (14). `guard:budgets` won't notice, because their skills have room (status-report 257, consistency-sweep 250, new-project 243). **Test:** the build pull request shows no net new line in either file.
6. **ARCH-R2-06 (criterion): "no new … issue" needs one more word (rule 11).** Health opens its existing `health` issue when a step fails, and comments on it every hour (`health.yml`, last step), so a settings difference will do the same. That's acceptable, and it covers quiet projects. **Fix:** say "Health's own issue reports it". **Test:** in a public repository that issue holds only "settings differ".

## D. What's good and should stay

- D1 (a), D3 (a), D4 (a) and D5 (a). Each is the option with the least to keep.
- One file for the parts of the code, with the overview checked against it.
- "Couldn't read" fails; unread by the analyzer fails; an unknown schema word fails.
- `platformDrift` off in a new scaffold: the exception is right, it only needs recording (ARCH-R2-01).
- Rule 1 as the single place that says how a guard arrives, is protected and is retired.

## E. Claims in the ADR that are wrong against the code

None found in the changed text. §1's budget figures, its "Protect production" claim and rule 9's statement about the dependency guards hold. Checked in this session: `validate.py` and the opt-in functions, in scratch copies. Not run: the full selftest, the analyzer, or anything against a real code host.
