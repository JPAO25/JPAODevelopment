#!/usr/bin/env python3
"""Validate the playbook's machine-readable contracts. No dependencies.

    python3 scripts/validate.py                       skills, index, workflows, and the tool-free rule
    python3 scripts/validate.py --project <dir>       also a project's .playbook.json

Checks:
  1. every skills/<id>/skill.json against schemas/skill.schema.json; its id is its folder, its version the family's,
     the core/ paths and adapters it names exist, and every skill it composes with exists;
  2. index.json against schemas/index.schema.json: it lists every skill, profile and core standard, with the purpose
     each contract states, and every path it names exists; every stack adapter's adapter.json; every profile against
     schemas/profile.schema.json; and the context budgets of core/process/context-loading.md;
  3. every workflows/*.json against schemas/workflow.schema.json, naming only skills that exist;
  4. core/ and every SKILL.md name no vendor, tool brand or AI platform (those belong in adapters/), and no SKILL.md
     leans on one code host's or CI system's commands and fields;
  5. every SKILL.md's front matter is what a strict parser accepts, and skills/register.json holds a current row for
     every skill (scripts/skill_register.py, core/process/skill-quality.md).
It implements the subset of JSON Schema the schemas use: type, required, properties, additionalProperties, enum,
const, pattern, minLength, minItems, maxItems, minimum, maximum, items and local $ref.
"""
import glob, json, os, re, sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import guards  # noqa: E402  (the guard registries and the "Enforced by" grammar)
import skill_register  # noqa: E402  (the skills' register, front matter and cases)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROJECT = os.path.abspath(sys.argv[sys.argv.index("--project") + 1]) if "--project" in sys.argv else None
os.chdir(ROOT)
errors = []

VENDORS = guards.VENDORS


def check(value, schema, root, where):
    guards.schema_check(value, schema, root, where, errors)


def load(path):
    try:
        with open(path) as f: return json.load(f)
    except (OSError, ValueError) as e:
        errors.append(f"{path}: {e}"); return None


def validate(path, schema_name):
    schema, data = load(f"schemas/{schema_name}.schema.json"), load(path)
    if schema is not None and data is not None: check(data, schema, schema, path)
    return data


version = open("skills/project-playbook/VERSION").read().strip()
skill_ids = sorted(os.path.basename(d.rstrip("/")) for d in glob.glob("skills/*/"))
contracts = {}

# 1. Skill contracts.
for sid in skill_ids:
    p = f"skills/{sid}/skill.json"
    if not os.path.exists(p): errors.append(f"{p}: missing (every skill has a contract)"); continue
    c = validate(p, "skill")
    if not isinstance(c, dict): continue
    contracts[sid] = c
    if c.get("id") != sid: errors.append(f"{p}: id {c.get('id')!r} isn't its folder {sid!r}")
    if c.get("version") != version: errors.append(f"{p}: version {c.get('version')!r} isn't the family's {version}")
    for ctx in c.get("context", []):
        if ctx.startswith("core/") and not os.path.exists(ctx): errors.append(f"{p}: context {ctx} doesn't exist")
    for a in c.get("adapters", []):
        if not os.path.exists(a): errors.append(f"{p}: adapter {a} doesn't exist")
for sid, c in contracts.items():
    for rel in ("after", "before", "with"):
        for other in c.get("composition", {}).get(rel, []):
            if other not in skill_ids: errors.append(f"skills/{sid}/skill.json: composition.{rel} names unknown skill {other!r}")

