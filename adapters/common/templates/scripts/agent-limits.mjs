// The agent's limits (playbook: ADR-0002 rule 3): does the project's own AI tool config still hold every limit the
// playbook ships? Used by tests/agent-limits.test.mjs (guard:agent-limits) and the Check workflow's summary
// (scripts/playbook-guards.mjs). The shipped copy it compares with is under tests/agent-limits/; both arrive with the
// agentLimits opt-in. The config catches mistakes and asks the owner; it isn't a security boundary.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Each AI adapter's config files, and the shipped copy of each.
export const SHIPPED = {
  claude: { ".claude/settings.json": "tests/agent-limits/claude-settings.json" },
  codex: { ".codex/config.toml": "tests/agent-limits/codex-config.toml", ".codex/rules/playbook.rules": "tests/agent-limits/codex-playbook.rules" },
  generic: {},
};
// The control files that matter once the limits are on (guard:control-files only warns about them until then).
export const AGENT_CONTROL_FILES = [".claude/", ".codex/", ".mcp.json", "AGENTS.md", "scripts/agent-limits.mjs"];
export const TURN_ON = `set optIns.controlFiles and optIns.agentLimits to true in .playbook.json, give the owner a line in .github/CODEOWNERS for each of ${AGENT_CONTROL_FILES.map((f) => `/${f}`).join(", ")}, then run node scripts/playbook-drift.mjs --playbook <dir> --apply`;
const APPLY = "run node scripts/playbook-drift.mjs --playbook <dir> --apply: it writes the file (the owner runs it, if the agent's own limits forbid the write)";

