# Security review: ADR-0004, checkable architecture (draft v2, commit `9ff176b`), round 2

## Verdict: go
All 13 round-1 findings are closed, both blocking ones included. The cuts (the weekly workflow, its issue, the Release input, costs, running the examples) removed more risk than any added control. Nothing new blocks. Two "should fix" findings each need a few words in the ADR before it's accepted: what counts as a ruleset match (SEC-R2-01), and where two steps sit in the job (SEC-R2-02). D1 and D3 each need one sentence put right.

What I ran: Semgrep 1.190.0, installed again in a scratch folder. What I read: draft v2 against v1, the resolution, the three stacks' `ci.yml`, `health.yml`, and two GitHub pages through a fetch tool that serves stored copies (dates given). I didn't call the host's API, so claims about its answers rest on its documentation.

## Round 1's findings
"Closed" means the design now answers it. Criteria named in the resolution still have to reach REQ-009 to REQ-011, which aren't written.

| Finding | State | Evidence |
|---|---|---|
| SEC-01 (blocking) | Closed | Rule 9 and §4: the guards are extended on three stacks, prebuilt packages only, in the SBOM, 66 packages stated, and who raises the pin. The tests are criteria |
| SEC-02 (blocking) | Closed | Rule 11: public or unknown visibility prints only "settings differ"; the file holds no value, name or cost. §5 is corrected. One leftover: SEC-R2-04 |
| SEC-03 | Closed | Rule 1: script, settings, rules and lockfile are control files on every stack; the version file is cut |
| SEC-04 | Closed | Rule 9: own file list, unread means failed, suppressions shown, both contact switches off. A different way to blind it: SEC-R2-02 |
| SEC-05 | Closed | The input and the tag line are cut. The gap on `main` is already planned: REQ-002, P-7 (untrusted expressions in `run:`) |
| SEC-06 | Closed | Rule 11 names the bypass list, workflow permissions, environments and collaborators; a plan without rulesets has its own state |
| SEC-07 | Closed | No issue to close and no new schedule. Declining the 14-day record is reasonable, but D1 then claims too much: SEC-R2-03 |
| SEC-08 | Closed | Rule 8 has each missing item; the rest are criteria |
| SEC-09 | Closed | No handler runs (rule 7, D3) |
| SEC-10 | Closed | Rule 10 checks the headers; D3's trigger is now "or". python-service is left out: SEC-R2-05 |
| SEC-11 | Closed | Rule 9: last step, no saved token. I now think "last" is the wrong half of my own advice: SEC-R2-02 |
| SEC-12 | Closed | Declining to fail on a placeholder is right: the page is filled in from the scaffold |
| SEC-13 | Closed | Rule 6 says it isn't a security boundary |

## A. Blocking issues
None.

## B. Should fix