# 2. The Level 0 index.
idx = validate("index.json", "index")
if isinstance(idx, dict):
    if idx.get("version") != version: errors.append(f"index.json: version {idx.get('version')!r} isn't {version}")
    listed = {e["id"]: e for e in idx.get("skills", []) if isinstance(e, dict) and "id" in e}
    for sid in skill_ids:
        if sid not in listed: errors.append(f"index.json: skill {sid} isn't listed")
        elif sid in contracts and listed[sid].get("purpose") != contracts[sid].get("purpose"):
            errors.append(f"index.json: {sid}'s purpose differs from skills/{sid}/skill.json (copy it across)")
    for sid in listed:
        if sid not in skill_ids: errors.append(f"index.json: lists {sid}, which has no folder in skills/")
    for kind in ("skills", "workflows", "standards", "adapters"):
        for e in idx.get(kind, []):
            if isinstance(e, dict) and "path" in e and not os.path.exists(e["path"]): errors.append(f"index.json: {kind} {e.get('id')}: {e['path']} doesn't exist")
    std_paths = {e.get("path") for e in idx.get("standards", []) if isinstance(e, dict)}
    for f in sorted(glob.glob("core/**/*.md", recursive=True)):
        if not f.endswith("README.md") and f not in std_paths: errors.append(f"index.json: standard {f} isn't listed")
    # Every standard is also in core/README.md's table, and in the project-playbook skill's "read this for that" table.
    core_index = open("core/README.md").read() if os.path.exists("core/README.md") else ""
    router = open("skills/project-playbook/SKILL.md").read() if os.path.exists("skills/project-playbook/SKILL.md") else ""
    for f in sorted(glob.glob("core/**/*.md", recursive=True)):
        if f.endswith("README.md"): continue
        rel = f[len("core/"):]
        if f"]({rel})" not in core_index: errors.append(f"core/README.md: standard {rel} isn't in its table")
        folder = os.path.dirname(f) + "/"
        if f not in router and f"`{folder}`" not in router and f"{os.path.basename(f)}" not in router: errors.append(f"skills/project-playbook/SKILL.md: nothing routes to {f}")
    for a in glob.glob("adapters/*/*/"):
        if a.startswith("adapters/common/"): continue   # templates every stack shares, not an adapter
        aid = "/".join(a.rstrip("/").split("/")[1:3])
        if aid not in {e.get("id") for e in idx.get("adapters", []) if isinstance(e, dict)}: errors.append(f"index.json: adapter {aid} isn't listed")

# 2b. Every stack adapter can scaffold and upgrade: adapter.json names its defaults, VERSION and files.json exist.
for a in sorted(glob.glob("adapters/stack/*/")):
    for need in ("adapter.json", "VERSION", "files.json", "templates"):
        if not os.path.exists(os.path.join(a, need)): errors.append(f"{a}: missing {need}")
    aj = load(os.path.join(a, "adapter.json")) if os.path.exists(os.path.join(a, "adapter.json")) else None
    if isinstance(aj, dict):
        d = aj.get("defaults") or {}
        if d.get("profile") not in ("lightweight", "standard", "advanced"): errors.append(f"{a}adapter.json: defaults.profile must be lightweight, standard or advanced")
        ad = d.get("adapters") or {}
        if ad.get("stack") != os.path.basename(a.rstrip("/")): errors.append(f"{a}adapter.json: defaults.adapters.stack must be {os.path.basename(a.rstrip('/'))!r}")
        for k in ("ci", "ai"):
            if not os.path.isdir(f"adapters/{k}/{ad.get(k)}"): errors.append(f"{a}adapter.json: defaults.adapters.{k} {ad.get(k)!r} has no folder in adapters/{k}/")

# 2b'. Guard registries (core/validation.md, "Writing a new guard test"): each stack's adapter.json maps every guard ID to
#      a sync file whose test is named for it, or to "none" with an allowed reason; index.json maps playbook guards to the
#      script that prints them. Every "Enforced by" in core/ and in a stack's seeded ADRs starts with a registered ID or
#      "review", and every ID it cites is registered.
stacks = {}
for a in sorted(glob.glob("adapters/stack/*/")):
    s = os.path.basename(a.rstrip("/"))
    aj = validate(os.path.join(a, "adapter.json"), "adapter") if os.path.exists(os.path.join(a, "adapter.json")) else None
    fj = load(os.path.join(a, "files.json")) if os.path.exists(os.path.join(a, "files.json")) else None
    stacks[s] = {"guards": (aj or {}).get("guards") or {}, "sync": {e["dest"]: e["src"] for e in (fj or {}).get("files", []) if e.get("mode") == "sync"}}
def _read(stack, path):
    f = f"adapters/stack/{stack}/templates/{path}" if stack else path
    return open(f).read() if os.path.isfile(f) else None
