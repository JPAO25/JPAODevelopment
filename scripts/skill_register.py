#!/usr/bin/env python3
"""The skill register: why each skill exists, and that its text is the text last reviewed. No dependencies.

    python3 scripts/skill_register.py                                   check (validate.py runs this too)
    python3 scripts/skill_register.py --review ID --verdict improve --report docs/research/<file>.md
                                                                        record a finished review of ID as it is now
    python3 scripts/skill_register.py --wording ID --reason "fixed a typo"
                                                                        record an edit that changes nothing an agent does
    python3 scripts/skill_register.py --fix ID --reason "one defect, its case and its reviewer"
                                                                        record a small reviewed fix; the review dates stay

The standard is core/process/skill-quality.md. A row holds a fingerprint of the skill's files as last recorded, with the
playbook's version left out so a release doesn't change it. A changed skill fails the check until its row says why.
"""
import argparse, datetime, glob, hashlib, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REGISTER = "skills/register.json"
VERDICTS = ("keep", "improve", "merge", "split", "new")
MONTHS = {"T0": 12, "T1": 12, "T2": 6, "T3": 6}   # the longest time between reviews, by the skill's tier
TEXT = ("why", "measure", "report")
KEYS = {"id", "why", "measure", "verdict", "reviewed", "report", "nextReview", "wordingOnly", "lastFix", "fingerprint"}


def fingerprint(sid, root=ROOT):
    """One hash over the skill's files, except its version and changelog, with the family's version blanked out."""
    base = os.path.join(root, "skills", sid)
    version = open(os.path.join(root, "skills/project-playbook/VERSION")).read().strip().encode()
    h = hashlib.sha256()
    for d, dirs, names in os.walk(base):
        dirs[:] = sorted(x for x in dirs if x != "__pycache__")
        for n in sorted(names):
            if n in ("VERSION", "CHANGELOG.md", ".DS_Store"): continue
            p = os.path.join(d, n)
            data = open(p, "rb").read().replace(version, b"<version>")
            h.update(os.path.relpath(p, base).replace(os.sep, "/").encode() + b"\0" + hashlib.sha256(data).digest())
    return h.hexdigest()[:16]


