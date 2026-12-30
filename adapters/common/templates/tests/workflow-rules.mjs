// The workflow hardening rules (ADR-0002 rule 9; playbook: core/process/ci-standard.md), used by
// tests/workflows.test.mjs as part of guard:workflows. problems(file, text, idTokenJobs) lists the ways a workflow could
// be turned against the project. The Python stack carries the same rules in tests/workflow_rules.py, and both run
// tests/workflow-cases.json.
//
// There is no YAML library here, so read() takes the plain block style the playbook writes and refuses the rest
// (anchors, quoted keys, block content on several lines without | or >): a workflow it can't fully read is itself a problem.

class Unreadable extends Error {}
const no = (why) => { throw new Unreadable(why); };

// What a script may hold as an expression: values an outsider can't choose. Anything else reaches it through env.
export const SAFE = new Set(["github.sha", "github.run_id", "github.run_number", "github.run_attempt", "github.repository", "github.repository_owner",
  "github.event.pull_request.number", "github.event.number", "runner.os", "runner.arch", "runner.temp", "job.status"]);
// Events someone with no write access can cause, which still run with the repository's own token and secrets.
export const OUTSIDER = new Set(["issue_comment", "issues", "discussion", "discussion_comment", "workflow_run", "pull_request_target",
  "pull_request_review", "pull_request_review_comment", "fork", "watch"]);
const KEY = /^([A-Za-z_][\w.-]*):(?: +(.*))?$/;
const isMap = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
const indentOf = (l) => l.length - l.replace(/^ +/, "").length;
const isItem = (s) => s === "-" || s.startsWith("- ");

function uncomment(s) {
  let quote = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote) { if (ch === quote) quote = ""; }
    else if ("\"'".includes(ch) && (i === 0 || " [{,".includes(s[i - 1]))) quote = ch;
    else if (ch === "#" && (i === 0 || s[i - 1] === " ")) return s.slice(0, i).trimEnd();
  }
  return s.trimEnd();
}

// The items of a one-line [a, b] or { k: v }: split at commas outside quotes.
function split(s, n) {
  const out = [];
  let part = "", quote = "";
  for (const ch of s) {
    if (quote) { if (ch === quote) quote = ""; }
    else if (ch === '"' || ch === "'") quote = ch;
    else if ("[]{}".includes(ch)) no(`line ${n}: a list or map inside another on one line`);
    if (ch === "," && !quote) { out.push(part.trim()); part = ""; } else part += ch;
  }
  if (quote) no(`line ${n}: an unclosed quote`);
  return part.trim() ? [...out, part.trim()] : out;
}

function scalar(s, n) {
  if (s[0] === "[" && s.endsWith("]")) return split(s.slice(1, -1), n).map((x) => (x ? scalar(x, n) : ""));
  if (s[0] === "{" && s.endsWith("}")) {
    const out = Object.create(null);
    for (const x of split(s.slice(1, -1), n)) {
      const m = KEY.exec(x);
      if (!m || !m[2] || m[1] in out) no(`line ${n}: \`${x}\``);
      out[m[1]] = scalar(m[2].trim(), n);
    }
    return out;
  }
  if (s[0] === '"') { try { return JSON.parse(s); } catch { no(`line ${n}: a double-quoted value that isn't plain text`); } }
  if (s[0] === "'") {
    if (s.length < 2 || !s.endsWith("'") || s.slice(1, -1).replaceAll("''", "").includes("'")) no(`line ${n}: a quoted value that doesn't end`);
    return s.slice(1, -1).replaceAll("''", "'");
  }
  if ("&*!|>%@`[{]},".includes(s[0]) || s.includes(": ") || s.endsWith(":") || s.startsWith("- ") || s.startsWith("? ")) no(`line ${n}: \`${s.slice(0, 60)}\``);
  return s;
}

