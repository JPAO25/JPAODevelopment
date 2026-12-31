# {{PROJECT}}

{{ONE_LINE_DESCRIPTION}}

## Building and testing

Node 20 or later (the workflows use 22), no dependencies to install.

```sh
npm run build    # src/ → index.html
npm run check    # data, every test, built files fresh (what CI runs)
npm run site     # index.html → dist/ (SITE_ENV=staging for staging)
```

Rules for every change: [`AGENTS.md`](AGENTS.md). Docs: [`docs/README.md`](docs/README.md). Versions: [`CHANGELOG.md`](CHANGELOG.md). This project follows the project playbook; its version and drift record is `.playbook.json`.
