# Skill review: new-project, with the agent's limits

2026-12-30. Trigger: a changed skill (ADR-0002 step 5). The skill now has the owner choose the AI adapter, scaffolds with it, and turns the agent's limits on before the work starts.

**Verdict: improve**, and improved. One assessor who took no part in the change read the skill, its contract, the three stack pages and the three AI adapter pages. They packaged the skill, scaffolded with each AI adapter from the unpacked files, and ran each project's check: all passed.

| Criterion | Score (0–3) | Why |
|---|---|---|
| Purposeful | 3 | One route per situation |
| Effective | 2 | It promised a probe where there is none (F1, F2) |
| Efficient | 3 | Two sentences and one step added |
| Secure and trusted | 2 | Honest about its limits, but a probe could pass with the limits off (F1) |
| Scalable | 2 | It didn't say that adopting a repository brings no limits at first (F4) |
| Platform-agnostic | 3 | Any platform, with a generic fallback |
| Composable | 2 | The contract left out the new input (F3) |

## Findings

| # | Severity | Finding | Outcome |
|---|---|---|---|
| F1 | Should fix | Codex's probes pass when the project isn't trusted, so its limits aren't loaded | Fixed: a third probe, in a new session, that must ask |
| F2 | Should fix | The step asked for a probe in hosted environments that have none | Fixed: elsewhere, the limits are reported as untried |
| F3 | Should fix | The contract didn't list the AI platform as an input | Fixed |
| F4 | Should fix | With `--adopt` no limits arrive until the opt-in is set; the stack pages didn't say so | Fixed on the three pages |
| F5 | Note | In Codex's sandbox `.git` is read-only, so a commit asks | Added to its page |
| F6 | Note | The bot's dry run needs its sources' hosts, which the limits don't allow | Added to the stack's page |
| F7 | Note | The limits came last, after steps that already ran without them | Moved to step 3, with a new session |
| F8, F9 | Note | An ambiguous "each adapter's"; "only the hosts" where another host asks | Reworded |
| F10 | Note | An older line on the Cloudflare page about `CODEOWNERS` | Fixed |
| F11 | Note | No outcome case | Added: `evals/new-project/limits-for-the-owners-agent`. Written after the change, from the assessor's question |

## Benchmark

One reading by the same assessor, backed by scaffolds, not fresh sessions. "Start a scheduled bot project; I use Codex": with the previous text the project records another platform and gets no limits; with the new text it gets Codex's files. The new outcome case hasn't been run in fresh sessions.

## Left

No live session of either platform ran. The owner's hand checks F10 to F16 in [verify-by-hand.md](../adr/verify-by-hand.md) do that. Installed copies of **new-project** are replaced with the v4.0.0 one.