// The workflow as nested maps, lists and strings. Throws on anything outside the plain block style.
export function read(text) {
  const lines = text.replaceAll("\r\n", "\n").split("\n");
  let pos = 0;
  // [indent, text] of the next line that says something, or null at the end.
  const peek = () => {
    for (; pos < lines.length; pos++) {
      const line = lines[pos], body = uncomment(line.replace(/^ +/, ""));
      if (!body) continue;
      if (body[0] === "\t" || /[\x00-\x08\x0b-\x1f\x7f\x85\u2028\u2029\ufeff]/.test(line)) no(`line ${pos + 1}: a tab or a control character`);
      return [indentOf(line), body];
    }
    return null;
  };
  const literal = (parent) => {
    const out = [];
    let inner = null;
    for (; pos < lines.length; pos++) {
      const line = lines[pos];
      if (/[^ ]/.test(line)) {
        const indent = indentOf(line);
        if (indent <= parent) break;
        inner ??= indent;
        if (indent < inner) no(`line ${pos + 1}: a block that changes its indentation`);
      }
      out.push(line.slice(inner ?? 0));
    }
    return out.join("\n");
  };
  // What follows a key or a dash at `indent`: a block, one line, or the lines under it.
  const value = (rest, indent, n) => {
    if (/^[|>][+-]?$/.test(rest)) return literal(indent);
    const v = rest ? scalar(rest, n) : null, after = peek();
    if (rest && after && after[0] > indent) no(`line ${pos + 1}: a value that goes on over several lines (use |)`);
    return !rest && after && after[0] > indent ? block(after[0]) : v;
  };
  const block = (indent) => {
    let out = null;
    for (;;) {
      const at = peek();
      if (!at || at[0] < indent) return out;
      if (at[0] > indent) no(`line ${pos + 1}: unexpected indentation`);
      const n = pos + 1, body = at[1];
      if (isItem(body)) {
        if (isMap(out)) return out;   // a list at its key's own indentation ends the map inside it
        out ??= [];
        const rest = body.slice(1).replace(/^ +/, "");
        if (KEY.test(rest)) {
          const inner = indent + body.length - rest.length;
          lines[pos] = " ".repeat(inner) + rest;
          out.push(block(inner));
        } else { pos++; out.push(value(rest, indent, n)); }
        continue;
      }
      const m = KEY.exec(body);
      if (!m) no(`line ${n}: \`${body.slice(0, 60)}\``);
      if (Array.isArray(out)) return out;
      out ??= Object.create(null);
      const key = m[1], rest = (m[2] ?? "").trim();
      if (key in out) no(`line ${n}: \`${key}\` twice`);
      pos++;
      const after = rest ? null : peek();
      out[key] = after && after[0] === indent && isItem(after[1]) ? block(indent) : value(rest, indent, n);
    }
  };
  const tree = block(0);
  if (peek()) no(`line ${pos + 1}: \`${lines[pos].trim().slice(0, 60)}\``);
  return isMap(tree) ? tree : no("it isn't a map of keys");
}

