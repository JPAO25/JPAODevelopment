#!/usr/bin/env node
// guard:pr-record (playbook: ADR-0002 rule 5; waits for optIns.prRecord). Shows how a pull request was reviewed, against
// what it changes. .github/workflows/pr-record.yml runs it, on the base's copy when there is one.
//
// It never blocks a merge: it writes one summary, a warning when something is missing, and ends well. The pull request's
// text is the author's claim, and anyone's: it's read as data, and never printed. When it can't read what it needs it says
// "Not checked", never "recorded".
//
// The summary opens with one line:
//   No review needed                      only ordinary docs changed
//   Review recorded                       a requirement, ADR or risk ID; a "Code review" section that names the reviewed
//                                         commit and the reviewers (two where the paths say high); a reason for each removed test
//   Review owed                           an urgent fix: a revert that matches what it undoes, or a fix that names its incident
//   The owner's approval is the review    a dependency-update bot's own update, and nothing else
//   Review missing                        anything else, with what to add
//   Not checked                           it couldn't read what it needs
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const RULES_FILE = "config/pr-record.json";
const SCRIPT = "scripts/pr-record.mjs";
const WORKFLOW = ".github/workflows/pr-record.yml", BILL = "sbom.cdx.json";
// GitHub's own accounts: the dependency bot, and the one that signs what the site itself commits.
const BOT = 49699333, SITE = 19864447;
const SIZE = 400;

