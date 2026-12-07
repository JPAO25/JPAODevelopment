# adr-review with Codex

How the **adr-review** skill's sessions and model tiers map onto Codex.

## Models

| Playbook tier | With Codex | Used for |
|---|---|---|
| Strongest | The most capable reasoning model the account offers, at high reasoning effort | The resolver, always; every reviewer of a high-impact ADR |
| Lighter | A smaller model from the same family, at medium effort | Reviewers of a standard ADR |

Write the exact model names in `AGENTS.md` `## This project` ("ADR resolver: …; ADR reviewers: …"). Record the model each session ran on in the review folder's README.

## Separate sessions

Each reviewer and the resolver is its own non-interactive run, started from the ADR's branch and given only its prompt file. That keeps each one blind to the coordinator's conversation:

```sh
codex exec --model <reviewer-model> "$(cat prompts/round1-security.txt)"
codex exec --model <resolver-model> "$(cat prompts/round1-resolver.txt)"
```

The prompts follow the **adr-review** skill's steps 4–6. Reports and resolutions pass between runs only as files in `docs/research/<date>-adr-NNNN-review/`. Keep approvals on, as `README.md` says: the sessions write only inside the review folder, the ADR and `docs/requirements/`.
