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
const BILL = "sbom.cdx.json";
// GitHub's own accounts: the dependency bot, and the one that signs what the site itself commits.
const BOT = 49699333, SITE = 19864447;
const SIZE = 400;

const inList = (list, f) => list.some((p) => (p.endsWith("/") ? f.startsWith(p) : f === p));
const DOCS = /\.md$|^docs\/|^LICENSE$|^\.github\/ISSUE_TEMPLATE\/|^\.github\/pull_request_template\.md$/;
// A name from the repository, shown as data.
const code = (s) => { const t = [...s.replace(/[`\p{C}\u2028\u2029]/gu, "?")]; return `\`${t.slice(0, 120).join("")}${t.length > 120 ? "…" : ""}\``; };
const some = (list) => list.slice(0, 10).map(code).join(", ") + (list.length > 10 ? ` and ${list.length - 10} more` : "");

// ── The pull request's text ─────────────────────────────────────────────────────────────────────────────
// Its lines, without comments and code blocks: what a reader of the page takes as said.
export function said(body) {
  let fence = "";
  return String(body ?? "").replace(/<!--[\s\S]*?(?:-->|$)/g, "").split(/\r?\n/).filter((l) => {
    const f = /^ {0,3}(`{3,}|~{3,})/.exec(l)?.[1];
    if (fence) { if (f && f[0] === fence[0] && f.length >= fence.length) fence = ""; return false; }
    if (f) { fence = f; return false; }
    return true;
  });
}
// The text after "<label>:" in a list of lines, bold or not, in a list or not.
const field = (lines, label) => {
  const want = new RegExp(`^[\\s>*_+-]*${label}[*_]*:[*_\\s]*(.*)$`, "i");
  return lines.map((l) => want.exec(l)?.[1].trim()).filter(Boolean).join(" ");
};
// The lines under the "Code review" heading, up to the next heading of its level or above.
function reviewSection(lines) {
  const at = lines.findIndex((l) => /^ {0,3}#{1,6}[ \t]+code review[ \t#]*$/i.test(l));
  if (at < 0) return null;
  const level = /#+/.exec(lines[at])[0].length, rest = lines.slice(at + 1);
  const end = rest.findIndex((l) => { const h = /^ {0,3}(#{1,6})[ \t]/.exec(l); return h && h[1].length <= level; });
  return end < 0 ? rest : rest.slice(0, end);
}
const NUMBERS = { none: 0, no: 0, one: 1, two: 2, three: 3, four: 4 };
export function reviewers(text) {
  const n = /^(\d{1,2}|none|no|one|two|three|four)\b/i.exec(text)?.[1].toLowerCase();
  if (n !== undefined) return NUMBERS[n] ?? Number(n);
  return new Set(text.split(/[,;]|\band\b/i).map((x) => x.trim().toLowerCase()).filter((x) => /[\p{L}\p{N}]/u.test(x))).size;
}

// ── What changed ────────────────────────────────────────────────────────────────────────────────────────
// Git in the checkout, with no shell. The pull request's own text never reaches an argument.
const seen = new Map();
export function repository(root) {
  const run = (...args) => execFileSync("git", ["-c", "core.quotePath=false", ...args], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28, timeout: 30000, stdio: ["ignore", "pipe", "ignore"] });
  const ok = (...args) => { try { run(...args); return true; } catch (e) { if (e.status === 1) return false; throw e; } };
  const show = (ref, f) => {
    const key = `${ref}:${f}`, fixed = /^[0-9a-f]{40,64}$/.test(ref);   // a whole commit ID always names the same text
    if (fixed && seen.has(key)) return seen.get(key);
    let t = null;
    try { t = run("show", key); } catch (e) { if (e.status !== 128) throw e; }
    if (fixed) seen.set(key, t);
    return t;
  };
  const list = (text) => text.split("\n").filter(Boolean);
  // Both sides of a move count: --no-renames. [{ status, file }]
  const changes = (a, b) => { const p = run("diff", "--name-status", "--no-renames", "-z", a, b).split("\0"); const out = []; for (let i = 0; i + 1 < p.length; i += 2) out.push({ status: p[i], file: p[i + 1] }); return out; };
  return { run, ok, show, list, changes };
}

// The tests a file holds, by name, in the two languages the playbook's stacks use.
const testFile = (f) => /(^|\/)test_[^/]+\.py$|(^|\/)[^/]+[._-]test\.\w+$/.test(f);
const testNames = (text) => [...(text ?? "").matchAll(/^\s*(?:(?:test|it|describe)(?:\.\w+)?\(\s*(["'`])(.+?)\1|(?:async\s+)?def\s+(test_\w+))/gm)].map((m) => m[2] ?? m[3]);
function removedTests(git, base, head, changed) {
  const files = changed.filter((c) => testFile(c.file)), now = new Set(files.flatMap((c) => (c.status === "D" ? [] : testNames(git.show(head, c.file)))));
  const out = [];
  for (const { status, file } of files.filter((c) => c.status !== "A")) {
    const gone = testNames(git.show(base, file)).filter((n) => !now.has(n));
    if (status === "D" && (gone.length || !testNames(git.show(base, file)).length)) out.push(file); else out.push(...gone);
  }
  return [...new Set(out)];
}

// Is merge commit m nothing but main taken in, with no hand-made change?
function cleanMerge(git, m, base) {
  const parents = git.run("rev-list", "--parents", "-n", "1", m).trim().split(" ").slice(1);
  if (parents.length !== 2 || parents.filter((p) => git.ok("merge-base", "--is-ancestor", p, base)).length !== 1) return false;
  let tree;
  try { tree = git.run("merge-tree", "--write-tree", ...parents).split("\n")[0]; } catch (e) { if (e.status === 1) return false; throw e; }
  return tree === git.run("rev-parse", `${m}^{tree}`).trim();
}
// What came after the reviewed commit that a review must see: the first such commit, or null.
function newer(git, reviewed, head, base, ordinary) {
  for (const c of git.list(git.run("rev-list", head, `^${reviewed}`, `^${base}`))) {
    if (git.run("rev-list", "--parents", "-n", "1", c).trim().split(" ").length > 2) { if (!cleanMerge(git, c, base)) return c; } else if (!git.changes(`${c}^`, c).every((x) => ordinary(x.file))) return c;
  }
  return null;
}

// Does this pull request do exactly what undoing pull request n does? The pull request is found on main by its number in the
// commit's first line, as the site writes it for a merge or a squash.
function undoes(git, n, base, result) {
  const at = git.list(git.run("log", "--first-parent", "--format=%H %s", base)).find((l) => new RegExp(`^\\w+ (?:Merge pull request #${n} from |.*\\(#${n}\\)$)`).test(l));
  if (!at) return false;
  const c = at.split(" ")[0];
  try { return git.run("merge-tree", "--write-tree", `--merge-base=${c}`, base, `${c}^1`).split("\n")[0] === git.run("rev-parse", `${result}^{tree}`).trim(); } catch (e) { if (e.status === 1 || e.status === 128) return false; throw e; }
}

// ── The dependency bot's own update ─────────────────────────────────────────────────────────────────────
const PIN = /^(\s*(?:- )?uses:\s*[\w./-]+@)[0-9a-f]{40}\s+#\s*v?[\w.+-]+\s*$/;
const DEP_LINE = /^\s*(?:["'][\w.@/[\]-]+\s*(?:[=<>~!^]=?|@)[^"']*["'],?|["']?[\w.@/[\]-]+["']?\s*(?:==|[~<>!]=|[:=])\s*["'^~]*[\d][^"']*["']?,?)\s*(?:\\\s*)?$/;
const masked = (l) => l.replace(/\d[\w.+*-]*/g, "#");
function onlyVersions(git, base, result, f, rules) {
  if (f === BILL || inList(rules.locks, f)) return true;
  const lines = git.run("diff", "--no-renames", "-U0", base, result, "--", f).split("\n").filter((l) => /^[+-](?!\+\+ |-- )/.test(l) && !/^[+-]\s*--hash=sha256:[0-9a-f]{64}\s*\\?$/.test(l));
  const out = lines.filter((l) => l[0] === "-").map((l) => l.slice(1)), into = lines.filter((l) => l[0] === "+").map((l) => l.slice(1));
  if (out.length !== into.length) return false;
  if (f.startsWith(".github/workflows/")) return out.every((l, i) => PIN.test(l) && PIN.test(into[i]) && PIN.exec(l)[1] === PIN.exec(into[i])[1]);
  return inList(rules.dependencies, f) && out.every((l, i) => DEP_LINE.test(l) && DEP_LINE.test(into[i]) && masked(l) === masked(into[i]));
}
// Why this isn't an update the bot made by itself, or null when it is.
function notTheBots({ git, root, base, head, result, changed, rules, commits, bill }) {
  const odd = changed.filter((c) => c.status !== "M" || !onlyVersions(git, base, result, c.file, rules)).map((c) => c.file);
  if (odd.length) return `it changes more than versions, action pins and the bill of materials: ${some(odd)}`;
  const mine = git.list(git.run("rev-list", head, `^${base}`)), told = new Map(commits.map((c) => [c.sha, c]));
  if (commits.length >= 100) return "it has too many commits to check";
  for (const sha of mine) {
    const c = told.get(sha);
    if (c?.author?.id === BOT && c.committer?.id === SITE && c.commit?.verification?.verified === true) continue;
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
  const guards = git.show(base, "scripts/playbook-guards.mjs") ?? git.show(base, "scripts/playbook_guards.py") ?? "";
  const control = [...(/CONTROL_FILES = \[([\s\S]*?)\n\]/.exec(guards)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  if (!control.length) throw new Error("the list of control files can't be read");
  const owner = JSON.parse(git.show(base, ".playbook.json") ?? "{}").values?.OWNER ?? null;
  return { rules: { ...rules, control }, owner, own };
}

// Everything the summary says. pr: { number, title, body, author: { login, id }, draft }; commits: the pull request's, from the
// code host, only for the bot's. base, head, result: main's tip, the pull request's last commit, and the merge of the two.
export function assess({ root, git = repository(root), base, head, result, pr, commits = null, bill = billMatches }) {
  const { rules, owner, own } = readRules(git, base, result);
  const changed = git.changes(base, result), files = changed.map((c) => c.file);
  const kinds = [["control files", rules.control], ["workflows", [".github/workflows/"]], ["migrations", rules.migrations], ["dependency files", [...rules.dependencies, ...rules.locks]], ["access", rules.access], ["interfaces", rules.interfaces]];
  const high = kinds.map(([name, list]) => [name, files.filter((f) => inList(list, f))]).filter(([, hit]) => hit.length);
  const serious = (f) => kinds.some(([, list]) => inList(list, f)), ordinary = (f) => DOCS.test(f) && !serious(f);
  const notes = [], warnings = [], add = [];
  if (own.length) notes.push(`Main has no copy of ${some(own)}, so this pull request's own was used: it's checked by rules it brings itself.`);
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
  const size = git.run("diff", "--numstat", "--no-renames", "-z", base, result).split("\0").filter(Boolean).map((l) => l.split("\t")).filter(([, , f]) => !inList([...rules.locks, ...rules.generated, BILL], f)).reduce((n, [a, d]) => n + (Number(a) || 0) + (Number(d) || 0), 0);
  if (size > SIZE && !/[\p{L}\p{N}]/u.test(field(lines, "size"))) warnings.push(`It changes ${size} lines, over ${SIZE} (lock and generated files left out). Split it, or add a line "Size: why it can't be smaller".`);

  if (!/\b(?:REQ-\d{3,}|ADR-\d{3,}|R-\d+)\b/.test(`${pr.title ?? ""}\n${text}`)) add.push("Name what it serves: a requirement (REQ-…), a decision (ADR-…) or a risk (R-…).");
  if (!section) add.push('Add a "Code review" section, with the lines "Reviewed commit:" and "Reviewers:".');
  else {
    const named = [...field(section, "reviewed commits?").matchAll(/\b[0-9a-f]{7,64}\b/gi)].map((m) => m[0].toLowerCase());
    const mine = git.list(git.run("rev-list", head, `^${base}`)), found = named.flatMap((n) => { const hit = mine.filter((c) => c.startsWith(n)); return hit.length === 1 ? hit : []; });
    const later = found.map((c) => newer(git, c, head, base, ordinary));
    if (!named.length) add.push('In "Code review", add a line "Reviewed commit:" with the commit the reviewer read.');
    else if (!found.length) add.push("The reviewed commit isn't one of this pull request's commits. Name one that is.");
    else if (!later.includes(null)) add.push(`Commit ${code(later.at(-1).slice(0, 12))} came after the review and changes more than ordinary docs. Have it reviewed, and name the commit that was read.`);
    const n = reviewers(field(section, "reviewers?")), need = high.length ? 2 : 1;
    if (n < need) add.push(need === 2 ? 'High depth needs two reviewers. In "Code review", add a line "Reviewers:" that names both.' : 'In "Code review", add a line "Reviewers:" that says who reviewed it.');
  }
  const removed = removedTests(git, base, result, changed).filter((t) => !lines.some((l) => { const i = l.indexOf(t); return i >= 0 && (l.slice(0, i) + l.slice(i + t.length)).match(/[\p{L}\p{N}]{2,}/gu)?.length >= 3; }));
  if (removed.length) add.push(`Say why each removed test is gone, one line each, with its name: ${some(removed)}.`);
  if (!add.length) return done("Review recorded", ["What the pull request says about its review is the author's claim. This check compares it with what changed; it doesn't prove that the review happened."]);

  // Urgent: only when the record isn't complete.
  const back = [...`${pr.title ?? ""}\n${text}`.matchAll(/\brevert(?:s|ing|ed)?\s+(?:pull request\s+)?(?:[\w.-]+\/[\w.-]+)?#(\d{1,9})\b/gi)].map((m) => m[1]);
  const undone = [...new Set(back)].slice(0, 5).find((n) => undoes(git, n, base, result));
  const incident = /\bincident\b[^\n]*?((?:[A-Z][A-Z0-9]{1,9}-|#)\d{1,9})\b/i.exec(field(lines, "urgent"))?.[1];
  const owed = "Its review is owed within five working days of the merge, and only a review of the merged commit, recorded here, closes it. Open a tracker item for it.";
  if (undone) return done("Review owed", [`It undoes pull request #${undone}, and matches it exactly.`, owed]);
  if (incident) return done("Review owed", [`The author claims it's an urgent fix for incident ${code(incident)}. Nothing here checks that.`, owed]);
  if (back.length) add.push("It says it's a revert, but it doesn't match undoing the pull request it names. Record its review, or for an urgent fix add a line \"Urgent: incident\" with the incident's number.");
  else if (field(lines, "urgent")) add.push('It says it\'s urgent, but names no incident. Write "Urgent: incident" and its number, such as #12.');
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
