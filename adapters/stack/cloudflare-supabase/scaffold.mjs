#!/usr/bin/env node
// Scaffold a new project from this stack adapter's templates (the new-project skill's SKILL.md says when, this adapter's
// skills/new-project.md says how).
//
//   node scaffold.mjs <target-dir> --name "Acme" --domain acme.app --owner <github-owner> --bot acme-bot
//        [--data-path /data/index.json] [--timezone America/Chicago] [--playwright 1.65.2] [--description "One line."]
//
// Copies every file in files.json, fills in the {{PLACEHOLDERS}} it was given, and writes .playbook.json: the playbook
// version, the values used, and each file's mode and base hash, so scripts/playbook-drift.mjs can tell later what the
// project changed and what a newer playbook would change. Sync files also get a base copy in .playbook/base/. Placeholders it wasn't given stay as {{…}} to fill by hand.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { filesFor, loadPlaybook, renderFrom, saveBase, sha } from "./templates/scripts/playbook-drift.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const target = args[0] && !args[0].startsWith("--") ? resolve(args[0]) : null;
const name = opt("--name"), domain = opt("--domain"), owner = opt("--owner"), bot = opt("--bot");
if (!target || !name || !domain || !owner || !bot) {
  console.error('usage: node scaffold.mjs <target-dir> --name "Acme" --domain acme.app --owner <github-owner> --bot acme-bot [--profile lightweight|standard|advanced] [--data-path /data/index.json] [--timezone America/Chicago] [--description "…"]');
  process.exit(2);
}
if (existsSync(target) && readdirSync(target).length) { console.error(`${target} exists and isn't empty`); process.exit(1); }

const pb = loadPlaybook(HERE);
if (!pb.defaults?.profile || !pb.defaults?.adapters) { console.error(`${HERE}/adapter.json is missing or has no defaults.profile and defaults.adapters: every stack adapter names what a project records`); process.exit(1); }
const values = {
  PROJECT: name, DOMAIN: domain, OWNER: owner, BOT: bot, BOT_LOGIN: bot,
  PACKAGE: name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
  TODAY: new Date().toLocaleDateString("en-CA"), TIMEZONE: opt("--timezone", "America/Chicago"),
  DATA_PATH: opt("--data-path", "/data/index.json"), PLAYWRIGHT_VERSION: opt("--playwright", "1.65.2"),
  ...(opt("--description") ? { ONE_LINE_DESCRIPTION: opt("--description") } : {}),
};

const profile = opt("--profile", pb.defaults.profile);
if (!["lightweight", "standard", "advanced"].includes(profile)) { console.error(`--profile is lightweight, standard or advanced, not ${profile}`); process.exit(2); }
const files = filesFor(pb, profile);
const manifest = { playbook: pb.version, scaffolded: values.TODAY, profile, adapters: pb.defaults.adapters, values, exceptions: [], files: {} };
for (const f of files) {
  const text = renderFrom(pb, f, { ...values, PROFILE: profile }), p = join(target, f.dest);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, text);
  manifest.files[f.dest] = { src: f.src, mode: f.mode, base: sha(text) };
  if (f.mode === "sync") saveBase(target, f.dest, text);   // .playbook/base/: lets upgrades merge three ways
}
mkdirSync(join(target, "data"), { recursive: true });
writeFileSync(join(target, ".playbook.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(`Scaffolded ${name} (playbook ${pb.version}, ${profile} profile) in ${target}: ${files.length} files.`);
