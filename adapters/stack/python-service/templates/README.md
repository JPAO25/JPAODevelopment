# {{PROJECT}}

{{ONE_LINE_DESCRIPTION}}

A small HTTP JSON service on the Python standard library. It follows the project playbook; [`AGENTS.md`](AGENTS.md) has the rules, and [`docs/README.md`](docs/README.md) indexes the docs.

```sh
bash scripts/check.sh                 # every test and guard: the one check
PYTHONPATH=src python3 -m service     # serve locally on port 8000
```
