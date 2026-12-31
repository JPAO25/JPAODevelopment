// The agent's limits (playbook: ADR-0002 rule 3): does the project's own AI tool config still hold every limit the
// playbook ships? Used by tests/agent-limits.test.mjs (guard:agent-limits) and the Check workflow's summary
// (scripts/playbook-guards.mjs). The shipped copy it compares with is under tests/agent-limits/; both arrive with the
// agentLimits opt-in. The config catches mistakes and asks the owner; it isn't a security boundary.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Each AI adapter's config files, and the shipped copy of each.
export const SHIPPED = {
  claude: { ".claude/settings.json": "tests/agent-limits/claude-settings.json" },
  codex: { ".codex/config.toml": "tests/agent-limits/codex-config.toml", ".codex/rules/playbook.rules": "tests/agent-limits/codex-playbook.rules" },
  generic: {},
};
// The control files that matter once the limits are on (guard:control-files only warns about them until then).
export const AGENT_CONTROL_FILES = [".claude/", ".codex/", ".mcp.json", "AGENTS.md", "scripts/agent-limits.mjs"];
// What to set optIns.agentLimits to, and what goes with it.
export const TURN_ON = `true, once controlFiles is on and .github/CODEOWNERS gives the owner a line for each of ${AGENT_CONTROL_FILES.map((f) => `/${f}`).join(", ")}. Then run node scripts/playbook-drift.mjs --playbook <dir> --apply, which adds your AI tool's settings file; guard:agent-limits names anything missing`;
const APPLY = "run node scripts/playbook-drift.mjs --playbook <dir> --apply: it writes the file (the owner runs it, if the agent's own limits forbid the write)";

// One wrong type and the tool can drop the whole settings file, limits and all, so the keys that matter are checked.
const TYPES = {
  permissions: "object", "permissions.deny": "strings", "permissions.ask": "strings", "permissions.allow": "strings", "permissions.additionalDirectories": "strings", "permissions.defaultMode": "mode",
  sandbox: "object", "sandbox.enabled": "boolean", "sandbox.failIfUnavailable": "boolean", "sandbox.allowUnsandboxedCommands": "boolean", "sandbox.autoAllowBashIfSandboxed": "boolean", "sandbox.excludedCommands": "strings",
  "sandbox.credentials": "object", "sandbox.credentials.files": "hidden", "sandbox.credentials.envVars": "hidden",
  "sandbox.network": "object", "sandbox.network.allowedDomains": "strings", "sandbox.network.deniedDomains": "strings", "sandbox.network.allowUnixSockets": "strings", "sandbox.network.allowAllUnixSockets": "boolean", "sandbox.network.allowLocalBinding": "boolean",
  "sandbox.filesystem": "object", "sandbox.filesystem.allowWrite": "strings", "sandbox.filesystem.denyWrite": "strings", "sandbox.filesystem.allowRead": "strings", "sandbox.filesystem.denyRead": "strings",
  hooks: "object", env: "object", enabledPlugins: "object", cleanupPeriodDays: "number", model: "string",
};
const MODES = ["acceptEdits", "auto", "bypassPermissions", "default", "dontAsk", "manual", "plan"];
const KINDS = { object: "an object", hidden: "a list of objects, each with a mode of deny or mask", mode: `one of ${MODES.join(", ")}`, strings: "a list of strings", string: "a string", boolean: "true or false", number: "a number" };

