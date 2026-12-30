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
  "pull_request_review", "pull_request_review_comment", "fork", "watch", "gollum", "check_run", "check_suite", "status"]);
// An action's input that is itself a script or a command line.
const SCRIPT_INPUT = /(?:(?<!type)(?<!java)(?<!tran)script|commands?|cmd|(?<!build)(?<!build-)args|entrypoint)$|^run$/;
const KEY = /^([A-Za-z_][\w.-]*):(?: +(.*))?$/;
// Line breaks other than a newline, and control characters: another reader may see lines here that this one doesn't.
const CONTROL = /[\x00-\x08\x0b-\x1f\x7f\x85\u2028\u2029\ufeff]/;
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
  lines.forEach((line, n) => { if (CONTROL.test(line)) no(`line ${n + 1}: a control character or an unusual line break`); });
  // [indent, text] of the next line that says something, or null at the end.
  const peek = () => {
    for (; pos < lines.length; pos++) {
      const line = lines[pos], body = uncomment(line.replace(/^ +/, ""));
      if (!body) continue;
      if (line.includes("\t")) no(`line ${pos + 1}: a tab (use spaces)`);
      return [indentOf(line), body];
    }
    return null;
  };
  const literal = (parent, folded) => {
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
    if (!folded) return out.join("\n");
    // A > block: neighbouring lines are one line; an empty or an indented line keeps its break.
    return out.reduce((text, line, i) => (text ? text + (out[i - 1] && line && out[i - 1][0] !== " " && line[0] !== " " ? " " : "\n") + line : line), "");
  };
  // What follows a key or a dash at `indent`: a block, one line, or the lines under it.
  const value = (rest, indent, n) => {
    if (/^[|>][+-]?$/.test(rest)) return literal(indent, rest[0] === ">");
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
      need("run" in step !== "uses" in step, `job "${name}" has a step that neither runs a script nor uses an action`);
      for (const k of ["env", "with"]) need(mapOrNone(step[k]), `a step of job "${name}": ${k} isn't a map`);
      for (const k of ["run", "uses"]) need(!(k in step) || typeof step[k] === "string", `a step of job "${name}": ${k} isn't text`);
    }
    for (const p of [job.permissions, w.permissions])
      need(p === undefined || p === "read-all" || p === "write-all" || (isMap(p) && Object.values(p).every((v) => typeof v === "string")), `job "${name}": permissions can't be read`);
  }
}