const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const parse = (text) => { try { const v = JSON.parse(text); return isObject(v) ? v : null; } catch { return null; } };
// The same value always prints the same way, whatever order its keys are in.
const sorted = (v) => Array.isArray(v) ? v.map(sorted) : isObject(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v;
const show = (v) => JSON.stringify(sorted(v));

// What the shipped Claude config has that this one lacks, as JSON to merge in: deny and ask rules, the sandbox's on/off
// values, and the credential files and variables it hides. {} when nothing is missing.
export function missingFrom(own, shipped) {
  const add = {}, list = (v) => Array.isArray(v) ? v : [];
  for (const k of ["deny", "ask"]) {
    const gone = list(shipped.permissions?.[k]).filter((r) => !r.includes("(!") && !list(own.permissions?.[k]).includes(r));
    if (gone.length) (add.permissions ??= {})[k] = gone;
  }
  for (const [k, v] of Object.entries(shipped.sandbox ?? {})) if (typeof v === "boolean" && own.sandbox?.[k] !== v) (add.sandbox ??= {})[k] = v;
  for (const [k, id] of [["files", "path"], ["envVars", "name"]]) {
    const hidden = list(own.sandbox?.credentials?.[k]);
    const gone = list(shipped.sandbox?.credentials?.[k]).filter((s) => !hidden.some((h) => h?.[id] === s[id] && h?.mode === s.mode));
    if (gone.length) ((add.sandbox ??= {}).credentials ??= {})[k] = gone;
  }
  return add;
}

export function claudeProblems(path, text, shippedText) {
  const own = parse(text), shipped = parse(shippedText);
  if (!own) return [`${path}: isn't a JSON object, so none of its limits apply: fix it`];
  const problems = [], P = own.permissions ?? {}, rules = (k) => Array.isArray(P[k]) ? P[k].filter((r) => typeof r === "string") : [];
  for (const k of ["deny", "ask", "allow"]) if (P[k] !== undefined && !(Array.isArray(P[k]) && P[k].every((r) => typeof r === "string"))) problems.push(`${path}: permissions.${k} isn't a list of rules`);
  const add = missingFrom(own, shipped);
  if (Object.keys(add).length) problems.push(`${path}: a limit is missing. Merge this in: ${JSON.stringify(add)}`);
  for (const k of ["deny", "ask"]) for (const r of rules(k)) if (r.includes("(!") && !(shipped.permissions?.[k] ?? []).includes(r)) problems.push(`${path}: remove ${show(r)} from permissions.${k}: it lets through what a rule above it stops`);
  for (const r of rules("allow")) if (/^mcp__.*production/i.test(r)) problems.push(`${path}: remove ${show(r)} from permissions.allow: the owner says yes to each production action`);
  const out = own.sandbox?.excludedCommands;
  for (const c of Array.isArray(out) ? out : []) if (typeof c === "string" && c.trim().startsWith("*")) problems.push(`${path}: remove ${show(c)} from sandbox.excludedCommands: it lets every command run outside the sandbox`);
  if (own.hooks?.PermissionRequest !== undefined) problems.push(`${path}: remove hooks.PermissionRequest: such a hook can answer a permission prompt in the owner's place`);
  return problems;
}

// Codex's formats aren't parsed: each shipped line must still be there as a line of its own.
const lines = (text) => text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
export function codexProblems(path, text, shippedText) {
  const own = lines(text), gone = lines(shippedText).filter((l) => !own.includes(l));
  return gone.length ? [`${path}: a limit is missing. Add ${gone.length === 1 ? "this line" : "these lines"} where the playbook's file has ${gone.length === 1 ? "it" : "them"}: ${gone.join(" | ")}`] : [];
}

// Everything guard:agent-limits fails on, for a project whose record has agentLimits on.
export function limitProblems(root, record) {
  if (record.optIns?.agentLimits !== true) return [];
  const problems = [], ai = record.adapters?.ai, read = (p) => readFileSync(join(root, p), "utf8");
  if (record.optIns.controlFiles !== true) problems.push("optIns.agentLimits needs optIns.controlFiles: without the owner's review, an agent can change its own limits");
  if (!Object.hasOwn(SHIPPED, ai ?? "")) return [...problems, `.playbook.json: adapters.ai is ${show(ai ?? null)}, not one of ${Object.keys(SHIPPED).join(", ")}`];
  for (const [path, copy] of Object.entries(SHIPPED[ai])) {
    const absent = [path, copy].filter((p) => !existsSync(join(root, p)));
    if (absent.length) problems.push(...absent.map((p) => `${p} is missing: ${APPLY}`));
    else problems.push(...(ai === "claude" ? claudeProblems : codexProblems)(path, read(path), read(copy)));
  }
  if (existsSync(join(root, ".mcp.json")) && !isObject(parse(read(".mcp.json"))?.mcpServers)) problems.push(".mcp.json: has no mcpServers object that can be read, so its servers can't be listed: fix it");
  return problems;
}

// For the owner's review: every way own differs from shipped, one line each. Text from the config is shown as data.
const code = (s) => { const t = s.replaceAll("`", "'").replace(/[\u0000-\u001f\u007f]/g, " "); return `\`${t.length > 200 ? `${t.slice(0, 200)}…` : t}\``; };
export function differences(own, shipped, at = "") {
  const out = [], name = (k) => at ? `${at}.${k}` : k;
  for (const k of [...new Set([...Object.keys(own), ...Object.keys(shipped)])].sort()) {
    const a = own[k], b = shipped[k], n = code(name(k));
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
export function codexDifferences(text, shippedText) {
  const own = lines(text), shipped = lines(shippedText);
  const out = [...own.filter((l) => !shipped.includes(l)).map((l) => `adds ${code(l)}`), ...shipped.filter((l) => !own.includes(l)).map((l) => `lacks ${code(l)}`)];
  return own.some((l) => !shipped.includes(l)) ? [...out, "beyond the playbook's lines, the rest wasn't read"] : out;
}
// One line for each server in .mcp.json. An address loses its sign-in and query, which can hold a secret.
export function servers(text) {
  const all = parse(text)?.mcpServers;
  if (!isObject(all)) return ["can't be read"];
  return Object.keys(all).sort().map((k) => {
    const s = isObject(all[k]) ? all[k] : {};
    const how = typeof s.url === "string" ? s.url.replace(/^([\w+.-]+:\/\/)[^/@]*@/, "$1").replace(/[?#].*$/s, "") : [s.command, ...(Array.isArray(s.args) ? s.args : [])].filter((x) => typeof x === "string").join(" ");
    return `server ${code(k)}: ${code(how || "nothing it runs is named")}`;
  });
}

// The Check summary's section (Markdown).
export function limitsSummary(root, record) {
  const out = [], ai = record?.adapters?.ai, at = (p) => join(root, p), read = (p) => readFileSync(at(p), "utf8");
  if (record?.optIns?.agentLimits !== true) out.push("Off: `optIns.agentLimits` isn't on in `.playbook.json`.");
  else if (!Object.hasOwn(SHIPPED, ai ?? "")) out.push(`\`adapters.ai\` is ${code(show(ai ?? null))}, which the playbook doesn't know.`);
  else if (!Object.keys(SHIPPED[ai]).length) out.push(`Nothing to check: the \`${ai}\` adapter ships no config.`);
  else for (const [path, copy] of Object.entries(SHIPPED[ai])) {
    if (!existsSync(at(path)) || !existsSync(at(copy))) { out.push(`\`${path}\`: the file or the playbook's copy of it is missing.`); continue; }
    const own = read(path), shipped = read(copy);
    const diff = ai === "claude" ? (parse(own) ? differences(parse(own), parse(shipped)) : ["can't be read"]) : codexDifferences(own, shipped);
    out.push(...(diff.length ? diff.map((d) => `\`${path}\`: ${d}`) : [`\`${path}\`: the same as the playbook's.`]));
  }
  if (existsSync(at(".claude/settings.local.json"))) out.push("`.claude/settings.local.json` is in the repository: it outranks the shared file, and nothing here checks it.");
  if (existsSync(at(".codex"))) for (const f of readdirSync(at(".codex"), { recursive: true, withFileTypes: true })) {
    const p = join(f.parentPath ?? f.path, f.name).slice(root.length).replace(/^[\\/]+/, "").replaceAll("\\", "/");
    if (f.isFile() && !Object.hasOwn(SHIPPED.codex, p)) out.push(`${code(p)}: not the playbook's, and not read.`);
  }
  if (existsSync(at(".mcp.json"))) out.push(...servers(read(".mcp.json")).map((s) => `\`.mcp.json\`: ${s}`));
  return ["### The agent's limits", out.map((l) => `- ${l}`).join("\n")].join("\n\n");
}
