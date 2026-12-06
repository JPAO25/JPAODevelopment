# Development

- **The check:** `npm run check` runs every test, the bot's and the playbook's guards. Run it before every push.
- **A new source:** assess the supplier first (security baseline rule 34), add its host to `allowlist` and the source to `sources` in `config/sources.json`, and add a test with a recorded response.
- **A new field:** extend `cleanItem` in `src/guard.mjs` with its type and limits, and a hostile-input test.
- **A dry run:** `node src/bot.mjs --env staging --dry-run` fetches and reports without writing `data/`.
- **After adding a package, a CI step or a CDN file:** `node scripts/sbom.mjs`, then commit `sbom.cdx.json`.
