#!/usr/bin/env python3
"""guard:smoke-headers (ADR-0004 rule 10; REQ-010 AC-8): cloudflare-supabase's smoke test, run for real against a stand-in
browser. It passes a site with every header of baseline rule 12b, and fails one that lacks any of them, by name."""
import json
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPTS = os.path.join(ROOT, "adapters/stack/cloudflare-supabase/templates/scripts")
GOOD = {"x-content-type-options": "nosniff", "strict-transport-security": "max-age=31536000; includeSubDomains",
        "content-security-policy": "frame-ancestors 'self'", "permissions-policy": "camera=(), microphone=()"}
BROWSER = """const headers = JSON.parse(process.env.STUB_HEADERS), rev = process.env.STUB_REV;
let status = 200;
const page = {
  goto: async (u) => { status = u.includes("/no-such-page-") ? 404 : 200; return { ok: () => status === 200, status: () => status, allHeaders: async () => headers }; },
  content: async () => `<meta name="build-commit" content="${rev}">`, title: async () => "Example",
};
export const chromium = { launch: async () => ({ newContext: async () => ({ route: async () => {}, newPage: async () => page }), close: async () => {} }) };
"""


def main():
    tmp = tempfile.mkdtemp(prefix="smoke-")
    try:
        os.makedirs(os.path.join(tmp, "scripts"))
        for f in ("smoke.mjs", "site-headers.mjs"):
            shutil.copy(os.path.join(SCRIPTS, f), os.path.join(tmp, "scripts"))
        lib = os.path.join(tmp, "node_modules/playwright")
        os.makedirs(lib)
        with open(os.path.join(lib, "package.json"), "w") as h:
            json.dump({"name": "playwright", "version": "0.0.0", "type": "module", "exports": "./index.js"}, h)
        with open(os.path.join(lib, "index.js"), "w") as h:
            h.write(BROWSER)
        git = ["git", "-c", "user.name=t", "-c", "user.email=t@example.invalid"]
        for args in (["init", "-q"], ["commit", "-q", "--allow-empty", "-m", "x"]):
            subprocess.run([*git, *args], cwd=tmp, check=True, capture_output=True)
        rev = subprocess.run(["git", "rev-parse", "--short=8", "HEAD"], cwd=tmp, check=True, capture_output=True, text=True).stdout.strip()

        def run(headers):
            env = {**os.environ, "STUB_HEADERS": json.dumps(headers), "STUB_REV": rev}
            env.pop("CF_ACCESS_CLIENT_ID", None)
            return subprocess.run(["node", "scripts/smoke.mjs", "--env", "staging", "--no-wait"], cwd=tmp, env=env, capture_output=True, text=True, timeout=60)
        good = run(GOOD)
        if good.returncode:
            sys.exit(f"guard:smoke-headers: a site with every header failed: {good.stderr}")
        for name in GOOD:
            r = run({k: v for k, v in GOOD.items() if k != name})
            if r.returncode == 0 or name not in r.stderr.lower():
                sys.exit(f"guard:smoke-headers: a site without {name} wasn't refused by name: {r.stdout}{r.stderr}")
        print(f"✓ guard:smoke-headers the smoke test passes a site with every header, and names each of {len(GOOD)} when it's missing")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
