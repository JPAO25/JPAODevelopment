# The delivery lifecycle: one path for every change

Every change, whether a page, a database function, a workflow or a doc, takes the same path. Nothing reaches production except through **Release**, which the owner presses. The one exception is the nightly data, which goes through its own gate (see `runbooks/untrusted-data-pipeline.md`).

```mermaid
flowchart LR
  idea["Idea or issue"] --> adr{"Hard to undo?"}
  adr -- yes --> rec["ADR + independent reviews<br/>owner accepts"]
  adr -- no --> branch
  rec --> branch["git switch -c kind/topic"]
  branch --> edit["Edit sources, tests, docs<br/>same PR"]
  edit --> build["Rebuild built files<br/>if sources changed"]
  build --> check["The check<br/>locally"]
  check -- fails --> edit
  check --> pr["Draft PR → ready<br/>CI Check runs once"]
  pr --> merge["Merge to main<br/>staging deploys"]
  merge --> manual["Manual steps on staging<br/>migration, function deploy<br/>prove + record in PR"]
  manual --> release["Owner: Release<br/>smoke staging, DB match,<br/>push production, tag"]
  release --> prod["Production deploys<br/>smoke + live-site check"]
  prod --> close["Close-out: delivery record,<br/>check by hand → Verified"]

  classDef you fill:#EEEDFE,stroke:#534AB7,color:#26215C
  classDef owner fill:#FAEEDA,stroke:#854F0B,color:#412402
  classDef dest fill:#F1EFE8,stroke:#5F5E5A,color:#2C2C2A
  class branch,edit,build,check,pr,manual you
  class rec,release owner
  class merge,prod dest
  class close you
```

## The stages

| # | Stage | Who | Done when | Guarded by |
|---|---|---|---|---|
| R | **Ready**: the work has acceptance criteria and their proof, one owner, a size within the caps, its dependencies named and a charter goal | Agent drafts, owner agrees | The Definition of Ready is met | `process/requirements-and-traceability.md` |
| 0 | **Decide** (only for big or hard-to-undo work) | Agent drafts, owner accepts | An ADR is accepted and every review condition has a resolution | `process/decisions-and-reviews.md` |
| 1 | **Branch** from the newest `main` | Agent or person | `kind/topic` exists | The "Protect main" ruleset: nobody pushes `main` directly |
| 2 | **Change** the sources, tests and docs together | Agent or person | Logic has tests, diagrams and the docs index are updated, a changelog line is added if anyone would notice, and the risk register is updated if the change is security-relevant | The PR template checklist, `docs.test`, `design.test`, `baseline.test` |
| 3 | **Build** | Agent | Built files match the sources | `build --check` in the check |
| 4 | **Check locally** | Agent | The check passes | You. CI is the backstop, not the first look |
| 5 | **Draft PR** | Agent | Opened as a draft from `main` (never stacked), reviewed by someone who didn't write it if it changes behaviour, security, data or a workflow, then marked ready. CI Check passes | CI stops early on a draft, and a newer commit cancels the older run. The **code-review** skill |
| 6 | **Merge** | Owner, or an agent with the owner's say-so | Merged into `main`. Staging builds automatically | Required status `check` |
| 7 | **Manual steps on staging** | Agent, right after the merge (the merge is the go-ahead) | Migration applied and proved, function deployed, recorded in the PR | the **apply-migration** skill |
| 8 | **Look at staging** | Owner | It looks right | Staging is behind Access, with its own database |
| 9 | **Production prerequisites** | Agent, when the owner says "I'm releasing" | The agent lists what production still needs; the owner says yes to that list and switches access on; production migrations are applied and proved, and functions are deployed | Release refuses while the two databases' schema fingerprints differ |
| 10 | **Release** | **Owner only** | The smoke test passed on that exact staging commit, the databases match, `production` is pushed by the bot, the tag and release page exist, and the changelog is stamped | `release.yml` guards: actor = owner, ref = `main`, the word `release` typed |
| 11 | **Verify production** | Automatic, plus the agent | The production smoke test passes, and the live addresses answer with the real page. The owner switches production access off | `smoke.yml` on every push to `production`, the live-site check (**production-incident**, step 0) |
| 12 | **Record** | Agent | The PR notes what was applied, and a status note is written if anything is left open or was decided | `communication.md` |
| 13 | **Close out** (for a decision's build step) | Agent writes, owner runs the check by hand | The ADR's implementation note and the delivery record are current. If the decision depends on an outside system, its checklist exists; it's Verified only when the owner reports it passed | the **close-out** skill |

## Kinds of change and their extra steps

| Change | Extra steps (beyond the path above) |
|---|---|
| **Page or UI** | Edit `src/` only, never the built file. Pure logic goes in `core.js` with a test. Follow the design system. If the change adds an outside host, change the CSP and say why in the PR |
| **Database** | The next numbered migration, safe to run twice. New `SECURITY DEFINER` functions are revoked from the public roles, or allowlisted on purpose. A replaced function keeps its **exact signature**, its body is copied verbatim and then changed, and its grants are restated. Add a behaviour test. Apply to staging after the merge, and to production before the Release once the owner says yes |
| **Server function** | Keep pure helpers in their own module for tests. New outbound hosts go on its allowlist. Deploy from `main`: to staging after the merge, to production once the owner says yes to it (the **apply-migration** skill; the stack adapter has the command) |
| **Workflow** | Start from `contents: read`. Grant writes per job. Pin actions to SHAs. Never give a PR job, or a push to another branch, a token that can push or a secret. Update `architecture/ci-cd.md` |
| **Data by hand** | Change only the data file, on the data branch, and let the gate publish it. Never commit data straight to `main` |
| **A new source for a scraper** | Open it by hand first. Register it, regenerate the allowlist, and treat the PR as a security decision |
| **A decision** | An ADR, linked from the docs it affects |

## Definition of done

- [ ] The check passes locally, and the PR's Check passes
- [ ] The PR links the requirement or ADR it serves, and each acceptance criterion it meets has its proof
- [ ] Tests cover the new logic. Any new guard test was mutated once and seen to fail
- [ ] Docs, diagrams, the docs index, the changelog line and the risk register are updated if they apply
- [ ] The PR's security checklist is answered
- [ ] An independent code review was done if the PR changes behaviour, security, data or a workflow; every finding fixed with a test or left with a reason
- [ ] Manual steps are done on staging and recorded in the PR
- [ ] After any live change, production was checked first
- [ ] For an ADR's build step: the close-out is done (implementation note, delivery record, the check by hand written or not needed)
- [ ] The tracker issue is updated or closed with its evidence, and any owner decision is in the decision log (`process/work-tracking.md`)
- [ ] For a project that states figures: the changelog line says whether a number changed, and any changed number is in the model register (`process/evidence-and-claims.md`)
- [ ] The owner has every decision listed under "Needs you" in the report's **What's left** block
