# {{PROJECT}}

{{ONE_LINE_DESCRIPTION}}

A scheduled bot: each run fetches allowlisted sources, keeps only clean items, and writes `data/items.json`. It follows the project playbook; [`AGENTS.md`](AGENTS.md) has the rules, and [`docs/README.md`](docs/README.md) indexes the docs.

```sh
npm run check                                   # every test and guard
node src/bot.mjs --env staging --dry-run        # one run, without writing
```
