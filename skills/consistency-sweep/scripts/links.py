#!/usr/bin/env python3
"""Links, anchors and backticked repo paths in a repository's Markdown files that don't resolve.

    python3 links.py <repo>        run it from outside the repo; prints one line per problem, exits 1 if there are any

It reads inline links (with titles and <angle brackets>), reference links, HTML links and images, and
`path:line`, decodes %20, numbers repeated headings the way code hosts do, and ignores fenced code. It never opens anything outside the repo and never uses the network.
"""
import html, os, re, sys
from urllib.parse import unquote

SKIP = {"node_modules", ".git", ".venv", "venv"}                                     # at any depth
SKIP_AT_ROOT = {"dist", "build", "vendor", "target", ".playbook"}
PATHS = re.compile(r"`((?:docs|scripts|src|db|tests|data|supabase|worker|config|assets|\.github)/[\w./-]+)(?:(?::|#L)(\d+)(?:-L?(\d+)|:\d+)?)?`")
ATTRIBUTES = r"((?:\s+[\w:-]+(?:\s*=\s*(?:\"[^\"]*\"|'[^']*'|[^\s\"'>]+))?)*)\s*/?>"
TAG, ANY_TAG = re.compile(r"<(?:a|img|source|video)\b" + ATTRIBUTES, re.I), re.compile(r"<[a-z]\w*" + ATTRIBUTES, re.I)
IDS = re.compile(r"\s(?:id|name)\s*=\s*(?:\"([^\"]*)\"|'([^']*)'|([^\s\"'>]+))", re.I)
ADDRESS = re.compile(r"\s(?:href|src|poster)\s*=\s*(?:\"([^\"]*)\"|'([^']*)'|([^\s\"'>]+))", re.I)
LINK = re.compile(r"\]\(\s*(?:<([^>\n]*)>|((?:[^()\s]|\([^()\s]*\))*))(?:\s+(?:\"[^\"]*\"|'[^']*'|\([^)]*\)))?\s*\)")
REFERENCE = re.compile(r"^ {0,3}\[[^\]\n^][^\]\n]*\]:\s*(?:<([^>\n]*)>|(\S+))", re.M)


def read(path):
    with open(path, encoding="utf-8", errors="replace") as f: return f.read()


def prose(text):
    """The text without fenced code (``` or ~~~) and without HTML comments."""
    out, fence = [], None
    for line in text.split("\n"):
        m = re.match(r"\s*(`{3,}|~{3,})", line)
        if fence:
            if m and m.group(1)[0] == fence[0] and len(m.group(1)) >= len(fence) and not line.strip().strip(fence[0]): fence = None
        elif m: fence = m.group(1)
        else: out.append(line)
    return re.sub(r"<!--.*?-->", "", "\n".join(out), flags=re.S)


def anchors(text):
    seen, out = {}, {"".join(m) for attrs in ANY_TAG.findall(text) for m in IDS.findall(attrs)}
    for h, under in re.findall(r"^ {0,3}#{1,6}[ \t]+(.*?)[ \t]*#*[ \t]*$|^ {0,3}(\S[^\n]*)\n {0,3}(?:=+|-{2,})[ \t]*$", text, re.M):
        h = h or under
        h = re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", h)
        s = re.sub(r"[^\w\- ]", "", re.sub(r"[`*~]", "", h).strip().lower()).replace(" ", "-")
        n = seen.get(s, 0); seen[s] = n + 1
        out.add(f"{s}-{n}" if n else s)
    return {a.lower() for a in out}


def html_links(text):
    """The addresses in HTML links and images, in the same shape as LINK's matches. Skips code made by indenting."""
    kept, code, blank, listed = [], False, True, False
    for line in text.split("\n"):
        if re.match(r" {0,3}(?:[-*+]|\d+[.)])\s", line): listed = True          # indented text under a list item isn't code
        elif re.match(r"\S", line): listed = False
        code = bool(re.match(r"(?: {4}|\t)", line)) and (blank or code) and not listed; blank = not line.strip()
        if not code: kept.append(line)
    text = "\n".join(kept)
    return [(html.unescape("".join(m)), "") for attrs in TAG.findall(text) for m in ADDRESS.findall(attrs)]


def inside(root, path):
    """A real file that doesn't lead out of the repo through a symlink."""
    real, top = os.path.realpath(path), os.path.realpath(root)
    return os.path.isfile(real) and real.startswith(top + os.sep)


def problems(root):
    files = []
    for d, dirs, names in os.walk(root):
        dirs[:] = sorted(x for x in dirs if x not in SKIP and not (d == root and x in SKIP_AT_ROOT))
        files += [os.path.relpath(os.path.join(d, n), root) for n in sorted(names) if n.endswith(".md") and inside(root, os.path.join(d, n))]
    text = {os.path.normpath(f): prose(read(os.path.join(root, f))) for f in files}
    heads = {f: anchors(t) for f, t in text.items()}
    out = []
    for f, t in text.items():
        without_code = re.sub(r"(`+)(?!`).*?(?<!`)\1(?!`)", "", t)
        for a, b in LINK.findall(without_code) + REFERENCE.findall(without_code) + html_links(without_code):
            u = a or b
            if not u or re.match(r"[a-zA-Z][a-zA-Z0-9+.-]*:|//", u) or "{{" in u: continue
            p, _, anchor = u.partition("#"); p = unquote(p.split("?")[0])
            target = f if not p else os.path.normpath(p.lstrip("/") if p.startswith("/") else os.path.join(os.path.dirname(f), p))
            if target.startswith(".."): out.append((f, u, "points outside the repo")); continue
            if not os.path.exists(os.path.join(root, target)): out.append((f, u, "missing file"))
            elif anchor and not re.fullmatch(r"L\d+(?:-L?\d+)?", anchor) and target in heads and unquote(anchor).lower() not in heads[target]: out.append((f, u, "missing anchor"))
        for p, first, last in PATHS.findall(t):
            p = p.rstrip(".,"); at = os.path.join(root, p)
            if not os.path.exists(at): out.append((f, p, "missing path"))
            elif first and inside(root, at) and int(last or first) > len(read(at).splitlines()): out.append((f, f"{p}:{last or first}", "past the end of the file"))
    return out


if __name__ == "__main__":
    if len(sys.argv) != 2 or not os.path.isdir(sys.argv[1]): sys.exit("usage: links.py <repo>")
    found = problems(sys.argv[1])
    for row in found: print(" | ".join(row))
    sys.exit(1 if found else 0)