// "x/" is a folder, and also a link of that name.
const inList = (list, f) => list.some((p) => (p.endsWith("/") ? f.startsWith(p) || f === p.slice(0, -1) : f === p));
// What an agent reads as instructions is no ordinary document, wherever it sits; nor is a page's script or its built file.
const NAMES = "(?:claude|gemini|agents|skill|conventions|copilot-instructions)(?:\\.\\w+)?\\.md$";
const PROMPT = new RegExp(`(?:^|/)${NAMES}|(?:^|/)\\.(?:cursor|windsurf|clinerules|github/(?:instructions|prompts))|(?:^|/)prompts?/|(?:^|[/_-])prompts?\\.(?:md|txt|ya?ml|json)$`, "i"), PAGE = new RegExp(`^docs/(?:.*/)?${NAMES}`);
const instructs = { test: (f) => PROMPT.test(f) && !PAGE.test(f) };   // docs/agents.md is a page about agents
const DOCS = /^[^/]+\.md$|(?:^|\/)(?:README|CHANGELOG)\.md$|^docs\/.*\.(?:md|txt|png|jpe?g|gif|webp|svg|pdf|mmd)$|^LICENSE$|^\.github\/ISSUE_TEMPLATE\/|^\.github\/pull_request_template\.md$/;
// High in any project, whatever its own lists say: packages at any depth, and what else decides what CI runs.
const LOCK = /(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|uv\.lock|poetry\.lock|Pipfile\.lock|Cargo\.lock|go\.sum)$/;
const PACKAGES = /(?:^|\/)(?:package\.json|\.npmrc|\.yarnrc\.yml|pyproject\.toml|requirements[\w.-]*\.(?:txt|in)|Pipfile|Cargo\.toml|go\.mod|setup\.(?:py|cfg)|uv\.toml|\.pnpmfile\.cjs|pnpm-workspace\.yaml|bunfig\.toml|\.gitmodules|(?:Docker|Container)file[\w.-]*)$/;
const RUNS = /^\.github\/(?:workflows|actions)(?:\/|$)|(?:^|\/)action\.ya?ml$|^\.github\/dependabot\.ya?ml$|(?:^|\/)\.gitattributes$|^scripts\/sbom\.\w+$/;
// A name from the repository, shown as data.
const code = (s) => { const t = [...s.replace(/[`\p{C}\u2028\u2029]/gu, "?")]; return `\`${t.slice(0, 120).join("")}${t.length > 120 ? "…" : ""}\``; };
const some = (list) => list.slice(0, 10).map(code).join(", ") + (list.length > 10 ? ` and ${list.length - 10} more` : "");

// ── The pull request's text ─────────────────────────────────────────────────────────────────────────────
// Its lines, without comments and code blocks: what a reader of the page takes as said. A table row reads as "label: value".
export function said(body) {
  let fence = "", hidden = false;
  const out = [];
  for (const raw of String(body ?? "").replace(/`[^`\n]+`/g, (c) => c.split("<!--").join("<! --").split("-->").join("-- >")).split(/\r?\n/)) {
    let l = raw;
    const f = hidden ? null : /^ {0,3}(`{3,}|~{3,})/.exec(l)?.[1];
    if (fence) { if (f && f[0] === fence[0] && f.length >= fence.length) fence = ""; continue; }
    if (f) { fence = f; continue; }
    let shown = "";
    while (l) {
      const at = l.indexOf(hidden ? "-->" : "<!--");
      if (!hidden) shown += at < 0 ? l : l.slice(0, at);
      if (at < 0) break;
      l = l.slice(at + (hidden ? 3 : 4)); hidden = !hidden;
    }
    shown = shown.slice(0, 2000);
    out.push(/^\s*\|.*\|\s*$/.test(shown) ? shown.trim().slice(1, -1).trim().replace(/\s*\|\s*/, ": ") : shown);
  }
  return out;
}
// What follows "<label>:", bold or not, in a list or not: one entry for each such line, { at: its line, v, label }.
const MARKS = "[\\s>*_+-]*(?:\\d+[.)]\\s+)?[*_`]*";
const entries = (lines, label) => {
  const want = new RegExp(`^${MARKS}(${label})[*_\`]*\\s*:[*_\\s]*(.*)$`, "i");
  return lines.flatMap((l, at) => { const m = want.exec(l); return m ? [{ at, v: m[2].trim(), label: m[1] }] : []; });
};
const field = (lines, label) => entries(lines, label).map((e) => e.v).filter(Boolean).join(" ");
// The first line with words after line "at", past empty ones: where a value goes when nothing follows its label.
const below = (lines, at) => { for (let i = at + 1; i < lines.length; i++) if (lines[i].trim()) return /^ {0,3}#/.test(lines[i]) ? -1 : i; return -1; };
const indent = (l) => /^\s*/.exec(l)[0].length, item = (l) => /^\s*(?:[-*+]|\d+[.)])\s/.test(l);
// The lines under the "Code review" heading, up to the next heading of its level or above.
function reviewSection(lines) {
  const at = lines.findIndex((l) => /^ {0,3}#{1,6}[ \t]+[^\p{L}]{0,10}code review\b/iu.test(l));
  if (at < 0) return null;
  const level = /#+/.exec(lines[at])[0].length, rest = lines.slice(at + 1);
  const end = rest.findIndex((l) => { const h = /^ {0,3}(#{1,6})[ \t]/.exec(l); return h && h[1].length <= level; });
  return end < 0 ? rest : rest.slice(0, end);
}
// Reviewers are counted by their lines: "Reviewer 1: …" is one person at most, whatever it goes on to say. Only a line that
// starts "Reviewers:" can name more, and only as plain names, or each with a bracket. In doubt it's one: a record that looks
// short is asked for again, one that looks complete is not.
const END = "(?![\\p{L}\\p{N}])";
const NOBODY = new RegExp(`^[^\\p{L}\\p{N}@]*(?:$|(?:no|none|nobody|not|n/?a|tbd|tba|todo|to|still|later|soon|asked|asking|needs?|same as|me|myself|self|the author|author|looked for|what|role|focus|verdict|name)${END})`, "iu");
const NOT_DONE = new RegExp(`(?:^|[(,;:.–—]\\s*|\\s-\\s+)(?:not (?:yet|reviewed|needed|required|done|started|available|assigned)|pending|requested|optional|skipped|in progress|unavailable|unassigned|waiting|awaiting|tbd|tba|todo|to come|only for|only if|only one needed)${END}|(?:hasn|haven)['’]?t${END}|(?:did not|didn['’]?t|won['’]?t|can['’]?t)\\s+(?:yet\\s+)?(?:review|look|read|run|start)${END}|not yet|is enough|never ran|^\\S+(?:\\s\\S+)? will (?:be|do|review|look|follow|read)${END}| to (?:assign|pick|confirm|follow|be named)${END}|^<|\\{\\{`, "iu");
const nobody = (t) => NOBODY.test(t) || NOT_DONE.test(t);
const NUMBERS = { two: 2, three: 3, four: 4 }, ROLE = /^(?:correctness|security|performance|accessibility|tests?|design|architecture|docs?|code|access|data|quality|independent|separate|fresh|session|round|also|then|the|found|all)$/i;
export function reviewers(text) {
  const t = text.replace(/\[([^\]]*)\]\([^()]*\)/g, "$1").replace(/(^|[\s,;])\d+[.)]\s+/g, "$1").replace(/[*_`]/g, "").replace(/^both\s+/i, "").trim();
  if (nobody(t)) return 0;
  const n = /^([1-9]|two|three|four)\s*(?:$|[(,:]|(?:independent\s+|separate\s+)*reviewers?\b)/i.exec(t)?.[1].toLowerCase();
  if (n) return NUMBERS[n] ?? Number(n);
  const at = t.split(/[\s,;&+/]+|\band\b/).filter(Boolean);
  if (at.length > 1 && at.every((x) => /^@[\w-]+$/.test(x))) return new Set(at.map((x) => x.toLowerCase())).size;
  const parts = t.split(/(?:[,;&+/]|\band\b)(?![^()]*\))/i).map((x) => x.trim()).filter(Boolean);
  const names = parts.every((x) => /^[^()]+\([^()]+\)$/.test(x)) || parts.map((x) => x.replace(/\([^()]*\)/g, "").trim()).every((x) => /^[@\p{L}]/u.test(x) && x.split(/\s+/).length <= 3 && x.split(/\s+/).every((w) => /^@?[\p{Lu}\p{Lo}]|^\d[\d.]*$/u.test(w) && !(w.length > 1 && /^\p{Lu}+$/u.test(w)) && !ROLE.test(w)));
  return names ? new Set(parts.map((x) => x.toLowerCase())).size : 1;
}
// A line of a list that is about the review, not about who did it.
const NOTE = /^(?:reviewer|depth|findings?|verdict|size|testing|tests|risk|urgent|reviewed|commits?|round|result|notes?)\b[^:]{0,30}:|^\d+\s/i;
// { count, unfinished: a line that names someone reads as not done yet }
function reviewersIn(section) {
  const role = "(?:\\s*\\([^)]*\\))?", said = (list) => list.filter((v) => v && nobody(v)).some((v) => /^[@\p{L}]/u.test(v) && !NOBODY.test(v));
  // "Reviewer 1" is one person, however often the line comes back. Where there are such lines, only they count.
  const lines = entries(section, `reviewers?\\s*#?\\d+${role}|reviewer${role}`).filter((e) => e.v), byNumber = new Map();
  for (const { v, label } of lines) if (!nobody(v)) { const who = `${/\([^)]*\)/.exec(label)?.[0] ?? ""} ${v}`.toLowerCase(), n = /\d+/.exec(label)?.[0] ?? who; if (!byNumber.has(n)) byNumber.set(n, who); }
  if (lines.length) return { count: new Set(byNumber.values()).size, unfinished: said(lines.map((e) => e.v)) };
  // Else the one "Reviewers:" that names most: a second round repeats the first one's.
  const counts = entries(section, `reviewers${role}|reviewed by`).map(({ at, v }) => {
    if (v) return reviewers(v);
    const first = below(section, at);
    if (first < 0 || (item(section[at]) && !(item(section[first]) && indent(section[first]) > indent(section[at])))) return 0;
    const bare = (l) => l.replace(new RegExp(`^${MARKS}`), "").trim(), named = new Set();
    if (!item(section[first])) return NOTE.test(bare(section[first])) ? 0 : reviewers(section[first]);
    // One person for each item of the list, not for what's set further in.
    for (let i = first; i < section.length && (item(section[i]) || indent(section[i]) > indent(section[first])); i++) {
      const t = bare(section[i]);
      if (item(section[i]) && indent(section[i]) === indent(section[first]) && !NOTE.test(t) && /^[@\p{Lu}\p{Lo}]|^\p{L}+$/u.test(t) && !nobody(t)) named.add(t.toLowerCase());
    }
    return named.size;
  });
  return { count: Math.max(0, ...counts), unfinished: said(entries(section, `reviewers${role}|reviewed by`).map((e) => e.v)) };
}

// ── What changed ────────────────────────────────────────────────────────────────────────────────────────
// Git in the checkout, with no shell. The pull request's own text never reaches an argument.
const told = new Map();
export function repository(root) {
  // Once told, git's attributes come from the base: a pull request's own could hide its lines, or call a conflict clean.
  const from = [], ask = (args) => execFileSync("git", ["-c", "core.quotePath=false", ...from, ...args], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28, timeout: 30000, stdio: ["ignore", "pipe", "ignore"] });
  // What git says about whole commit IDs never changes, so it's asked once.
  const run = (...args) => {
    if (!args.some((a) => /[0-9a-f]{40}/.test(a)) || args.some((a) => /HEAD/.test(a))) return ask(args);
    const key = JSON.stringify([from, args]);
    if (!told.has(key)) told.set(key, ask(args));
    return told.get(key);
  };
  const ok = (...args) => { try { run(...args); return true; } catch (e) { if (e.status === 1) return false; throw e; } };
  const show = (ref, f) => { try { return run("show", `${ref}:${f}`); } catch (e) { if (e.status === 128) return null; throw e; } };
  const list = (text) => text.split("\n").filter(Boolean);
  // Both sides of a move count: --no-renames. [{ status, file }]
  const changes = (a, b) => { const p = run("diff", "--name-status", "--no-renames", "-z", a, b).split("\0"); const out = []; for (let i = 0; i + 1 < p.length; i += 2) out.push({ status: p[i], file: p[i + 1] }); return out; };
  return { run, ok, show, list, changes, attributes: (ref) => { from[0] = `--attr-source=${ref}`; } };
}

// The tests a file holds, by name, in the two languages the playbook's stacks use.
const testFile = (f) => /(^|\/)test_[^/]+\.py$|(^|\/)[^/]+[._-]test\.\w+$/.test(f);
const testNames = (text) => [...(text ?? "").matchAll(/^[ \t]*(?:(?:test|it|describe)(?:\.\w+)?\(\s*(["'`])(.+?)\1|(?:async\s+)?def\s+(test_\w+))/gm)].map((m) => m[2] ?? m[3]);
// The names that are there fewer times than before, over all the changed files, so a moved test isn't gone. A file with no
// name to read counts by its own.
function removedTests(git, base, head, changed) {
  const files = changed.filter((c) => testFile(c.file)), left = new Map(), out = [];
  for (const c of files) if (c.status !== "D") for (const n of testNames(git.show(head, c.file))) left.set(n, (left.get(n) ?? 0) + 1);
  for (const { status, file } of files.filter((c) => c.status !== "A")) {
    const had = testNames(git.show(base, file)), gone = had.filter((n) => { const k = left.get(n) ?? 0; if (k) left.set(n, k - 1); return !k; });
    if (status === "D" && (gone.length || !had.length)) out.push(file); else out.push(...gone);
  }
  return [...new Set(out)];
}
// Does a line give a reason for this name? It holds the whole name and one more word. A name in plain words has to be
// quoted, or be what the line starts with, before a colon or a dash.
function explained(lines, name) {
  const plain = !/[_/]/.test(name);
  return lines.some((l) => {
    for (let i = l.indexOf(name); i >= 0; i = l.indexOf(name, i + 1)) {
      const before = l.slice(0, i), after = l.slice(i + name.length);
      if (/[\p{L}\p{N}_]$/u.test(before) || /^[\p{L}\p{N}_]/u.test(after) || !/[\p{L}\p{N}]{2,}/u.test(before + after)) continue;
      if (!plain || (/["'`*]$/.test(before) && /^["'`*]/.test(after)) || (/^[\s>*+-]*$/.test(before) && /^\s*[:–—-]/.test(after))) return true;
    }
    return false;
  });
}

// Is merge commit m nothing but main taken in, with no hand-made change?
function cleanMerge(git, m, base) {
  const parents = git.run("rev-list", "--parents", "-n", "1", m).trim().split(" ").slice(1);
  if (parents.length !== 2 || parents.filter((p) => git.ok("merge-base", "--is-ancestor", p, base)).length !== 1) return false;
  let tree;
  try { tree = git.run("merge-tree", "--write-tree", ...parents).split("\n")[0]; } catch (e) { if (e.status === 1) return false; throw e; }
  return tree === git.run("rev-parse", `${m}^{tree}`).trim();
}
// What came after the reviewed commit that a review must see: one such commit, or null.
function newer(git, reviewed, head, base, ordinary) {
  const range = [head, `^${reviewed}`, `^${base}`];
  for (const l of git.list(git.run("rev-list", "--parents", "--merges", ...range))) if (!cleanMerge(git, l.split(" ")[0], base)) return l.split(" ")[0];
  // Two NULs start a commit: no file's name can hold one.
  for (const part of git.run("log", "--no-merges", "--no-renames", "--name-only", "-z", "--format=%x00%x00%H", ...range).split(/\0\0+(?=[0-9a-f]{40,64}(?:\0|$))/).slice(1)) {
    const [c, ...names] = part.split("\0");
    if (!names.map((f) => f.replace(/^\n/, "")).filter(Boolean).every(ordinary)) return c;
  }
  return null;
}

// Does this pull request do exactly what undoing pull request n does? The pull request is found on main by its number in the
// commit's first line, as the site writes it for a merge or a squash. null: it isn't found, so nothing was compared.
function undoes(git, n, base, result) {
  const at = git.list(git.run("log", "--first-parent", "--format=%H %s", base)).find((l) => new RegExp(`^\\w+ (?:Merge pull request #${n} from |.*\\(#${n}\\)$)`).test(l));
  if (!at) return null;
  const c = at.split(" ")[0];
  try { return git.run("merge-tree", "--write-tree", `--merge-base=${c}`, base, `${c}^1`).split("\n")[0] === git.run("rev-parse", `${result}^{tree}`).trim(); } catch (e) { if (e.status === 1 || e.status === 128) return false; throw e; }
}

// ── The dependency bot's own update ─────────────────────────────────────────────────────────────────────
const PIN = /^(\s*(?:- )?uses:\s*["']?[\w./-]+@)[0-9a-f]{40}["']?\s+#.*$/;
// A line of a dependency file with its versions masked: a number right after a comparison, an "@", or the start of a value.
const masked = (l) => l.replace(/((?:==|~=|>=|<=|!=|[<>^~=@])\s*["']?v?|:\s*"[\^~<>=\s]*v?)\d[\w.+*!-]*/g, "$1#");
const hosts = (text) => new Set(text.match(/\b[a-z][a-z\d+.-]*:\/\/[^\s/"'?#]+/gi) ?? []);
// Why this file's change is more than versions, or null.
function moreThanVersions(git, base, result, f, rules) {
  if (f === BILL) return null;
  const diff = git.run("diff", "--no-renames", "--text", "-U0", base, result, "--", f).split("\n");
  const lines = diff.slice(diff.findIndex((l) => l.startsWith("@@"))).filter((l) => /^[+-]/.test(l)), of = (sign) => lines.filter((l) => l[0] === sign).map((l) => l.slice(1));
  if (!lines.length || diff.some((l) => /^(?:old|new) mode /.test(l))) return "its lines can't be compared";
  if (LOCK.test(f) || inList(rules.locks, f)) {
    // npm names each package's address as "resolved"; the other addresses in its file are only links. The rest name it anywhere.
    const was = git.show(base, f) ?? "", now = git.show(result, f) ?? "", json = f.endsWith(".json");
    let known, from;
    if (json) {
      const taken = (text) => { const out = new Set(); JSON.parse(text, (k, v) => { if (k === "resolved") out.add(String(v)); return v; }); return out; };
      try { const old = taken(was); known = hosts([...old].join("\n")); from = [...taken(now)].filter((a) => !old.has(a)); } catch { return "it can't be read"; }
      if (from.some((a) => !/^https:\/\/[^\s"']+$/.test(a))) return "it takes a package from an address that isn't https";
    } else { known = hosts(was); from = of("+"); }
    return [...hosts(from.join("\n"))].every((h) => known.has(h)) ? null : "it takes a package from a new address";
  }
  // In a requirements file, comments and hashes follow from the versions.
  const plain = (l) => /\.(?:txt|in)$/.test(f) && /^\s*(?:#.*|--hash=sha256:[0-9a-f]{64}\s*\\?)?$/.test(l), tail = (l) => l.replace(/\s*\\$/, "");
  const out = of("-").filter((l) => !plain(l)).map(tail), into = of("+").filter((l) => !plain(l)).map(tail);
  if (out.length !== into.length) return "it adds or removes a line, such as a package";
  const steps = f.startsWith(".github/workflows/") || /(?:^|\/)action\.ya?ml$/.test(f), same = steps ? (a, b) => PIN.test(a) && PIN.test(b) && PIN.exec(a)[1] === PIN.exec(b)[1] : (a, b) => masked(a) === masked(b);
  if (!steps && !PACKAGES.test(f) && !inList(rules.dependencies, f)) return "it isn't a dependency file";
  return out.every((l, i) => same(l, into[i])) ? null : "it changes more than versions";
}
// Why this isn't an update the bot made by itself, or null when it is.
function notTheBots({ git, root, base, head, result, changed, rules, commits, bill }) {
  for (const c of changed) {
    const why = c.status === "M" ? moreThanVersions(git, base, result, c.file, rules) : "it adds or removes a file";
    if (why) return `${code(c.file)}: ${why}`;
  }
  const mine = git.list(git.run("rev-list", head, `^${base}`)), told = new Map(commits.map((c) => [c.sha, c]));
  if (commits.length >= 100) return "it has too many commits to check";
  for (const sha of mine) {
    const c = told.get(sha);
    if (c?.author?.id === BOT && c.committer?.id === SITE && c.commit?.verification?.verified === true && !/^co-authored-by:(?!.*<49699333\+dependabot\[bot\]@users\.noreply\.github\.com>)/im.test(c.commit.message ?? "")) continue;
    const merge = git.run("rev-list", "--parents", "-n", "1", sha).trim().split(" ").length > 2;
    if (merge ? cleanMerge(git, sha, base) : git.changes(`${sha}^`, sha).every((x) => x.file === BILL)) continue;
    return `commit ${code(sha.slice(0, 12))} isn't the bot's own signed commit, a clean merge from main, or only the regenerated bill of materials`;
  }
  return bill(root) ? null : `${code(BILL)} isn't what the repository gives: regenerate it`;
}
// The project's own bill script, which this change can't have touched (only versions changed), without the job's token.
function billMatches(root) {
  const [cmd, script] = existsSync(join(root, "scripts/sbom.mjs")) ? [process.execPath, "scripts/sbom.mjs"] : ["python3", "scripts/sbom.py"];
  try { execFileSync(cmd, [script, "--check"], { cwd: root, timeout: 20000, stdio: "ignore", env: { PATH: process.env.PATH } }); return true; } catch { return false; }
}

// ── The rules ───────────────────────────────────────────────────────────────────────────────────────────
// From the base, so a pull request can't loosen what it's checked by. { rules, own: the files taken from its own copy }
export function readRules(git, base, result) {
  const own = [], from = (f) => { const t = git.show(base, f); if (t !== null) return t; own.push(f); return git.show(result, f); };
  if (git.show(base, SCRIPT) === null) own.push(SCRIPT);
  const rules = JSON.parse(from(RULES_FILE) ?? "null");
  for (const k of ["dependencies", "locks", "migrations", "access", "interfaces", "generated"]) if (!Array.isArray(rules?.[k]) || !rules[k].every((x) => typeof x === "string" && x)) throw new Error(`${RULES_FILE} has no list "${k}"`);
  const guard = ["scripts/playbook-guards.mjs", "scripts/playbook_guards.py"].find((f) => (git.show(base, f) ?? git.show(result, f)) !== null), guards = guard ? from(guard) : "";
  const control = [...(/CONTROL_FILES = \[([\s\S]*?)\n\]/.exec(guards)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  if (!control.length) throw new Error("the list of control files can't be read");
  const record = JSON.parse(git.show(base, ".playbook.json") ?? "{}");
  // "tests/" is a control file so the owner is asked, but a project's own test is no reason for a second reviewer. The playbook's are.
  const ours = Object.keys(record.files ?? {}).filter((f) => f.startsWith("tests/") && record.files[f].mode === "sync");
  return { rules: { ...rules, control, deep: [...control.filter((f) => f !== "tests/"), ...ours] }, owner: record.values?.OWNER ?? null, own };
}

// Everything the summary says. pr: { number, title, body, author: { login, id }, draft }; commits: the pull request's, from the
// code host, only for the bot's. base, head, result: main's tip, the pull request's last commit, and the merge of the two.
export function assess({ root, git = repository(root), base, head, result, pr, commits = null, bill = billMatches }) {
  git.attributes(base);
  const { rules, owner, own } = readRules(git, base, result);
  const changed = git.changes(base, result), files = changed.map((c) => c.file);
  const is = (list, more) => (f) => inList(list, f) || Boolean(more?.test(f));
  const kinds = [["control files", is(rules.deep)], ["what CI runs", is([], RUNS)], ["migrations", is(rules.migrations)], ["dependency files", is([...rules.dependencies, ...rules.locks], new RegExp(`${LOCK.source}|${PACKAGES.source}`))], ["access", is(rules.access)], ["interfaces", is(rules.interfaces)], ["an agent's instructions", is([], instructs)]];
  const high = kinds.map(([name, hit]) => [name, files.filter(hit)]).filter(([, hit]) => hit.length);
  const ordinary = (f) => DOCS.test(f) && !inList(rules.control, f) && !kinds.some(([, hit]) => hit(f));
  const notes = [], warnings = [], add = [];
  if (own.length) notes.push(`Main has no copy of ${some(own)}, so this pull request's own was used: it's checked by rules it brings itself.`);
  if (files.includes(WORKFLOW)) notes.push(`It changes ${code(WORKFLOW)}, which writes this summary: read that change yourself.`);
  if (owner && pr.author.login.toLowerCase() === owner.toLowerCase()) notes.push("The author's account is the owner's, so nobody but the author has approved this.");
  const done = (line, more = []) => ({ line, add, notes: [...more, ...notes], warnings });

  if (!files.length) return done("No review needed", ["Nothing changes."]);
  if (files.every(ordinary)) return done("No review needed", ["Only ordinary docs changed."]);
  if (high.length) notes.unshift(`High depth, two reviewers, because of the paths it changes: ${high.map(([name, hit]) => `${name} (${some(hit)})`).join("; ")}.`);

  if (pr.author.id === BOT) {
    const why = notTheBots({ git, root, base, head, result, changed, rules, commits: commits ?? [], bill });
    if (!why) return done("The owner's approval is the review", ["The dependency bot's own update: only versions, action pins and the bill of materials changed."]);
    add.push(`This isn't only the dependency bot's update: ${why}. Review it like any other change.`);
  }

  const lines = said(pr.body), section = reviewSection(lines), text = lines.join("\n");
  // Moved files count only where they changed, and the playbook's own copies not at all.
  const size = git.run("diff", "--numstat", "-M", "-z", base, result).split("\0").map((l) => /^(\d+|-)\t(\d+|-)\t([\s\S]*)$/.exec(l)).filter((m) => m && !LOCK.test(m[3]) && !inList([...rules.locks, ...rules.generated, BILL, ".playbook/base/"], m[3])).reduce((n, [, a, d]) => n + (Number(a) || 0) + (Number(d) || 0), 0);
  if (size > SIZE && !/[\p{L}\p{N}]/u.test(field(lines, "size"))) warnings.push(`It changes ${size} lines, over ${SIZE} (lock and generated files left out). Split it, or add a line "Size: why it can't be smaller".`);

  if (!/\b(?:REQ-\d{3,}|ADR-\d{3,}|R-\d+)\b/.test(`${pr.title ?? ""}\n${text}`)) add.push("Name what it serves: a requirement (REQ-…), a decision (ADR-…) or a risk (R-…).");
  if (!section) add.push('Add a "Code review" section, with the lines "Reviewed commit:" and "Reviewer 1:".');
  else {
    const at = entries(section, "reviewed commits?|commits? reviewed"), where = at.map(({ at: n, v }) => v || section[below(section, n)] || "").join(" ");
    const named = [...new Set(where.toLowerCase().match(/\b[0-9a-f]{7,64}\b/g))].slice(0, 20);
    const mine = git.list(git.run("rev-list", head, `^${base}`)), found = named.flatMap((n) => { const hit = mine.filter((c) => c.startsWith(n)); return hit.length === 1 ? hit : []; });
    const later = [...new Set(found)].map((c) => newer(git, c, head, base, ordinary));
    if (!named.length) add.push('In "Code review", add a line "Reviewed commit:" with the commit the reviewer read.');
    else if (!found.length) add.push("The reviewed commit isn't one of this pull request's commits. Name one that is.");
    else if (!later.includes(null)) add.push(`Commit ${code(later.at(-1).slice(0, 12))} came after the review and changes more than ordinary docs. Have it reviewed, and name the commit that was read.`);
    const { count: n, unfinished } = reviewersIn(section), need = high.length ? 2 : 1;
    if (n < need) add.push((need === 2 ? 'High depth needs two reviewers. In "Code review", name each on a line of their own, "Reviewer 1:" and "Reviewer 2:", with what they looked for.' : 'In "Code review", add a line "Reviewer 1:" that names who reviewed it.') + (unfinished ? " A line there reads as a review that isn't done yet, so it doesn't count." : ""));
  }
  const removed = removedTests(git, base, result, changed).filter((t) => !explained(lines, t));
  if (removed.length) add.push(`Say why each removed or renamed test is gone, one line each, with its name in quotes: ${some(removed)}.`);
  if (!add.length) return done("Review recorded", ["What the pull request says about its review is the author's claim. This check compares it with what changed; it doesn't prove that the review happened."]);

  // Urgent: only when the record isn't complete.
  const back = [pr.title ?? "", ...lines].map((l) => /^[\s>*_+-]*(?:this\s+)?reverts?\s+(?:pull request\s+)?(?:[\w.-]+\/[\w.-]+)?#(\d{1,9})\b/i.exec(l)?.[1]).filter(Boolean);
  const tried = [...new Set(back)].slice(0, 5).map((n) => [n, undoes(git, n, base, result)]), undone = tried.find(([, r]) => r)?.[0];
  const urgent = entries(lines, "urgent").map((e) => e.v).filter((u) => u && !/^\W*(?:no|not|none|n\/?a)\b/i.test(u)).join(" ");
  const incident = /\b(?:no|not an?|without an?)\s+(?:\w+\s+)?incident/i.test(urgent) ? undefined : /\bincident\b(?:[^\n]{0,60}?((?:[A-Z][A-Z0-9]{1,9}-|#)\d{1,9})|\W*(?:number|no\.?)?\s*(\d{1,9}))\b/i.exec(urgent)?.slice(1).find(Boolean);
  const owed = "Its review is owed within five working days of the merge, and only a review of the merged commit, recorded here, closes it. Open a tracker item for it.";
  if (undone) return done("Review owed", [`It undoes pull request #${undone}, and matches it exactly.`, owed]);
  if (incident) return done("Review owed", [`The author claims it's an urgent fix for incident ${code(incident)}. Nothing here checks that.`, owed]);
  if (tried.some(([, r]) => r === false)) add.push("It says it's a revert, but it doesn't match undoing the pull request it names. Record its review, or for an urgent fix add a line \"Urgent: incident\" with the incident's number.");
  else if (tried.length) add.push("It says it's a revert, but main has no merge or squash with that pull request's number, so nothing could be compared (a rebase merge leaves no number). Record its review, or for an urgent fix add a line \"Urgent: incident\" with the incident's number.");
  else if (urgent) add.push('It says it\'s urgent, but names no incident. Write "Urgent: incident" and its number, such as #12.');
  return done("Review missing");
}

// ── The run ─────────────────────────────────────────────────────────────────────────────────────────────
export function render({ line, add, notes, warnings }) {
  const list = (l) => l.map((x) => `- ${x}`).join("\n");
  return [`## ${line}`, add.length ? `**What to add:**\n\n${list(add)}` : "", list([...warnings, ...notes]), "This check never blocks a merge. The owner decides."].filter(Boolean).join("\n\n") + "\n";
}
export const NOT_CHECKED = { line: "Not checked", add: [], notes: ["This check couldn't read what it needs. Run it again, or look at the pull request's review yourself."], warnings: [] };

// One call to the code host, tried once more if it fails. For the bot's pull request, its commits; for any other, its text as it
// is now, not as it was when the event was sent.
export async function ask(url, token, get = fetch) {
  for (let n = 0; ; n++) {
    try {
      const r = await get(url, { headers: { accept: "application/vnd.github+json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, signal: AbortSignal.timeout(10000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) { if (n) throw e; }
  }
}
export async function report({ root, event, env = {}, get = fetch, bill = billMatches }) {
  const p = event.pull_request;
  if (p.draft) return { line: "Still a draft", add: [], notes: ["The review is looked at once this pull request is marked ready."], warnings: [] };
  const git = repository(root), [base, head] = ["HEAD^1", "HEAD^2"].map((r) => git.run("rev-parse", "--verify", r).trim());
  const bot = p.user.id === BOT, url = `${env.GITHUB_API_URL ?? "https://api.github.com"}/repos/${env.GITHUB_REPOSITORY}/pulls/${Number(p.number)}`;
  const now = await ask(bot ? `${url}/commits?per_page=100` : url, env.GH_TOKEN, get), pr = bot ? p : now;
  if ((bot ? now.at(-1)?.sha : now.head.sha) !== head) return { ...NOT_CHECKED, notes: ["A newer commit arrived while this ran. Its own run says how it was reviewed."] };
  return assess({ root, git, base, head, result: "HEAD", bill, commits: bot ? now : null, pr: { number: p.number, title: pr.title, body: pr.body, draft: p.draft, author: { login: pr.user.login, id: pr.user.id } } });
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let r;
  try { r = await report({ root: process.cwd(), event: JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8")), env: process.env }); } catch { r = NOT_CHECKED; }
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, render(r));
  // Fixed words only: a line on standard output can be a command to the runner.
  console.log(r.line);
  if (["Review missing", "Not checked", "Review owed"].includes(r.line)) console.log(`::warning title=${r.line}::The run's summary says ${r.line === "Review missing" ? "what to add" : "why"}. This never blocks a merge.`);
  if (r.warnings.length) console.log(`::warning title=Large change::Over ${SIZE} lines, with no reason given. This never blocks a merge.`);
}