// Every part the rules look at is where they look for it, here and in the line-by-line checks beside this file.
function shape(w, text) {
  const lines = text.split(/\r?\n/);
  const need = (ok, what) => { if (!ok) no(what); };
  const keys = (m, where) => { for (const k of Object.keys(m)) need(k === k.toLowerCase(), `${where} writes \`${k}\` with capitals`); };
  const mapOrNone = (x) => x === undefined || x === null || isMap(x);
  keys(w, "the top level");
  need(isMap(w.jobs) && Object.keys(w.jobs).length, "no jobs found");
  need(w.on && w.on.length !== 0 && (typeof w.on === "string" || isMap(w.on) || w.on.every((e) => typeof e === "string")), "no `on:` found");
  need(mapOrNone(w.env), "the top level's env isn't a map");
  for (const [name, job] of Object.entries(w.jobs)) {
    need(isMap(job), `job "${name}" is empty`);
    need(lines.some((l) => l.startsWith(`  ${name}:`) && /^ *(#.*)?$/.test(l.slice(name.length + 3))), `job "${name}" is not indented two spaces`);
    keys(job, `job "${name}"`);
    need(mapOrNone(job.env), `job "${name}": env isn't a map`);
    need("uses" in job ? !("steps" in job) : Array.isArray(job.steps), `job "${name}" has no steps`);
    for (const step of job.steps ?? []) {
      need(isMap(step), `job "${name}" has a step that isn't a map`);
      keys(step, `a step of job "${name}"`);
      for (const k of ["env", "with"]) need(mapOrNone(step[k]), `a step of job "${name}": ${k} isn't a map`);
      for (const k of ["run", "uses"]) need(!(k in step) || typeof step[k] === "string", `a step of job "${name}": ${k} isn't text`);
    }
    for (const p of [job.permissions, w.permissions])
      need(p === undefined || p === "read-all" || p === "write-all" || (isMap(p) && Object.values(p).every((v) => typeof v === "string")), `job "${name}": permissions can't be read`);
  }
}

const KEYWORDS = new Set(["then", "do", "else", "elif", "if", "while", "until", "!", "{", "exec", "command", "time"]);
// The commands of a shell script as word lists, with comments, leading VAR=x and keywords left out. A quoted word keeps
// its quotes, so text inside an echo isn't a command; one inside "$(...)" is.
export function commands(script) {
  const out = [], outer = [];
  let words = [], word = "", quote = "", comment = false, escaped = false;
  const end = () => {
    while (words.length && (KEYWORDS.has(words[0]) || /^[A-Za-z_]\w*=/.test(words[0]))) words.shift();
    if (words.length) out.push(words);
    words = [];
  };
  for (const ch of script.replaceAll("\\\n", " ") + "\n") {
    if (comment && ch !== "\n") continue;
    comment = false;
    if (escaped) { word += ch; escaped = false; }
    else if (ch === "\\" && quote !== "'") { word += ch; escaped = true; }
    else if (quote && !(quote === '"' && ch === "(" && word.endsWith("$"))) { word += ch; if (ch === quote) quote = ""; }
    else if (" \t\n;&|()`".includes(ch)) {
      if (word) words.push(word);
      word = "";
      if (ch !== " " && ch !== "\t") end();
      if (ch === "(") { outer.push(quote); quote = ""; }
      else if (ch === ")" && outer.length) quote = outer.pop();
    } else if (ch === "#" && !word) comment = true;
    else { word += ch; quote = ch === '"' || ch === "'" ? ch : ""; }
  }
  if (word) words.push(word);
  end();
  return out;
}

// A live `git push`: not in a comment, an echo or a word of its own.
export function pushes(script) {
  return commands(script).some(([first, ...rest]) => {
    if (first !== "git") return false;
    while (rest[0]?.startsWith("-")) rest.splice(0, ["-C", "-c", "--git-dir", "--work-tree", "--namespace"].includes(rest[0]) ? 2 : 1);
    return rest[0] === "push";
  });
}

const texts = (x) => (typeof x === "string" ? [x] : x && typeof x === "object" ? Object.values(x).flatMap(texts) : []);
const expressions = (text) => [...text.matchAll(/\$\{\{([\s\S]*?)\}\}/g)].map((m) => m[1].trim());
const PR_SCOPE = /^(\.\/)?scripts\/check-scope\.sh$/;

// True when the job compares who `context` names (github.actor, github.triggering_actor) for equality: in an `if:`, or
// in a script through an env name.
function compares(job, topEnv, context) {
  const name = context.replaceAll(".", "\\."), steps = job.steps ?? [];
  const equal = new RegExp(`(?<![\\w.])${name}\\s*==|==\\s*${name}(?![\\w.])`, "i");
  if ([job, ...steps].some((x) => equal.test(String(x.if ?? "")))) return true;
  return steps.some((step) => Object.entries({ ...topEnv, ...job.env, ...step.env }).some(([v, val]) => {
    if (typeof val !== "string") return false;
    const e = expressions(val);
    if (e.length !== 1 || e[0].toLowerCase() !== context) return false;
    const ref = `["']?\\$(?:${v}\\b|\\{${v}\\})["']?`;
    return new RegExp(`${ref} *!?==? *\\S|!?==? +${ref}`).test(step.run ?? "");
  }));
}

export function problems(file, text, idTokenJobs = []) {
  let w;
  try { w = read(text); shape(w, text); } catch (e) {
    if (!(e instanceof Unreadable)) throw e;
    return [`${file}: can't be fully read, so nothing vouches for it: ${e.message}. Write it in the playbook's plain style`];
  }
  const out = [];
  const outside = (typeof w.on === "string" ? [w.on] : Array.isArray(w.on) ? w.on : Object.keys(w.on)).filter((e) => OUTSIDER.has(e)).sort();
  if (w.permissions === "write-all") out.push(`${file}: \`write-all\` at the top gives every job every permission: name what each job needs`);
  for (const [name, job] of Object.entries(w.jobs)) {
    const add = (what) => out.push(`${file}: job "${name}" ${what}`);
    const granted = job.permissions ?? w.permissions, all = granted === "write-all";
    if (job.permissions === "write-all") add("has `write-all`: name the permissions it needs");
    if ((all || (isMap(granted) && granted["id-token"] === "write")) && !idTokenJobs.includes(`${file}:${name}`))
      add(`can prove it is this project to other services (\`id-token: write\`, its own or inherited from the top): take it away, or name "${file}:${name}" in the project's idTokenJobs`);
    const steps = job.steps ?? [];
    for (const step of steps) {
      const given = Object.fromEntries(Object.entries(step.with ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
      for (const [where, script] of [["run:", step.run], ["a script input", given.script]])
        for (const e of typeof script === "string" ? expressions(script) : [])
          if (!SAFE.has(e)) add(`puts \${{ ${e} }} straight into ${where} (whoever chooses that value can run commands). Pass it through env:, and use "$NAME"`);
      if ((step.uses ?? "").toLowerCase().startsWith("actions/checkout@") && String(given["persist-credentials"] ?? "").toLowerCase() !== "false" && !steps.some((s) => pushes(s.run ?? "")))
        add("checks out without `persist-credentials: false`: the token stays on disk for every later step, and this job doesn't push");
      if (commands(step.run ?? "").some((c) => PR_SCOPE.test((c[0] === "bash" || c[0] === "sh" ? c[1] : c[0]) ?? "")))
        add("runs the pull request's own scripts/check-scope.sh, which could shrink its own check: run the base's copy (git show HEAD^1:scripts/check-scope.sh)");
    }
    if (outside.length) {
      const writes = granted === undefined || all || (isMap(granted) && Object.values(granted).includes("write"));
      const secret = "environment" in job || "secrets" in job || texts([w.env, job]).flatMap(expressions).some((e) => /\bsecrets\b/i.test(e.replace(/\bsecrets\.github_token\b/gi, "")));
      if (writes || secret) add(`can be started by anyone (${outside.join(", ")}) and has ${writes ? "write access" : "a secret"}: split that part into a job an outsider can't start`);
    }
    if (compares(job, w.env, "github.actor") && !compares(job, w.env, "github.triggering_actor"))
      add("checks who started it, not who re-ran it: compare github.triggering_actor too (a re-run keeps the first person's name)");
  }
  return out;
}
