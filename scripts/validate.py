#!/usr/bin/env python3
"""Validate the playbook's machine-readable contracts. No dependencies.

    python3 scripts/validate.py                       skills, index, workflows, and the tool-free rule
    python3 scripts/validate.py --project <dir>       also a project's .playbook.json

Checks:
  1. every skills/<id>/skill.json against schemas/skill.schema.json; its id is its folder, its version the family's,
     the core/ paths and adapters it names exist, and every skill it composes with exists;
  2. index.json against schemas/index.schema.json; it lists every skill, with the purpose its contract states, and
     every path it names exists;
  3. every workflows/*.json against schemas/workflow.schema.json, naming only skills that exist;
  4. core/ and every SKILL.md name no vendor, tool brand or AI platform (those belong in adapters/).
It implements the subset of JSON Schema the schemas use: type, required, properties, additionalProperties, enum,
const, pattern, minLength, minItems, maxItems, minimum, maximum, items and local $ref.
"""
import glob, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
errors = []

# Names that tie text to one vendor, tool brand or AI platform. core/ and SKILL.md stay free of them.
VENDORS = re.compile(r"\b(claude|anthropic|cloudflare|wrangler|supabase|github|dependabot|playwright|openai|codex|gemini|copilot|vercel|netlify|aws|azure)\b", re.I)

TYPES = {"object": dict, "array": list, "string": str, "integer": int, "boolean": bool, "number": (int, float)}


def check(value, schema, root, where):
    if "$ref" in schema:
        name = schema["$ref"].split("/")[-1]
        return check(value, root["$defs"][name], root, where)
    t = schema.get("type")
    if t and not (isinstance(value, TYPES[t]) and not (t == "integer" and isinstance(value, bool))):
        errors.append(f"{where}: expected {t}"); return
    if "const" in schema and value != schema["const"]: errors.append(f"{where}: must be {schema['const']!r}")
    if "enum" in schema and value not in schema["enum"]: errors.append(f"{where}: {value!r} not one of {schema['enum']}")
    if isinstance(value, str):
        if "pattern" in schema and not re.search(schema["pattern"], value): errors.append(f"{where}: {value!r} doesn't match {schema['pattern']}")
        if len(value) < schema.get("minLength", 0): errors.append(f"{where}: too short")
    if isinstance(value, int) and not isinstance(value, bool):
        if "minimum" in schema and value < schema["minimum"]: errors.append(f"{where}: below {schema['minimum']}")
        if "maximum" in schema and value > schema["maximum"]: errors.append(f"{where}: above {schema['maximum']}")
    if isinstance(value, list):
        if len(value) < schema.get("minItems", 0): errors.append(f"{where}: needs at least {schema['minItems']} item(s)")
        if "maxItems" in schema and len(value) > schema["maxItems"]: errors.append(f"{where}: at most {schema['maxItems']} item(s)")
        for i, v in enumerate(value):
            if "items" in schema: check(v, schema["items"], root, f"{where}[{i}]")
    if isinstance(value, dict):
        for k in schema.get("required", []):
            if k not in value: errors.append(f"{where}: missing {k}")
        props = schema.get("properties", {})
        extra = schema.get("additionalProperties", True)
        for k, v in value.items():
            if k in props: check(v, props[k], root, f"{where}.{k}")
            elif extra is False: errors.append(f"{where}: unexpected field {k}")
            elif isinstance(extra, dict): check(v, extra, root, f"{where}.{k}")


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
    for a in glob.glob("adapters/*/*/"):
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

# 3. Workflows.
for p in sorted(glob.glob("workflows/*.json")):
    w = validate(p, "workflow")
    if isinstance(w, dict):
        if w.get("id") != os.path.basename(p)[:-5]: errors.append(f"{p}: id isn't its file name")
        for i, s in enumerate(w.get("steps", [])):
            if isinstance(s, dict) and s.get("skill") not in skill_ids: errors.append(f"{p}: step {i} names unknown skill {s.get('skill')!r}")

# 4. Tool-free core and procedures.
for f in sorted(glob.glob("core/**/*.md", recursive=True) + glob.glob("skills/*/SKILL.md")):
    for n, line in enumerate(open(f), 1):
        m = VENDORS.search(line)
        if m: errors.append(f"{f}:{n}: names {m.group(0)!r}; move tool-specific text to an adapter")

# Optional: a project's record.
if "--project" in sys.argv:
    d = sys.argv[sys.argv.index("--project") + 1]
    validate(os.path.join(d, ".playbook.json"), "project")

if errors:
    print("\n".join(errors)); sys.exit(1)
print(f"✓ contracts: {len(contracts)} skills, index, {len(glob.glob('workflows/*.json'))} workflows; core and procedures are tool-free")