def a_date(s):
    try: return datetime.date.fromisoformat(s) if isinstance(s, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", s) else None
    except ValueError: return None


def add_months(d, n):
    y, m = divmod(d.year * 12 + d.month - 1 + n, 12)
    return datetime.date(y, m + 1, min(d.day, 28))


def problems(root=ROOT, today=None):
    """(errors, warnings) for the register and the trigger and outcome cases."""
    today, errors, warnings = today or datetime.date.today(), [], []
    ids = sorted(os.path.basename(os.path.dirname(p)) for p in glob.glob(os.path.join(root, "skills/*/SKILL.md")))
    try: rows = json.load(open(os.path.join(root, REGISTER)))["skills"]
    except (OSError, ValueError, KeyError, TypeError) as e: return [f"{REGISTER}: can't be read ({e})"], []
    if not isinstance(rows, list) or not all(isinstance(r, dict) and isinstance(r.get("id"), str) for r in rows):
        return [f"{REGISTER}: skills must be a list of rows, each with an id"], []
    seen = [r["id"] for r in rows]
    for sid in ids:
        if seen.count(sid) != 1: errors.append(f"{REGISTER}: {sid} needs exactly one row (it has {seen.count(sid)})")
    for r in rows:
        sid, where = r["id"], f"{REGISTER}: {r['id']}"
        if sid not in ids: errors.append(f"{where} has no folder in skills/"); continue
        for k in sorted(set(r) - KEYS): errors.append(f"{where}: unknown field {k!r}")
        for k in TEXT:
            if not (isinstance(r.get(k), str) and r[k].strip()): errors.append(f"{where}: {k} is missing")
        if r.get("verdict") not in VERDICTS: errors.append(f"{where}: verdict must be one of {', '.join(VERDICTS)}")
        if isinstance(r.get("report"), str) and not os.path.isfile(os.path.join(root, r["report"])): errors.append(f"{where}: report {r['report']} doesn't exist")
        done, due = a_date(r.get("reviewed")), a_date(r.get("nextReview"))
        if not done or not due: errors.append(f"{where}: reviewed and nextReview must be dates (YYYY-MM-DD)")
        else:
            if done > today + datetime.timedelta(days=1): errors.append(f"{where}: reviewed {done} is in the future")
            try: tier = json.load(open(os.path.join(root, "skills", sid, "skill.json")))["guardrails"]["tier"]
            except (OSError, ValueError, KeyError, TypeError): tier = "T3"
            if due > add_months(done, MONTHS.get(tier, 6)): errors.append(f"{where}: nextReview {due} is more than {MONTHS.get(tier, 6)} months after the review ({tier})")
            if due < today: warnings.append(f"{sid}: its review was due {due} (the skill-review skill)")
        if r.get("fingerprint") != fingerprint(sid, root):
            errors.append(f"{where}: the skill changed since its row was recorded. After a review: scripts/skill_register.py --review {sid} --verdict … --report …; for a small fix or a wording-only edit: --fix or --wording {sid} --reason …")
    # Cases: well formed, about skills that exist, and every skill has a request that should load it.
    try: cases = json.load(open(os.path.join(root, "evals/triggers.json")))["cases"]
    except (OSError, ValueError, KeyError, TypeError) as e: return errors + [f"evals/triggers.json: can't be read ({e})"], warnings
    hit, seen_ids = set(), set()
    for c in cases if isinstance(cases, list) else []:
        if not (isinstance(c, dict) and isinstance(c.get("id"), str) and isinstance(c.get("request"), str) and c["request"].strip() and "expect" in c):
            errors.append(f"evals/triggers.json: a case needs id, request and expect: {str(c)[:80]}"); continue
        if not (c["expect"] is None or isinstance(c["expect"], str)):
            errors.append(f"evals/triggers.json: {c['id']}: expect is one skill's name, or null"); continue
        if c["id"] in seen_ids: errors.append(f"evals/triggers.json: {c['id']} is used twice")
        seen_ids.add(c["id"]); hit.add(c["expect"])
        if c["expect"] is not None and c["expect"] not in ids: errors.append(f"evals/triggers.json: {c['id']} expects unknown skill {c['expect']!r}")
    for sid in ids:
        if sid not in hit: errors.append(f"evals/triggers.json: no request should load {sid}")
    for d in sorted(glob.glob(os.path.join(root, "evals/*/*/"))):
        rel = os.path.relpath(d, root)
        if rel.split(os.sep)[1] not in ids: errors.append(f"{rel}: no skill has that name")
        try: c = json.load(open(os.path.join(d, "case.json")))
        except (OSError, ValueError) as e: errors.append(f"{rel}/case.json: can't be read ({e})"); continue
        if not (isinstance(c, dict) and all(isinstance(c.get(k), str) and c[k].strip() for k in ("about", "prompt"))
                and isinstance(c.get("assertions"), list) and len(c["assertions"]) >= 2 and all(isinstance(a, str) and a.strip() for a in c["assertions"])):
            errors.append(f"{rel}/case.json: needs about, prompt and at least two assertions")
    return errors, warnings


def front_matter_problems(path, text):
    """What a strict YAML parser would refuse, for the two one-line fields a skill has, and the published limits."""
    m = re.match(r"---\n(.*?)\n---\n", text, re.S)
    if not m: return [f"{path}: the front matter must start on line 1 and end with ---"]
    out, got = [], {}
    for line in m.group(1).split("\n"):
        k, sep, v = line.partition(": ")
        if not sep or not re.fullmatch(r"[a-z][a-z-]*", k): out.append(f"{path}: front matter line isn't 'key: value': {line[:60]}"); continue
        if k in got: out.append(f"{path}: {k} is given twice")
        v = v.strip()
        if v.startswith('"'):
            try: v = json.loads(v)
            except ValueError: out.append(f"{path}: {k} isn't a valid quoted string"); continue
        elif k == "description" or not re.fullmatch(r"[A-Za-z][\w.-]*", v) or v.lower() in ("yes", "no", "on", "off", "true", "false", "null", "y", "n"):
            out.append(f"{path}: {k} must be in double quotes (unquoted, YAML can read it as something else)")
        got[k] = v
    for k in ("name", "description"):
        if k not in got: out.append(f"{path}: the front matter has no {k}")
    if "name" in got and not re.fullmatch(r"(?=.{1,64}$)[a-z0-9]+(-[a-z0-9]+)*", str(got["name"])): out.append(f"{path}: name must be 1 to 64 lowercase letters, digits and single hyphens")
    if "description" in got and not 1 <= len(str(got["description"])) <= 1024: out.append(f"{path}: description must be 1 to 1024 characters")
    return out


def main():
    a = argparse.ArgumentParser(description="Check or update the skill register (core/process/skill-quality.md).")
    a.add_argument("--review", metavar="ID"); a.add_argument("--verdict", choices=VERDICTS); a.add_argument("--report")
    a.add_argument("--wording", metavar="ID"); a.add_argument("--fix", metavar="ID"); a.add_argument("--reason")
    o = a.parse_args()
    if o.review or o.wording or o.fix:
        if sum(map(bool, (o.review, o.wording, o.fix))) > 1: a.error("record one thing: a review, a small fix or a wording-only edit")
        if o.review and not (o.verdict and o.report): a.error("--review needs --verdict and --report")
        if not o.review and not (o.reason or "").strip(): a.error("--wording and --fix need --reason")
        path = os.path.join(ROOT, REGISTER); data = json.load(open(path)); sid = o.review or o.wording or o.fix
        row = next((r for r in data["skills"] if r["id"] == sid), None)
        if row is None: a.error(f"{sid} has no row in {REGISTER}: add one with why and measure first")
        if o.review:
            if not os.path.isfile(os.path.join(ROOT, o.report)): a.error(f"{o.report} doesn't exist")
            today = datetime.date.today()
            tier = json.load(open(os.path.join(ROOT, "skills", sid, "skill.json")))["guardrails"]["tier"]
            row.update(verdict=o.verdict, reviewed=str(today), report=o.report, nextReview=str(add_months(today, MONTHS[tier])))
            row.pop("wordingOnly", None); row.pop("lastFix", None)
        elif o.fix: row["lastFix"] = f"{datetime.date.today()}: {o.reason.strip()}"   # the review dates stay
        else: row["wordingOnly"] = o.reason.strip()
        row.pop("fingerprint", None); row["fingerprint"] = fingerprint(sid)
        with open(path, "w") as f: f.write(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
        print(f"{sid}: recorded"); return
    errors, warnings = problems()
    for w in warnings: print(f"! {w}")
    if errors: print("\n".join(errors)); sys.exit(1)
    print("✓ guard:skill-register")


if __name__ == "__main__": main()