citations = []
for f in sorted(glob.glob("core/**/*.md", recursive=True)):
    md = open(f).read()
    errors.extend(guards.grammar_problems(f, md))
    citations += [(f"{f}:{n}", g, None) for n, g in guards.cited(md)]
for s in stacks:
    # Every ADR the stack scaffolds, including the ones it shares from adapters/common/templates.
    entries = (load(f"adapters/stack/{s}/files.json") or {}).get("files", [])
    for f in sorted({os.path.normpath(f"adapters/stack/{s}/templates/{e['src']}") for e in entries
                     if e.get("dest", "").startswith("docs/adr/") and e["dest"].endswith(".md")}):
        md = open(f).read()
        errors.extend(guards.grammar_problems(f, md))
        citations += [(f"{f}:{n}", g, s) for n, g in guards.cited(md)]
# 2b''. Opt-ins and control files (core/process/playbook-versions.md): each stack's playbook-guards script carries the
#       same top-level keys and opt-ins as project.schema.json, and the same control files as its adapter.json; a Node
#       stack lists package.json (its check script); a new scaffold's opt-ins are valid project opt-ins.
pschema = load("schemas/project.schema.json") or {}
want_top = sorted(pschema.get("properties", {}))
want_opt = {k: ("boolean" if v.get("type") == "boolean" else "integer") for k, v in pschema.get("properties", {}).get("optIns", {}).get("properties", {}).items()}
if pschema.get("additionalProperties") is not False: errors.append("schemas/project.schema.json: the top level needs additionalProperties: false (an unknown key fails)")
for s in stacks:
    a = f"adapters/stack/{s}"
    aj = load(f"{a}/adapter.json") or {}
    mods = [m for m in (f"{a}/templates/scripts/playbook-guards.mjs", f"{a}/templates/scripts/playbook_guards.py") if os.path.exists(m)]
    if len(mods) != 1: errors.append(f"{a}: needs exactly one playbook-guards script in templates/scripts/"); continue
    src = open(mods[0]).read()
    lst = lambda name: re.findall(r'"([^"]+)"', (re.search(name + r"\s*=\s*\[(.*?)\]", src, re.S) or re.search("x(y)", "xy")).group(1))
    if sorted(lst("TOP_LEVEL")) != want_top: errors.append(f"{mods[0]}: TOP_LEVEL {sorted(lst('TOP_LEVEL'))} isn't project.schema.json's top-level keys {want_top}")
    got_opt = dict(re.findall(r'"?(\w+)"?\s*:\s*"(boolean|integer)"', (re.search(r"OPT_INS\s*=\s*\{(.*?)\}", src, re.S) or re.search("x(y)", "xy")).group(1)))
    if got_opt != want_opt: errors.append(f"{mods[0]}: OPT_INS {got_opt} isn't project.schema.json's optIns {want_opt}")
    if lst("CONTROL_FILES") != aj.get("controlFiles"): errors.append(f"{mods[0]}: CONTROL_FILES differs from {a}/adapter.json controlFiles")
    if mods[0].endswith(".mjs") and "package.json" not in (aj.get("controlFiles") or []): errors.append(f"{a}/adapter.json: a Node stack's control files include package.json (its check script)")
    # A key a minor release adds may be missing from REQUIRED until the next major; a required one is always scaffolded.
    if not lst("REQUIRED") or not set(lst("REQUIRED")) <= set(aj.get("optIns") or {}): errors.append(f"{mods[0]}: REQUIRED {lst('REQUIRED')} isn't within {a}/adapter.json optIns: a new scaffold sets every required key")
    for k, v in (aj.get("optIns") or {}).items():
        if k not in want_opt or (want_opt[k] == "boolean") != isinstance(v, bool) or (want_opt[k] == "integer" and not (isinstance(v, int) and not isinstance(v, bool) and v >= 1)):
            errors.append(f"{a}/adapter.json: optIns.{k}={v!r} isn't a valid opt-in ({want_opt})")
    if not all(k in (aj.get("optIns") or {}) for k in ("controlFiles", "dependencyGuard")): errors.append(f"{a}/adapter.json: a new scaffold opts into controlFiles and dependencyGuard")

