# CI and deploys

| Workflow | File | Runs on | What it does | Can write |
|---|---|---|---|---|
| Check | `.github/workflows/ci.yml` | PRs ready for review, pushes to `main` | `bash scripts/check.sh`: the service's tests and the playbook's guards | Nothing |

Deploying is the host's job, from `main` after the check passes; the host and its secret store are named here when they're chosen (an ADR).