const KEYWORDS = new Set(["then", "do", "else", "elif", "if", "while", "until", "!", "{", "exec", "command", "time", "sudo", "env", "nohup"]);
// The script without the bodies of its heredocs: they are text, not commands.
function noHeredocs(script) {
  const out = [], lines = script.split("\n");
  for (let n = 0; n < lines.length;) {
    out.push(lines[n++]);
    for (const [, dash, end] of out.at(-1).matchAll(/(?<!<)<<(-?) *\\?["']?([A-Za-z_]\w*)/g)) {
      const at = lines.findIndex((l, i) => i >= n && (dash ? l.replace(/^\t+/, "") : l) === end);
      if (at >= 0) n = at + 1;
    }
  }
  return out.join("\n");
}
// The commands of a shell script as word lists, with comments, leading VAR=x and keywords left out. A quoted word keeps
// its quotes, so text inside an echo isn't a command; one inside "$(...)" is.
export function commands(script) {
  const out = [], outer = [];
  let words = [], word = "", quote = "", comment = false, escaped = false;
  const end = () => {
    while (words.length && (KEYWORDS.has(words[0]) || words[0] === "timeout" || /^[A-Za-z_]\w*=/.test(words[0]))) {
      if (words.shift() !== "timeout") continue;
      while (words[0]?.startsWith("-")) words.splice(0, ["-k", "-s", "--kill-after", "--signal"].includes(words[0]) ? 2 : 1);
      words.shift();
    }
    if (words.length) out.push(words);
    words = [];
  };
  for (const ch of noHeredocs(script).replaceAll("\\\n", " ") + "\n") {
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
// What stands inside each ${{ }}; a }} in a quoted string doesn't end it, and one never closed runs to the end.
function expressions(text) {
  const out = [];
  for (let i = text.indexOf("${{"); i >= 0;) {
    let j = i + 3, quoted = false;
    for (; j < text.length && (quoted || !text.startsWith("}}", j)); j++) if (text[j] === "'") quoted = !quoted;
    out.push(text.slice(i + 3, j).trim());
    i = text.indexOf("${{", j);
  }
  return out;
}

// Who started a run, and who re-ran it: as an expression, and as a name every script has.
const STARTED = [String.raw`github(?:\.actor(?:_id)?|\[ *'actor(?:_id)?' *\]|\.event\.sender\.(?:login|id))(?![A-Za-z0-9_])`, ["GITHUB_ACTOR", "GITHUB_ACTOR_ID"]];
const RERAN = [String.raw`github(?:\.triggering_actor|\[ *'triggering_actor' *\])(?![A-Za-z0-9_])`, ["GITHUB_TRIGGERING_ACTOR"]];
const A_TEST = /(?:^|[;&|(!{]|\b(?:if|then|while|until|do|else|elif)\s)\s*(?:\[\[?|test|case|e?grep)\s|[!=]=|\.includes\(/;

// True when the job decides something by who that is: in an `if:`, or on a line of a script that tests it. Leaving out a
// bot's own runs ('name[bot]') doesn't count; letting one in does.
function checks(job, topEnv, who) {
  const [expr, names] = who, steps = job.steps ?? [];
  const bot = new RegExp(`${expr} *!= *'[^']*\\[bot\\]'|'[^']*\\[bot\\]' *!= *${expr}|! *(?:endsWith|contains)\\( *${expr} *, *'[^']*\\[bot\\]' *\\)`, "gi");
  if ([job, ...steps].some((x) => new RegExp(expr, "i").test(String(x.if ?? "").replace(bot, "")))) return true;
  const whole = new RegExp(`^${expr}$`, "i");
  return steps.some((step) => {
    const mine = Object.entries({ ...topEnv, ...job.env, ...step.env }).filter(([, v]) => typeof v === "string" && expressions(v).some((e) => whole.test(e))).map(([k]) => k.replace(/[.]/g, "\\."));
    const named = new RegExp(`(?:\\$\\{?|process\\.env\\.)(?:${[...names, ...mine].join("|")})(?![A-Za-z0-9_])${who === STARTED ? "|context\\.actor(?![A-Za-z0-9_])" : ""}`);
    const noBot = new RegExp(`["']?(?:${named.source})[^\\s"']*["']? *!==? *["']?[^\\s"']*\\[bot\\]["']?`, "g");
    return [step.run, ...Object.values(step.with ?? {})].some((script) => typeof script === "string"
      && script.split("\n").some((line) => A_TEST.test(line) && named.test(line.replace(noBot, ""))));
  });
}

// The pull request's own copy of the scope script, by any of its usual names.
const PR_SCOPE = /^(?:(?:\.\/|\$\{?(?:GITHUB_WORKSPACE|PWD)\}?\/)?scripts\/|\.\/)?check-scope\.sh$/;
const SHELL = /^(?:(?:\/[a-z/]+\/)?(?:bash|sh)|source|\.)$/;
const runsPrScope = (script) => commands(script).some((words) => {
  let plain = words.map((x) => x.replace(/["']/g, ""));
  if (SHELL.test(plain[0])) {
    plain = plain.slice(1);
    while (plain[0]?.startsWith("-")) plain = plain[0] === "-n" ? [] : plain.slice(plain[0].endsWith("o") ? 2 : 1);   // -n only reads it
  }
  return PR_SCOPE.test(plain[0] ?? "");
});

export function problems(file, raw, idTokenJobs = []) {
  const text = raw.replaceAll("\r\n", "\n");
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
    const scripts = [w.defaults, job.defaults].map((d) => ["shell:", d?.run?.shell]);
    for (const step of steps) scripts.push(["run:", step.run], ["shell:", step.shell],
      ...Object.entries(step.with ?? {}).filter(([k]) => SCRIPT_INPUT.test(k.toLowerCase())).map(([k, v]) => [`a script input (${k})`, v]));
    for (const [where, script] of scripts) {
      const how = where.includes("input") ? "Check it in a step of its own first, or read it from env: if the action's script can" : 'Pass it through env:, and use "$NAME"';
      for (const e of typeof script === "string" ? expressions(script) : [])
        if (!SAFE.has(e)) add(`puts \${{ ${e} }} straight into ${where} (whoever chooses that value can run commands). ${how}`);
    }
    for (const step of steps) {
      const given = Object.fromEntries(Object.entries(step.with ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
      if ((step.uses ?? "").toLowerCase().startsWith("actions/checkout@") && String(given["persist-credentials"] ?? "").toLowerCase() !== "false" && !steps.some((s) => pushes(s.run ?? "")))
        add("checks out without `persist-credentials: false`: the token stays on disk for every later step, and this job doesn't push");
      if (runsPrScope(step.run ?? ""))
        add("runs the pull request's own scripts/check-scope.sh, which could shrink its own check: run the base's copy (git show HEAD^1:scripts/check-scope.sh)");
    }
    if (outside.length) {
      const writes = granted === undefined || all || (isMap(granted) && Object.values(granted).includes("write"));
      const secret = "environment" in job || "secrets" in job || texts([w.env, job]).flatMap(expressions).some((e) => /\bsecrets\b/i.test(e.replace(/\bsecrets(?:\.github_token\b|\[ *'github_token' *\])/gi, "")));
      if (writes || secret) add(`can be started by anyone (${outside.join(", ")}) and has ${writes ? "write access" : "a secret"}: split that part into a job an outsider can't start`);
    }
    if (checks(job, w.env, STARTED) && !checks(job, w.env, RERAN))
      add("checks who started it, not who re-ran it: compare github.triggering_actor too (a re-run keeps the first person's name)");
  }
  return out;
}