### SEC-R2-01: The declared fields can match while `main` is unprotected (§2 rule 11). Criterion, plus a few words in the rule
Rule 11 compares "name, target, enforcement, and the rules in each". On GitHub, `target` is only `branch` or `tag`. Which branches a ruleset covers is a separate field, `conditions.ref_name`, with `include` and `exclude` lists ([REST: rules](https://docs.github.com/en/rest/repos/rules), copy of 2026-10-30). Add `refs/heads/main` to `exclude` and all four declared fields are unchanged, so the check reports a match. The same goes for a rule's settings (approvals needed, code-owner review, the required check's name) if "the rules" is read as rule types only.
**Fix:** the rule says "name, the branches or tags it covers, enforcement, and each rule with its settings".
**Test:** fixtures with `main` excluded, zero approvals, code-owner review off, and `check` no longer required each fail; a missing `conditions` field fails; a second page of rulesets is read (the list gives 30 at a time).

### SEC-R2-02: The project's own code runs before the analyzer, and can blind it (§2 rules 9 and 11; §4, "What the analyzer reads"). Criterion, plus a few words in the rule
"The last step" puts the analyzer after `npm run check` or `scripts/check.sh`, which runs the pull request's code in the same folder (each stack's `ci.yml`). **Reproduced:** `src/bot.mjs` holds an `eval(x)` and, when loaded, rewrites `tools/sast/rules.yml` on the runner. The scan alone: 1 finding, exit 1. After the test that loads that file: 0 findings, exit 0, the file listed as scanned, no error. "Unread means failed" doesn't catch it, and no control file changed in the diff. The comparison has the same exposure if it runs after the project's code; rule 11 gives it no place.
It's not blocking: the owner still reviews the change, and rule 9 doesn't claim to stop a determined author. It does undercut §4's row.
**Fix, with nothing added:** order the job as direct guards, comparison, analyzer, then the project's own check. The analyzer still has no secret or token. A bad package could then disturb the project's tests, but gains nothing it could keep, and rule 9 already covers how it gets in.
**Test:** `guard:workflows` fails a synced Check where either step comes after the project's check, or where the comparison's token is set outside its own step.

### SEC-R2-03: D1 says (a) "can't stop unseen", but half of it is a schedule (§13 D1; §9)
For a quiet project, (a) relies on Health, and Health runs on the host's hourly schedule (`health.yml`, `cron: "37 * * * *"`). GitHub turns schedules off in a public repository after 60 days without activity ([docs](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows), copy of 2026-11-23). That's the reason given against (b). The resolution calls it an existing gap; the owner isn't told.
**Fix:** D1 (a) says "the pull request step can't stop unseen; Health can, on a quiet public project". §9's quiet-project line says the same. The recommendation stands: (a) is still less to keep, and it holds fewer permissions.

## C. Nice to have
- **SEC-R2-04: Cut "as expected: yes or no" from `byHand`** (rule 11). In a public repository, "bypass list, as expected: no" announces the weakness SEC-02 was about, and the rule doesn't say what a "no" does. Record a date only when the setting was right; a wrong one is fixed. One field fewer.
- **SEC-R2-05: D3 says "the smoke test checks the headers instead"** of the scan. That's true on cloudflare-supabase only. python-service is a server and has no smoke test (its `adapter.json`: "no Health or Release"), so nothing checks its headers. Say so in D3; build nothing.
- **SEC-R2-06: A red check can't stop a merge once "Protect main" is what was weakened** (rule 11), because that ruleset is what makes the check required. Only an administrator can cause it, so it's a limit to state in §9: this detects, it doesn't block.
- **SEC-R2-07: Criteria for the build.** "Collaborators" in `byHand` should read "who and what can write", so deploy keys and installed apps count. `semgrep --version` contacts the vendor too: during my install and one bare `--version`, 4 connections to `semgrep.dev` were refused, so the guard reads the version from the lockfile, or sets the switch there as well.
- **SEC-R2-08: "Amends" leaves out ADR-0001 rule 3**, which says new scaffolds set every key. Rule 1 keeps `platformDrift` off in a new scaffold. The reason is sound; name it, and have the setup steps end with turning the key on, or the comparison never starts.

## Do D1 to D3 state the risks fairly?
- **D1:** nearly. Fix SEC-R2-03. (b)'s cost and (c)'s token are stated fairly.
- **D2:** yes. It gives the 67 packages and the 15 rules to write. "Contacts nobody" is true of a scan with both switches; the install still contacts the registry, as §6 says.
- **D3:** nearly. Fix SEC-R2-05. The reasons to leave each part out are sound.

## D. What's good and should stay
- No new workflow, schedule, secret or write permission. Every cut in D3.
- "Couldn't read" fails; unknown visibility is treated as public.
- The comparison's script and expected values are control files, so a pull request can't quietly redefine "matches".
- Turning a guard off always leaves an expiring exception.

## E. Claims in the design that are wrong against the code
| Claim (§) | What the code does | Evidence |
|---|---|---|
| (a) "can't stop unseen" (§13 D1) | Its Health half runs on the host's schedule | `health.yml`, `on: schedule` |
| "No token that can write anything" (§4) | No **new** one: Health's job already holds `issues: write`, and the comparison would run there | `health.yml`, `permissions` |