errors.extend(guards.registry_problems(stacks, (idx or {}).get("guards") or {}, citations, _read))

# 2c. Adoption profiles: each matches its schema, names only real skills, and is in the index.
profile_ids = []
for p in sorted(glob.glob("profiles/*.json")):
    pr = validate(p, "profile")
    if not isinstance(pr, dict): continue
    profile_ids.append(pr.get("id"))
    if pr.get("id") != os.path.basename(p)[:-5]: errors.append(f"{p}: id isn't its file name")
    if pr.get("version") != version: errors.append(f"{p}: version {pr.get('version')!r} isn't the family's {version}")
    for sid in pr.get("skills", []):
        if sid not in skill_ids: errors.append(f"{p}: names unknown skill {sid!r}")
if isinstance(idx, dict):
    listed_profiles = {e.get("id") for e in idx.get("profiles", []) if isinstance(e, dict)}
    for pid in profile_ids:
        if pid not in listed_profiles: errors.append(f"index.json: profile {pid} isn't listed")
for a in sorted(glob.glob("adapters/stack/*/files.json")):
    for e in (load(a) or {}).get("files", []):
        for pid in e.get("profiles", []):
            if pid not in profile_ids: errors.append(f"{a}: {e.get('dest')} names unknown profile {pid!r}")

# 2d. Context budgets (core/process/context-loading.md): Level 0, and Levels 1 and 2 for each skill.
LEVEL0, LEVEL1, LEVEL2 = 150, 300, 200
lines = lambda f: sum(1 for _ in open(f))
if os.path.exists("index.json") and lines("index.json") > LEVEL0: errors.append(f"index.json: {lines('index.json')} lines, over the Level 0 budget of {LEVEL0}")
for sid, c in contracts.items():
    l1 = lines("core/principles.md") + sum(lines(p) for p in c.get("context", []) if p.startswith("core/") and os.path.isfile(p) and p != "core/principles.md")
    if any(p.startswith("core/") and os.path.isdir(p) for p in c.get("context", [])): errors.append(f"skills/{sid}/skill.json: context names a whole folder; list the files it needs (use \"package\" for packaging)")
    if l1 > LEVEL1: errors.append(f"skills/{sid}: Level 1 is {l1} lines (principles + context), over the budget of {LEVEL1}")
    l2 = lines(f"skills/{sid}/SKILL.md") + lines(f"skills/{sid}/skill.json")
    if l2 > LEVEL2: errors.append(f"skills/{sid}: Level 2 is {l2} lines (SKILL.md + skill.json), over the budget of {LEVEL2}")

# 2e. One copy of each template: a file every stack scaffolds the same lives once in adapters/common/templates/ and
#     each files.json names it there, so a fix reaches every stack. Two stack templates with the same bytes is a copy
#     to move there; a shared template no stack uses is dead.
seen = {}
for f in sorted(glob.glob("adapters/stack/*/templates/**/*", recursive=True) + glob.glob("adapters/common/templates/**/*", recursive=True)):
    if os.path.isfile(f) and os.path.getsize(f) > 0:
        seen.setdefault(open(f, "rb").read(), []).append(f)
for copies in seen.values():
    if len(copies) > 1: errors.append(f"duplicate templates {', '.join(copies)}: keep one in adapters/common/templates/ and point each files.json at it")
used = {os.path.normpath(f"adapters/stack/{s}/templates/{e['src']}") for s in stacks for e in (load(f"adapters/stack/{s}/files.json") or {}).get("files", [])}
for f in sorted(glob.glob("adapters/common/templates/**/*", recursive=True)):
    if os.path.isfile(f) and os.path.normpath(f) not in used: errors.append(f"{f}: no stack's files.json uses this shared template")

