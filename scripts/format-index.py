#!/usr/bin/env python3
"""Rewrite index.json with one line per entry (the Level 0 budget counts lines). Run after editing it by hand."""
import json, os
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
d = json.load(open("index.json"))
out = ["{"]
keys = list(d)
for i, k in enumerate(keys):
    v, end = d[k], "," if i < len(keys) - 1 else ""
    if isinstance(v, list):
        out.append(f'  {json.dumps(k)}: [' + ("" if v else f"]{end}"))
        for j, e in enumerate(v):
            out.append("    " + json.dumps(e, ensure_ascii=False) + ("," if j < len(v) - 1 else ""))
        if v: out.append(f"  ]{end}")
    else:
        out.append(f"  {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}{end}")
out.append("}")
open("index.json", "w").write("\n".join(out) + "\n")
