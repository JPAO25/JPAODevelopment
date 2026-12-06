# CI and runs

| Workflow | File | Runs on | What it does | Can write |
|---|---|---|---|---|
| Check | `.github/workflows/ci.yml` | PRs ready for review, pushes to `main` | `npm run check`: the bot's tests and the playbook's guards | Nothing |
| Run | `.github/workflows/run.yml` | By hand, or a dependable clock through the API | One run of the bot for an environment | Nothing (publishing is the data gate's job) |
