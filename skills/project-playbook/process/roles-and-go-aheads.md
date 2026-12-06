# Roles and go-aheads

## Who's who

| Role | Who | Can | Can't |
|---|---|---|---|
| **Owner** | The repository owner | Decide, merge, press Release, approve ADRs and wording visitors read, change live settings | (Nothing is withheld.) He's the only person who can run Release |
| **Agent** | A Claude session (or a contributor) | Branch, build, test, open draft PRs, write ADRs, reviews and docs, apply migrations **to staging after the merge**, read live systems | Push `main` or `production`, apply anything to production without the go-ahead, delete files without the go-ahead, change security posture on its own |
| **Bot** | `<project>-bot` GitHub App | Push `main` (rebuilt files, nightly data, changelog stamp) and `production` (Release, nightly data) | Anything else. Its key lives only in the `publish` environment, which only `main` may use |
| **Scheduled task** | The nightly Claude run | Push the data branch only, through a fetch guard | Push code, touch workflows, use connectors |
| **Reviewers** | Independent agent sessions (SRE, developer, database, security, UI/UX) | Give a verdict, "go, with conditions" | Build what they review |

## What counts as a go-ahead

| Action | Go-ahead |
|---|---|
| Apply a merged migration to **staging** | **The merge itself** |
| Redeploy a merged edge function to staging | The merge, with the owner's yes for production |
| Apply a migration to **production** | The owner saying he's releasing ("I'm releasing", "apply it") in the session |
| Anything on production at any other time | An explicit yes for that action |
| Change Cloudflare, DNS, Access or zone settings | An explicit yes, **and** a live-site check right after |
| Delete a file, a branch or data | An explicit yes. Report cleanup candidates instead |
| Make a function public, add a CDN host, add a workflow write permission | A security decision, stated in the PR, which the owner accepts by merging |
| Change text visitors read about privacy or counting | The owner approves the exact wording |
| An ADR's status | The owner |

## Decisions the agent never makes alone

- Anything that changes behaviour visitors see, beyond what was asked
- Security posture (who can call what, what's stored, which hosts are trusted)
- Cost (new paid services, plan changes, more CI minutes)
- An ADR's decision or status
- Removing anything

Put these under **Needs you**, with options and a recommendation.

## Asking

Ask in a paragraph of its own, naming the action and its target. Ask once, with the smallest set of things you need. If the owner is away, do the preparatory work, set out the decision, and stop. Never guess on something that can't be undone.
