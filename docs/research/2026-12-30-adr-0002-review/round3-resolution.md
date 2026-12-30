# ADR-0002 review, round 3: resolution

**First, one recommendation now differs by kind of repository (SEC-01, D4).** For a project whose Release changes a live service or its data, it stays "(c) now, then (a)". For this playbook's own repository, it becomes "(a) now", with a 30-day acceptance. The reasons, and what stays exposed, are under "D4: why two answers". The security reviewer confirms it.

**Resolver:** a separate session on the strongest model, neither author nor reviewer (adr-review step 5), 2026-12-30.
**Input:** draft v3 ([draft-v3.md](draft-v3.md); only its relative links changed), [round2-resolution.md](round2-resolution.md) and the three round 3 reports. **Output:** the final draft, in place at [docs/adr/0002-agent-limits-in-code.md](../../adr/0002-agent-limits-in-code.md).

## Summary

9 rows: 1 finding still open, 6 new findings (2 blocking, 4 not) and 2 wrong claims. No round 3 report has a table of wrong claims. The two here are statements in draft v3 that the findings disprove, with IDs `<ROLE>-R3-E<n>`.

| Outcome | Count |
|---|---|
| Accepted | 8 |
| Rejected | 0 |
| Owner decision | 1 (SEC-01 → D4) |

**Length:** 4,005 words, against 3,914 for v3 (+91).