# 3. Workflows: each matches its schema, names only real skills, depends only on earlier steps, and is in the index.
listed_workflows = {e.get("id") for e in (idx or {}).get("workflows", []) if isinstance(e, dict)} if isinstance(idx, dict) else set()
for p in sorted(glob.glob("workflows/*.json")):
    w = validate(p, "workflow")
    if isinstance(w, dict):
        if w.get("id") not in listed_workflows: errors.append(f"index.json: workflow {w.get('id')} isn't listed")
        if os.path.exists("workflows/README.md") and f"`{w.get('id')}`" not in open("workflows/README.md").read(): errors.append(f"workflows/README.md: doesn't list {w.get('id')}")
        if w.get("version") != version: errors.append(f"{p}: version {w.get('version')!r} isn't the family's {version}")
        if w.get("id") != os.path.basename(p)[:-5]: errors.append(f"{p}: id isn't its file name")
        steps = w.get("steps", [])
        for i, s in enumerate(steps):
            if isinstance(s, dict) and s.get("skill") not in skill_ids: errors.append(f"{p}: step {i} names unknown skill {s.get('skill')!r}")
            for d in (s.get("dependsOn", []) if isinstance(s, dict) else []):
                if not (isinstance(d, int) and 0 <= d < i): errors.append(f"{p}: step {i} depends on {d!r}, which isn't an earlier step")
        for g in w.get("approvalGates", []):
            if isinstance(g, dict) and not (isinstance(g.get("before"), int) and 0 <= g["before"] < len(steps)): errors.append(f"{p}: an approval gate is before step {g.get('before')!r}, which doesn't exist")

# 4. Tool-free core and procedures.
for f in sorted(glob.glob("core/**/*.md", recursive=True) + glob.glob("skills/*/SKILL.md")):
    for n, line in enumerate(open(f), 1):
        m = VENDORS.search(line)
        if m: errors.append(f"{f}:{n}: names {m.group(0)!r}; move tool-specific text to an adapter")

for f in sorted(glob.glob("skills/*/SKILL.md")):
    text = open(f).read()
    for n, line in enumerate(text.split("\n"), 1):
        m = guards.HOST_TERMS.search(line)
        if m: errors.append(f"{f}:{n}: {m.group(0)!r} belongs to one code host, CI system or hosting platform; say what to do and put the command in an adapter")
    errors.extend(skill_register.front_matter_problems(f, text))
    # What the text sends an agent to must travel with the packaged skill (scripts/package.sh).
    c = contracts.get(os.path.basename(os.path.dirname(f)), {})
    carried = [p for p in c.get("context", []) if p.startswith("core/")] + c.get("package", [])
    for p in sorted(set(re.findall(r"`(core/[\w./-]+\.md)`", text))):
        if not any(p == q or (q.endswith("/") and p.startswith(q)) for q in carried): errors.append(f"{f}: names {p}, which its contract's context or package doesn't carry")
register_errors, register_warnings = skill_register.problems()
errors.extend(register_errors)

# 4b. No workflow runs two skills in the opposite order to the one their contracts state.
for p in sorted(glob.glob("workflows/*.json")):
    steps = (load(p) or {}).get("steps", [])
    for i, s in enumerate(steps):
        for d in s.get("dependsOn", []):
            if not (isinstance(d, int) and 0 <= d < i): continue
            a, b = steps[d].get("skill"), s.get("skill")
            comp = lambda x: contracts.get(x, {}).get("composition", {})
            if b in comp(a).get("after", []) or a in comp(b).get("before", []): errors.append(f"{p}: runs {a} before {b}, but a contract's composition says the opposite")

# 5. Every engineering and security standard (other than the baseline, which has a column for it) says what enforces it.
for f in sorted(glob.glob("core/engineering/*.md") + glob.glob("core/security/*.md")):
    if f.endswith("security-baseline.md"): continue
    if "\n## Enforced by\n" not in open(f).read(): errors.append(f"{f}: no '## Enforced by' section naming its guard test, or why it can't have one")

# Optional: a project's record.
if PROJECT:
    validate(os.path.join(PROJECT, ".playbook.json"), "project")

for w in register_warnings: print(f"! {w}")
if errors:
    print("\n".join(errors)); sys.exit(1)
print(f"✓ guard:contracts guard:enforced-by guard:budgets guard:tool-free guard:front-matter guard:skill-register — {len(contracts)} skills, {len(profile_ids)} profiles, index, {len(glob.glob('workflows/*.json'))} workflows; {len(set(g for st in stacks.values() for g in st['guards']))} project guards in {len(stacks)} stacks; context budgets met; core and procedures are tool-free")