const known = (ai) => typeof ai === "string" && Object.hasOwn(SHIPPED, ai);
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const parse = (text) => { try { const v = JSON.parse(text); return isObject(v) ? v : null; } catch { return null; } };
// The same value always prints the same way, whatever order its keys are in.
const sorted = (v) => Array.isArray(v) ? v.map(sorted) : isObject(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v;
const show = (v) => JSON.stringify(sorted(v));
const own_ = (o, k) => isObject(o) && Object.hasOwn(o, k) ? o[k] : undefined;
const isKind = (v, kind) => kind === "object" ? isObject(v) : kind === "mode" ? MODES.includes(v) : kind === "hidden" ? Array.isArray(v) && v.every((x) => isObject(x) && ["deny", "mask"].includes(x.mode)) : kind === "strings" ? Array.isArray(v) && v.every((x) => typeof x === "string") : typeof v === kind;
export const wrongTypes = (own) => Object.entries(TYPES).filter(([path, kind]) => { const v = path.split(".").reduce(own_, own); return v !== undefined && !isKind(v, kind); }).map(([path, kind]) => `${path} isn't ${KINDS[kind]}`);

// What the shipped Claude config has that this one lacks, as JSON to merge in: deny and ask rules, the sandbox's on/off
// values, and the credential files and variables it hides. {} when nothing is missing. What goes with them comes along:
// a rule that carves an exception ("(!"), and the network the check needs once the sandbox is on.
export function missingFrom(own, shipped) {
  const add = {}, list = (v) => Array.isArray(v) ? v : [];
  for (const k of ["deny", "ask"]) {
    const gone = list(shipped.permissions?.[k]).filter((r) => !list(own.permissions?.[k]).includes(r));
    if (gone.some((r) => !r.includes("(!"))) (add.permissions ??= {})[k] = gone;
  }
  for (const [k, v] of Object.entries(shipped.sandbox ?? {})) if (typeof v === "boolean" && own.sandbox?.[k] !== v) (add.sandbox ??= {})[k] = v;
  for (const [k, id] of [["files", "path"], ["envVars", "name"]]) {
    const hidden = list(own.sandbox?.credentials?.[k]);
    const gone = list(shipped.sandbox?.credentials?.[k]).filter((s) => !hidden.some((h) => h?.[id] === s[id] && h?.mode === s.mode));
    if (gone.length) ((add.sandbox ??= {}).credentials ??= {})[k] = gone;
  }
  if (Object.keys(add).length && own.sandbox?.network === undefined && shipped.sandbox?.network) (add.sandbox ??= {}).network = shipped.sandbox.network;
  return add;
}

export function claudeProblems(path, text, shippedText) {
  const own = parse(text), shipped = parse(shippedText);
  if (!own) return [`${path}: isn't a JSON object, so none of its limits apply: fix it, or delete it and ${APPLY}`];
  const problems = [], P = own.permissions ?? {}, rules = (k) => Array.isArray(P[k]) ? P[k].filter((r) => typeof r === "string") : [];
  problems.push(...wrongTypes(own).map((w) => `${path}: ${w}: one wrong type can switch off the whole file`));
  const add = missingFrom(own, shipped);
  if (Object.keys(add).length) problems.push(`${path}: a limit is missing. Merge this in: ${JSON.stringify(add)}`);
  for (const k of ["deny", "ask"]) for (const r of rules(k)) if (r.includes("(!") && !(shipped.permissions?.[k] ?? []).includes(r)) problems.push(`${path}: remove ${show(r)} from permissions.${k}: it lets through what a rule above it stops`);
  for (const r of rules("allow")) if (/^mcp__.*production/i.test(r)) problems.push(`${path}: remove ${show(r)} from permissions.allow: the owner says yes to each production action`);
  const out = own.sandbox?.excludedCommands;
  for (const c of Array.isArray(out) ? out : []) if (typeof c === "string" && c.trim().startsWith("*")) problems.push(`${path}: remove ${show(c)} from sandbox.excludedCommands: it lets every command run outside the sandbox`);
  if (own.hooks?.PermissionRequest !== undefined) problems.push(`${path}: remove hooks.PermissionRequest: such a hook can answer a permission prompt in the owner's place`);
  return problems;
}

// Codex's formats aren't parsed: each shipped line must still be there as a line of its own and, in a .toml file, under
// the same [table] heading: the same line under another heading sets something else.
const HEADING = /^\[\[?[ \t]*KEY(?:[ \t]*\.[ \t]*KEY)*[ \t]*\]\]?[ \t]*(?:#[^\n]*)?$/.source.replaceAll("KEY", /(?:[^ \t"'[\],=.#]+|"(?:[^"\\]|\\.)*"|'[^']*')/.source);
const lines = (text, path) => {
  let table = "", quote = "";
  return text.replace(/^\ufeff/, "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && (!l.startsWith("#") || path.endsWith(".toml"))).map((l) => {
    if (quote) { if (l.includes(quote)) quote = ""; return `${l} (inside a string)`; }
    if (l.startsWith("#")) return "";
    if (path.endsWith(".toml") && new RegExp(HEADING).test(l)) table = l;
    else if (path.endsWith(".toml")) { const q = /"""|'''/.exec(l); if (q && !l.slice(q.index + 3).includes(q[0])) quote = q[0]; }
    return table && table !== l ? `${l} (under ${table})` : l;
  }).filter(Boolean);
};
export function codexProblems(path, text, shippedText) {
  const own = lines(text, path), gone = lines(shippedText, path).filter((l) => !own.includes(l));
  return gone.length ? [`${path}: a limit is missing. Add ${gone.length === 1 ? "this line" : "these lines"} where the playbook's file has ${gone.length === 1 ? "it" : "them"}: ${gone.join(" | ")}`] : [];
}

// A file or folder on the way to path that is a link: the owner's review of path doesn't cover what it points to.
const linked = (root, path) => path.split("/").map((_, i, all) => all.slice(0, i + 1).join("/")).find((p) => lstatSync(join(root, p), { throwIfNoEntry: false })?.isSymbolicLink());
// Every other agent settings file in the repository, wherever it is: skills, agents, hooks, a second tool's, a subfolder's.
export function otherFiles(root, compared = []) {
  let all = [];
  try { all = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 28 }).split("\0"); } catch { return []; }   // not a repository yet
  return all.filter((f) => (/(^|\/)\.(claude|codex)(\/|$)/i.test(f) || /\/\.mcp\.json$/i.test(f)) && !f.startsWith(".playbook/") && !compared.includes(f)).sort();
}
const answers = (text) => /(^|[\n{,])\s*(?:\?\s+)?(?:[!&]\S{0,200}\s+){0,3}["']?PermissionRequest["']?\s*(?:#[^\n]*\s*)?:/.test(/^\ufeff?---[ \t]*\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? "");
// Is text what base (a sha256 in the project's record) was taken from? Either kind of line ending will do.
const matches = (text, base) => { const lf = text.replaceAll("\r\n", "\n"); return [lf, lf.replaceAll("\n", "\r\n")].some((t) => createHash("sha256").update(t).digest("hex") === base); };

// Everything guard:agent-limits fails on, for a project whose record has agentLimits on.
export function limitProblems(root, record) {
  if (record.optIns?.agentLimits !== true) return [];
  const problems = [], ai = record.adapters?.ai, read = (p) => readFileSync(join(root, p), "utf8");
  if (record.optIns.controlFiles !== true) problems.push("optIns.agentLimits needs optIns.controlFiles: without the owner's review, an agent can change its own limits");
  if (!known(ai)) return [...problems, `.playbook.json: adapters.ai is ${show(ai ?? null)}, not one of ${Object.keys(SHIPPED).join(", ")}`];
  for (const [path, copy] of Object.entries(SHIPPED[ai])) {
    const absent = [path, copy].filter((p) => !existsSync(join(root, p)));
    const link = linked(root, path) ?? linked(root, copy);
    if (link) problems.push(`${link} is a link, and the owner's review doesn't cover what it points to: put the file itself there`);
    else if (absent.length) problems.push(...absent.map((p) => `${p} is missing: ${APPLY}`));
    else if (!matches(read(copy), record.files?.[copy]?.base)) problems.push(`${copy} isn't the copy the playbook shipped, so nothing can be compared with it: delete it and ${APPLY}`);
    else problems.push(...(ai === "claude" ? claudeProblems : codexProblems)(path, read(path), read(copy)));
  }
  const others = otherFiles(root, Object.keys(SHIPPED[ai]));
  for (const l of new Set(others.map((f) => linked(root, f)).filter(Boolean))) problems.push(`${l} is a link, and the owner's review doesn't cover what it points to: put the files themselves there`);
  for (const f of others) if (f.endsWith(".md") && !linked(root, f) && existsSync(join(root, f)) && answers(read(f))) problems.push(`${f}: remove the PermissionRequest hook: such a hook can answer a permission prompt in the owner's place`);
  if (linked(root, ".mcp.json")) problems.push(".mcp.json is a link, and the owner's review doesn't cover what it points to: put the file itself there");
  else if (existsSync(join(root, ".mcp.json")) && !isObject(parse(read(".mcp.json"))?.mcpServers)) problems.push(".mcp.json: has no mcpServers object that can be read, so its servers can't be listed: fix it");
  return problems;
}

// For the owner's review: every way own differs from shipped, one line each. Text from the config is shown as data.
const code = (s) => {
  const t = [...s.replaceAll("`", "'").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/[\p{Surrogate}\u200b-\u200f\u202a-\u202e\u2066-\u2069]/gu, "\ufffd")];
  return `\`${t.length > 200 ? `${t.slice(0, 200).join("")}… (${t.length} characters in all)` : t.join("")}\``;
};
export function differences(own, shipped, at = "") {
  const out = [], name = (k) => at ? `${at}.${k}` : k;
  for (const k of [...new Set([...Object.keys(own), ...Object.keys(shipped)])].sort()) {
    const a = own_(own, k), b = own_(shipped, k), n = code(name(k));
    if (isObject(a) && (isObject(b) || b === undefined) && Object.keys(a).length) out.push(...differences(a, b ?? {}, name(k)));
    else if (Array.isArray(a) && (Array.isArray(b) || b === undefined) && (a.length || b === undefined)) {
      const has = (list, v) => list.some((x) => show(x) === show(v));
      out.push(...a.filter((v) => !has(b ?? [], v)).map((v) => `${n} adds ${code(show(v))}`), ...(b ?? []).filter((v) => !has(a, v)).map((v) => `${n} lacks ${code(show(v))}`));
      if (!a.length) out.push(`${n} adds an empty list`);
    } else if (b === undefined) out.push(`${n} is ${code(show(a))}`);
    else if (a === undefined) out.push(`${n} is missing`);
    else if (show(a) !== show(b)) out.push(`${n} is ${code(show(a))}, not ${code(show(b))}`);
  }
  return out;
}
export function codexDifferences(path, text, shippedText) {
  const own = lines(text, path), shipped = lines(shippedText, path);
  const out = [...own.filter((l) => !shipped.includes(l)).map((l) => `adds ${code(l)}`), ...shipped.filter((l) => !own.includes(l)).map((l) => `lacks ${code(l)}`)];
  return own.some((l) => !shipped.includes(l)) ? [...out, "beyond the playbook's lines, the rest wasn't read"] : out;
}
// One line for each server in .mcp.json. An address loses its sign-in and query, which can hold a secret.
export function servers(text) {
  const all = parse(text)?.mcpServers;
  if (!isObject(all)) return ["can't be read"];
  return Object.keys(all).sort().map((k) => {
    const s = isObject(all[k]) ? all[k] : {};
    const runs = [s.command, ...(Array.isArray(s.args) ? s.args : [])].filter((x) => typeof x === "string").join(" ");
    const how = [runs && code(runs), typeof s.url === "string" && code(s.url.replace(/[?#].*$/s, "").replace(/^([\w+.-]+:\/\/)[^/\\]*@/, "$1").replace(/^([\w+.-]+:\/\/)[^/\\[]*:(?![0-9]*([/\\]|$)).*$/s, "$1… (can't be read)")), s.headersHelper !== undefined && `runs ${code(show(s.headersHelper))} for its headers`, isObject(s.env) && Object.keys(s.env).length && `sets ${code(Object.keys(s.env).sort().join(", "))}`].filter(Boolean);
    return `server ${code(k)}: ${how.join(", ") || "nothing it runs is named"}`;
  });
}

// The Check summary's section (Markdown).
export function limitsSummary(root, record) {
  const out = [], ai = record?.adapters?.ai, at = (p) => join(root, p), read = (p) => readFileSync(at(p), "utf8");
  if (record?.optIns?.agentLimits !== true) out.push("Off: `optIns.agentLimits` isn't on in `.playbook.json`.");
  else if (!known(ai)) out.push(`\`adapters.ai\` is ${code(show(ai ?? null))}, which the playbook doesn't know.`);
  else if (!Object.keys(SHIPPED[ai]).length) out.push(`Nothing to check: the \`${ai}\` adapter ships no config.`);
  else for (const [path, copy] of Object.entries(SHIPPED[ai])) {
    if (!existsSync(at(path)) || !existsSync(at(copy))) { out.push(`\`${path}\`: the file or the playbook's copy of it is missing.`); continue; }
    const own = read(path), shipped = read(copy);
    let diff;
    try { diff = ai === "claude" ? differences(parse(own), parse(shipped)) : codexDifferences(path, own, shipped); } catch { diff = ["can't be read"]; }   // not an object, or nested too deep
    out.push(...(diff.length ? diff.map((d) => `\`${path}\`: ${d}`) : [`\`${path}\`: the same as the playbook's.`]));
    if (diff.length && ai === "claude") out.push(`\`${path}\`: the types of added settings aren't all checked, and one wrong type can switch off the whole file: \`claude doctor\` says so.`);
  }
  const compared = record?.optIns?.agentLimits === true && known(ai) ? Object.keys(SHIPPED[ai]) : [];
  for (const f of otherFiles(root, compared)) out.push(`${code(f)}: not the playbook's, and not read.${f.endsWith("settings.local.json") ? " It outranks the shared settings file." : ""}`);
  if (existsSync(at(".mcp.json"))) out.push(...servers(read(".mcp.json")).map((s) => `\`.mcp.json\`: ${s}`));
  return ["### The agent's limits", out.map((l) => `- ${l}`).join("\n")].join("\n\n");
}
