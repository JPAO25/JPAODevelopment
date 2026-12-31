// The shared scaffold: each stack adapter's scaffold.mjs calls it with its own folder. Scaffolds a new project from that adapter's templates (the new-project skill's SKILL.md says when, this adapter's
// skills/new-project.md says how).
//
//   node scaffold.mjs <target-dir> --name "Acme" --domain acme.app --owner <github-owner> --bot acme-bot
//        [--ai claude|codex|generic] [--data-path /data/index.json] [--timezone America/Chicago] [--description "One line."]
//
// Copies every file in files.json, fills in the {{PLACEHOLDERS}} it was given, and writes .playbook.json: the playbook
// version, the values used, and each file's mode and base hash, so scripts/playbook-drift.mjs can tell later what the
// project changed and what a newer playbook would change. Sync files also get a base copy in .playbook/base/. Placeholders it wasn't given stay as {{…}} to fill by hand.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { filesFor, loadPlaybook, renderFrom, saveBase, sha } from "./templates/scripts/playbook-drift.mjs";

export function scaffold(adapterModuleUrl) {
const HERE = dirname(fileURLToPath(adapterModuleUrl));

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const target = args[0] && !args[0].startsWith("--") ? resolve(args[0]) : null;
const name = opt("--name"), domain = opt("--domain"), owner = opt("--owner"), bot = opt("--bot");
if (!target || !name || !domain || !owner || !bot) {
  console.error('usage: node scaffold.mjs <target-dir> --name "Acme" --domain acme.app --owner <github-owner> --bot acme-bot [--profile lightweight|standard|advanced] [--ai claude|codex|generic] [--adopt] [--data-path /data/index.json] [--timezone America/Chicago] [--description "…"]');
  process.exit(2);
}
// --adopt brings an existing repository onto the playbook (the existing-project-onboarding workflow): it never
// overwrites a file. A playbook file that's missing is written (sync files, and the seed files the guards need, marked
// "adopt" in files.json); one that already exists is recorded as the project's own, so drift shows it as "edited"
// against the template, which is the honest starting point. Other seed files are left for --apply to offer.
const adopt = args.includes("--adopt");
if (adopt) {
  if (!existsSync(target)) { console.error(`${target} doesn't exist: --adopt brings in an existing repository`); process.exit(1); }
  if (existsSync(join(target, ".playbook.json"))) { console.error(`${target} already has .playbook.json: use scripts/playbook-drift.mjs to upgrade it`); process.exit(1); }
} else if (existsSync(target) && readdirSync(target).length) { console.error(`${target} exists and isn't empty (to bring in an existing repository, add --adopt)`); process.exit(1); }

const pb = loadPlaybook(HERE);
if (!pb.defaults?.profile || !pb.defaults?.adapters) { console.error(`${HERE}/adapter.json is missing or has no defaults.profile and defaults.adapters: every stack adapter names what a project records`); process.exit(1); }
const values = {
  PROJECT: name, DOMAIN: domain, OWNER: owner, BOT: bot, BOT_LOGIN: bot,
  PACKAGE: name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
  TODAY: new Date().toLocaleDateString("en-CA"), TIMEZONE: opt("--timezone", "America/Chicago"),
  DATA_PATH: opt("--data-path", "/data/index.json"),
  ...(opt("--description") ? { ONE_LINE_DESCRIPTION: opt("--description") } : {}),
};

const profile = opt("--profile", pb.defaults.profile);
if (!["lightweight", "standard", "advanced"].includes(profile)) { console.error(`--profile is lightweight, standard or advanced, not ${profile}`); process.exit(2); }
const ai = opt("--ai", pb.defaults.adapters.ai);
if (!pb.ai.includes(ai)) { console.error(`--ai is ${pb.ai.join(", ")}, not ${ai}`); process.exit(2); }
// A new project sets every opt-in. An adopted one starts with each excused for 90 days, so it can take them on one by one.
const until = new Date(new Date(`${values.TODAY}T00:00:00Z`).getTime() + 89 * 86400000).toISOString().slice(0, 10);
const excused = Object.keys(pb.optIns).map((k, n) => ({ id: `EX-${n + 1}`, rule: `optIns.${k}`, owner, reason: "Adopting the playbook: not set up yet", expires: until }));
const manifest = { playbook: pb.version, scaffolded: values.TODAY, profile, adapters: { ...pb.defaults.adapters, ai }, values, exceptions: adopt ? excused : [], optIns: adopt ? {} : { ...pb.optIns }, files: {} };
const files = filesFor(pb, manifest);
// A year from today, for the first review of each technology. Only the seeded page uses it, so it isn't recorded.
const REVIEW_BY = new Date(new Date(`${values.TODAY}T00:00:00Z`).getTime() + 365 * 86400000).toISOString().slice(0, 10);
const written = [], kept = [], offered = [];
for (const f of files) {
  const text = renderFrom(pb, f, { ...values, REVIEW_BY, PROFILE: profile }), p = join(target, f.dest);
  if (adopt && existsSync(p)) kept.push(f.dest);                       // the project's own: never overwritten
  else if (adopt && f.mode === "seed" && !f.adopt) { offered.push(f.dest); continue; }
  else { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); written.push(f.dest); }
  manifest.files[f.dest] = { src: f.src, mode: f.mode, base: sha(text) };
  if (f.mode === "sync") saveBase(target, f.dest, text);   // .playbook/base/: lets upgrades merge three ways
}
if (!adopt) mkdirSync(join(target, "data"), { recursive: true });
writeFileSync(join(target, ".playbook.json"), JSON.stringify(manifest, null, 2) + "\n");
if (adopt) {
  console.log(`Adopted playbook ${pb.version} (${profile} profile) in ${target}: wrote ${written.length} file(s), kept ${kept.length} of the project's own, left ${offered.length} optional seed file(s) for --apply to offer.`);
  if (kept.length) console.log(`Kept as the project's (drift shows them as edited):\n  ${kept.join("\n  ")}`);
  console.log(`Every opt-in guard is off for 90 days (exceptions until ${until} in .playbook.json): set each key in optIns as the project is ready for it, and remove its exception.`);
  console.log("Next: run the tests; each failure is fixed, or recorded as an exception in .playbook.json with an owner and an expiry.");
} else console.log(`Scaffolded ${name} (playbook ${pb.version}, ${profile} profile) in ${target}: ${files.length} files.`);
}