**Checked here.** *Read in public documentation:*
- the [projects page](https://code.claude.com/docs/en/claude-projects#decide-which-repositories-to-add): a thread can add a repository to itself, given the App and push access;
- the [connection methods](https://code.claude.com/docs/en/claude-code-on-the-web#github-authentication-options): a sent token reaches every repository it can access, and the App method also reaches any public one;
- the [GitHub proxy](https://code.claude.com/docs/en/cloud-environments#github-proxy): API requests work only for repositories attached to the session;
- GitHub's documentation source: a ruleset can require approval from someone other than the last person to push.

*Read in the code:* every file and line named below. *Not re-run:* the reviewers' trials. *Not tried:* anything on the live code host. *Not found in the pages read:* the rule that authors can't approve their own pull request. It is taken from general knowledge.

## Findings

| ID | Severity | Outcome | What changed, or the evidence | For the requirement |
|---|---|---|---|---|
| SEC-01 | Blocking (round 1) | **Owner decision: D4** | §13, D4: corrected by SEC-R3-01, and answered for two kinds of repository | As in round 2. Until the account works, the README row says "not protected" |
| SEC-R3-01 | Blocking | Accepted, one part changed | §13, D4: option (c) is now a cut-off, closed only by a refusal, and it stops all hosted sessions. §10 has the hand check. Confirmed in the projects and connection pages. **Changed part:** the reviewer's words applied (c) to this playbook too; see below. "Any token you sent" is added, from the reviewer's third point | By hand, from a thread on another repository and from a hosted session outside a project: adding the repository is refused. Repeat it when the platform's GitHub access changes |
| SEC-R3-02 | Should fix | Accepted | §2 rule 5, "The owner always has a way to merge" | The summary's words say the agent could have pressed the merge |
| SRE-R3-01 | Blocking | Accepted | §2 rule 5, same bullet; §9 (who pushes the settings file); §10's rollback hand check. Confirmed: `adapters/stack/agent-bot/skills/new-project.md:26` requires approval of the most recent push. The other two stacks do too (`cloudflare-supabase`, line 53; `python-service`, line 21) | By hand: the owner changes the settings file in the rollback, the agent's account pushes it, and it merges. The opt-in step leaves approval off where the agent uses the owner's account |
| SRE-R3-02 | Not blocking | Accepted | §10, last paragraph | The status report uses each check's own trigger, so a rollback isn't shown as past due after 90 days |
| DEV-R3-01 | Should fix | Accepted | §2 rule 5, "It blocks a merge". Confirmed: agent-bot's `docs.test.mjs:129-133` has no exemption for a synced workflow; the hosted stack's copy has one | On each stack, a project with the key on and the workflow named passes |
| DEV-R3-02 | Should fix | Accepted | §2 rule 5, exception 2. A clean merge brings in only what `main` already has | The job repeats the merge and compares, so a hand-made change in a merge fails. A lock file change on a commit that isn't the bot's fails |
| SEC-R3-E1 | Wrong claim: (c) is "closed now" | Accepted | As SEC-R3-01 | — |
| SRE-R3-E1 | Wrong claim: "no ruleset can ask for" that approval | Accepted | As SRE-R3-01. A ruleset can ask, and then nobody can give it | — |

**From the reports' notes, for the requirements:**
- The bot's commits are proved by a verified signature, not an author name (security).
- The agent's account pushes the commit that regenerates the bill of materials, not the owner (developer).
- Plan step 5 teaches the self-test to read the separate opt-in list; today it reads only `files` (`scripts/selftest.sh:57-63`, developer).

## D4: why two answers

| | A project with a live service | This playbook's repository |
|---|---|---|
| What Release changes | A live service and its data | Skill files and programs on a release page. `.github/workflows/release.yml` touches no database or hosting |
| What (c) stops | Hosted sessions on that project | The threads developing the playbook, including the one meant to build this ADR |
| Recommended | (c) now, then (a) | (a) now, with a 30-day acceptance |

- **The owner's rule covers production.** A steered agent on a live project could break it in one step, so only (c) keeps it there. On the playbook, an agent acting as the owner reaches no production directly.
- **What stays exposed.** Until the account works, an agent could merge or release a bad playbook version as the owner. Attestation wouldn't catch it, because the build is genuine. That version can carry changed guards and workflows, so it can reach production through a project's upgrade.
- **What limits it.** A release changes nothing in a project until that project upgrades. D4 asks the owner to read the changes first. That is an instruction, not a control.
- **The two answers affect each other.** The playbook's threads keep GitHub connected, and a thread can add other repositories. So each live project must be cut off by itself. If the refusal comes only when GitHub is disconnected, the playbook's threads stop too, and D4 says so.
- **Production connections are separate.** Rule 1 still applies to the playbook's threads: connectors are set for the whole account.

**Cuts to make room:** the practice-by-practice map to REQ-002 is only in [round2-resolution.md](round2-resolution.md#answers-to-req-002) now. The record job's cost is only in D2. Two costs left the ADR: a busy pull request can take 20 runs, and a newer run cancels the older one (still a case in round 2's table). Other cuts are wording. No rule, test, owner decision, "Enforced by" or left-over risk was removed.

## Changed passages for each blocking finding

Each reviewer confirms only these. The text is copied from the two drafts; only a relative link differs.

### SEC-R3-01 (security)

**§13, D4.** Before:

> | D4 | Where the agent can only act as your GitHub account, it may be able to merge or press Release as you, by mistake or steered by hostile text. What then? | (a) Give it its own account, and accept the gap as a High for 30 days until that works; until then you are as exposed as under (b) (b) Keep your account and renew that acceptance every 30 days. Nothing to set up. But only an instruction protects production, and your review of control files no longer separates you from the agent (c) Don't use those surfaces on a repository that can release. Closed now, but no project threads there | **(c) now, then (a)** once the new account passes its hand check there. Only (c) keeps your production rule from today. It pauses project threads on those repositories, this playbook's included. The account is untried in threads: if it fails, stay on (c) or choose (b). Record any acceptance, with its expiry, in the project's risk register; for this playbook, under "Known limits" in the [delivery record](../../adr/delivery-record.md) | |

After:

> | D4 | Where the agent can only act as your GitHub account, it may be able to merge or press Release as you, by mistake or steered by hostile text. What then? Choose for **(1)** a project whose Release changes a live service or its data, and **(2)** this playbook's repository | (a) Give it its own account. Until that works, accept the gap as a High risk for 30 days, as exposed as under (b) (b) Keep your account and renew that acceptance every 30 days. Nothing to set up. But only an instruction protects production, and your review of control files no longer separates you from the agent (c) Cut those surfaces off from the repository: remove it, and any token you sent, from the platform's GitHub access, or disconnect GitHub there. Closed once a thread that tries to add the repository is refused. But no hosted sessions there, in a project or not | **(1): (c) now, then (a)** once the new account passes its hand check. Only (c) keeps your production rule, from the day that refusal is seen. Agents then work there only from a machine with their own account. If that refusal needs GitHub disconnected, the playbook's threads stop too. **(2): (a) now.** Its Release publishes skill files and programs, with no production database or hosting. (c) would stop the threads developing it, including the one meant to build this ADR. **Left over:** a bad release reaches projects when they upgrade, guards and workflows included. Until the account works, read each release's changes before a project upgrades. If the account fails in threads, where it's untried, (1) stays on (c), and (2) needs a new choice. Record any acceptance, with its expiry, in the project's risk register; for this playbook, under "Known limits" in the [delivery record](../../adr/delivery-record.md) | |

**§10, hand checks.** Before: no such line. After:

> - Under D4 (c), a thread elsewhere is refused when it tries to add the repository.

**§4, the `.skill` row.** Before:

> | `.skill` files | A release asset | Release → owner's agent | A tampered file (ASI04) | Rule 10 (`guard:own-workflows`; hand check). **Left over:** a bad change merged to `main` still verifies |

After:

> | `.skill` files | A release asset | Release → owner's agent | A tampered file (ASI04) | Rule 10 (`guard:own-workflows`; hand check). **Left over:** a bad change merged to `main`, or a release pressed as the owner (D4), still verifies and reaches projects on upgrade |

### SRE-R3-01 (SRE)

**§2, rule 5.** Before:

> - **The owner always has a way to merge.** The agent's account opens an urgent fix, so the owner can approve it. GitHub allows no approval of a pull request opened as the owner, so no ruleset can ask for one there. The summary says "no separate approval", and the owner's merge is the only yes (D4). If the job breaks, the owner stops requiring it for a while; the status report says whether it's required.

After:

> - **The owner always has a way to merge.** The agent's account opens an urgent fix and pushes last, so the owner can approve it. If the owner did either, nobody can: the agent's account opens it again, or the owner stops requiring approval, merges, and requires it again. Where the agent uses the owner's account (D4), the ruleset doesn't require approval. The summary says "no separate approval": the merge is the only yes, and the agent could press it as the owner. If the job breaks, the owner stops requiring it for a while. The status report says whether each is required.

The words after "no separate approval" are SEC-R3-02's.

**§9.** Before:

> - **The agent can't update its own settings file.** The owner runs that part of an upgrade.

After:

> - **The agent can't update its own settings file.** The owner runs that part of an upgrade, and the agent's account pushes it (rule 5).

**§10, hand checks.** Before:

> - An empty record, and a claimed revert without the owner's approval, can't be merged. One rollback works with the check required.

After:

> - An empty record, and a claimed revert without the owner's approval, can't be merged. One rollback works, starting with the check required; the owner changes the settings file.
