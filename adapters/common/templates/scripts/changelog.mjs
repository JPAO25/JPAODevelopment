#!/usr/bin/env node
// CHANGELOG.md for Releases (release.yml). A version is a Release to the production site, numbered with semantic
// versioning, major.minor.patch: the owner picks the bump when starting Release (patch for fixes, minor for
// something new, major for a change people must adapt to, such as new addresses).
//
//   node scripts/changelog.mjs tag <patch|minor|major> [existing tags...] the next version tag
//   node scripts/changelog.mjs notes <file>                               the Unreleased lines in a file
//   node scripts/changelog.mjs stamp <tag> <date> <commit> <released file> move what shipped into a section
//
// "stamp" edits CHANGELOG.md on main. It moves only the Unreleased lines that the released commit's own
// CHANGELOG.md had, so a line merged after the released commit stays under Unreleased for the next one.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// The next version after the highest vX.Y.Z tag (other tags are ignored); v1.0.0 when there is none.
export function nextVersion(bump, existing = []) {
  if (!["patch", "minor", "major"].includes(bump)) throw new Error(`bump must be patch, minor or major: ${bump}`);
  const vs = existing.map((t) => /^v(\d+)\.(\d+)\.(\d+)$/.exec(t)).filter(Boolean).map((m) => m.slice(1).map(Number));
  if (!vs.length) return "v1.0.0";
  const [a, b, c] = vs.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]).at(-1);
  return bump === "major" ? `v${a + 1}.0.0` : bump === "minor" ? `v${a}.${b + 1}.0` : `v${a}.${b}.${c + 1}`;
}

// The Unreleased section's bullet lines, in order.
export function unreleased(md) {
  const lines = md.split("\n"), out = [];
  const start = lines.findIndex((l) => /^## Unreleased\s*$/.test(l));
  if (start < 0) return out;
  for (const l of lines.slice(start + 1)) {
    if (/^## /.test(l)) break;
    if (/^- /.test(l)) out.push(l);
  }
  return out;
}

export function stamp(md, { tag, date, commit, released }) {
  const lines = md.split("\n");
  const start = lines.findIndex((l) => /^## Unreleased\s*$/.test(l));
  if (start < 0) throw new Error("CHANGELOG.md has no ## Unreleased section");
  let end = lines.findIndex((l, i) => i > start && /^## /.test(l));
  if (end < 0) end = lines.length;
  const shipped = new Set(released), section = lines.slice(start + 1, end);
  const moved = section.filter((l) => /^- /.test(l) && shipped.has(l));
  const kept = section.filter((l) => !(/^- /.test(l) && shipped.has(l)));
  const keptBody = kept.join("\n").trim();
  const [y, m, d] = date.split("-").map(Number);
  const when = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const head = [`## ${tag}`, "", `Released ${when} (main \`${commit.slice(0, 7)}\`).`, ""];
  const body = moved.length ? moved : ["- No listed changes (a re-release or a rollback)."];
  const out = [...lines.slice(0, start), "## Unreleased", "", ...(keptBody ? [keptBody, ""] : []), ...head, ...body, "", ...lines.slice(end)];
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, ...a] = process.argv.slice(2);
  if (cmd === "tag") console.log(nextVersion(a[0], a.slice(1)));
  else if (cmd === "notes") console.log(unreleased(readFileSync(a[0], "utf8")).join("\n"));
  else if (cmd === "stamp") {
    const [tag, date, commit, releasedFile] = a;
    const md = readFileSync("CHANGELOG.md", "utf8");
    writeFileSync("CHANGELOG.md", stamp(md, { tag, date, commit, released: unreleased(readFileSync(releasedFile, "utf8")) }));
  } else { console.error("usage: changelog.mjs tag|notes|stamp ..."); process.exit(2); }
}
