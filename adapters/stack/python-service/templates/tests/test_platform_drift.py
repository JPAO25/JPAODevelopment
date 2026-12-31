"""guard:platform-drift (playbook: ADR-0004 rule 11). The comparison of the code host's rules with config/platform.json
(scripts/platform_drift.py), on stubbed answers; and this project's own file and its place in CI. The comparison itself
runs in CI's check job. The cases are shared with the Node stacks. It waits for optIns.platformDrift.
"""
import datetime
import http.server
import json
import os
import subprocess
import sys
import threading
import time
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import platform_drift as drift  # noqa: E402
import static_analysis as sast  # noqa: E402


def read(rel):
    p = os.path.join(ROOT, rel)
    if not os.path.exists(p):
        return None
    with open(p, encoding="utf-8") as h:
        return h.read()


CASES = json.loads(read("tests/platform-cases.json"))


def stub(answers):
    """Answers each path from the case, one per call when it lists several. A path it doesn't know is a failed test."""
    every, seen = {**CASES["base"], **answers}, {}

    def get(path):
        assert path in every, f"asked for {path}"
        n = seen[path] = seen.get(path, 0) + 1
        a = every[path][n - 1] if isinstance(every[path], list) else every[path]
        if "error" in a:
            raise RuntimeError(a["error"])
        return a["status"], a["body"]
    return get


class PlatformDrift(unittest.TestCase):
    def test_guard_platform_drift_each_difference_and_each_answer_that_cant_be_read_fails_in_its_own_words(self):
        for c in CASES["cases"]:
            if c.get("health"):
                continue   # this stack has no Health workflow
            code, lines = drift.run(json.dumps(CASES["file"]), c.get("record", {}), stub(c["answers"]), "o/r", c.get("today", CASES["today"]), register=c.get("register", ""), ci=c.get("ci", True), wait=0)
            out = "\n".join(lines)
            self.assertEqual(code, c["code"], f"{c['why']}: {out}")
            for s in c["says"]:
                self.assertIn(s, out, c["why"])
            for s in c.get("never", []):
                self.assertNotIn(s, out, c["why"])

    def test_guard_platform_drift_the_file_holds_whats_needed_and_nothing_about_a_person_or_a_value(self):
        for c in CASES["files"]:
            got = drift.file_problems(json.dumps(c["file"]), CASES["today"])
            if c["says"] is None:
                self.assertEqual(got, [], c["why"])
            else:
                self.assertTrue(any(c["says"] in p for p in got), (c["why"], got))
        self.assertIn("is missing", drift.file_problems(None)[0])
        self.assertIn("isn't valid JSON", drift.file_problems("{")[0])

    def test_guard_platform_drift_the_token_goes_to_one_host_and_a_slow_answer_is_a_timeout(self):
        seen = []

        class Host(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                seen.extend([self.path, self.headers.get("authorization")])
                if self.path == "/slow":
                    time.sleep(1)
                    return
                if self.path == "/trickle":
                    self.send_response(200)
                    self.end_headers()
                    try:
                        for _ in range(20):
                            self.wfile.write(b" ")
                            self.wfile.flush()
                            time.sleep(0.1)
                    except OSError:
                        pass
                    return
                body = {"/ok": b'{"a":1}', "/html": b"<html>"}.get(self.path, b"{}")
                self.send_response(301 if self.path == "/moved" else 200)
                self.send_header("location", "/other")
                self.send_header("content-length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *args):
                pass
        s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Host)
        threading.Thread(target=s.serve_forever, daemon=True).start()
        try:
            get = drift.host(f"http://127.0.0.1:{s.server_port}", "t", seconds=0.3)
            self.assertEqual(get("/ok"), (200, {"a": 1}))
            self.assertEqual(get("/moved")[0], 301)
            self.assertNotIn("/other", seen, "a redirect isn't followed")
            self.assertIn("Bearer t", seen)
            with self.assertRaisesRegex(drift.Unread, "isn't JSON"):
                get("/html")
            with self.assertRaisesRegex(drift.Unread, "^GH_TOKEN holds a space or a line break$"):
                drift.host("http://127.0.0.1:1", "ab\ncd")("/ok")
            self.assertEqual(drift._why(ValueError("Invalid header value b'Bearer ab'")), "no answer (ValueError)")
            began = time.monotonic()
            with self.assertRaises(TimeoutError):
                get("/trickle")
            self.assertLess(time.monotonic() - began, 1, "one limit for the whole call, not for each read")
            with self.assertRaises(Exception) as e:
                get("/slow")
            self.assertEqual(drift._why(e.exception), "it timed out")
            with self.assertRaisesRegex(TimeoutError, "timed out"):
                drift.host("http://127.0.0.1:1", "t", limit=0)("/ok")
        finally:
            s.shutdown()
            s.server_close()

    def test_guard_platform_drift_an_argument_it_doesnt_know_is_refused_and_in_ci_it_waits_for_its_key(self):
        def sh(args, **env):
            return subprocess.run([sys.executable, "-B", os.path.join(ROOT, "scripts/platform_drift.py"), *args], env={"PATH": os.environ["PATH"], **env}, capture_output=True, text=True)
        for a in ([], ["--compare\u00a0"], ["--compare", "--health"], ["--compare", "--repo"]):
            self.assertEqual(sh(a).returncode, 2, a)
        if (json.loads(read(".playbook.json") or "{}").get("optIns") or {}).get("platformDrift") is True:
            return
        r = sh(["--compare"], GITHUB_ACTIONS="true")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("off. It waits for optIns.platformDrift", r.stdout)

    def test_guard_workflows_the_platform_comparison_runs_on_every_pull_request_reports_and_stops_nothing(self):
        lines = sast.PLATFORM_STEP.replace("timeout-minutes: N", "timeout-minutes: 1").split("\n")
        step = "      " + lines[0] + "\n" + "".join(f"        {'  ' if x.startswith('GH_TOKEN') else ''}{x}\n" for x in lines[1:])
        fixed = ("on: push\njobs:\n  check:\n    permissions:\n      contents: read\n    steps:\n      - name: Get the code\n        uses: actions/checkout@" + "a" * 40 + "\n" + step
                 + "      - name: Playbook guards no check script can drop\n        if: a && !cancelled()\n        run: python3 -m unittest tests.test_baseline\n")
        self.assertEqual(sast.platform_step_problems(fixed), [])
        pr = "github.event_name == 'pull_request'"
        for why, bad in (("missing", fixed.replace(step, "")), ("after the guards", fixed.replace(step, "") + step), ("on a push too", fixed.replace(" && " + pr, "")),
                         ("skipped on docs", fixed.replace(pr, pr + " && steps.scope.outputs.scope != 'docs'")), ("allowed to fail", fixed.replace("        timeout-minutes: 1\n", "        timeout-minutes: 1\n        continue-on-error: true\n")),
                         ("later steps stop when it fails", fixed.replace("a && !cancelled()", "a")), ("the token for the whole job", fixed.replace("    steps:", "    env:\n      GH_TOKEN: ${{ github.token }}\n    steps:")),
                         ("the token for the whole workflow", "env:\n  GH_TOKEN: ${{ github.token }}\n" + fixed), ("the token in another step", fixed.replace("        run: python3 -m unittest", "        env:\n          T: ${{ github.token }}\n        run: python3 -m unittest")),
                         ("a script before it", fixed.replace(step, "      - name: Build\n        run: python3 scripts/build.py\n" + step)), ("a first step whose dash is alone", fixed.replace("    steps:\n", "    steps:\n      -\n        name: Prepare\n        run: ./x.sh\n")),
                         ("a setting that loads code", fixed.replace("    steps:", "    env:\n      PYTHONPATH: x\n    steps:")),
                         ("another shell", "defaults:\n  run:\n    shell: bash -c true {0}\n" + fixed), ("a permission to write", fixed.replace("contents: read", "contents: read\n      issues: write")), ("every permission", fixed.replace("    permissions:\n      contents: read\n", "    permissions: write-all\n"))):
            self.assertNotEqual(bad, fixed, why)
            self.assertTrue(sast.platform_step_problems(bad), why)

    def test_guard_platform_drift_this_projects_own_file_and_its_step(self):
        record, today, text = json.loads(read(".playbook.json") or "{}"), datetime.date.today().isoformat(), read(drift.FILE)
        if (record.get("optIns") or {}).get("platformDrift") is not True:
            if text is not None:   # the file may be there before its setup is done: only the dates may still be missing
                self.assertEqual([p for p in drift.file_problems(text, today) if "has no date" not in p], [])
            self.skipTest("off: it waits for optIns.platformDrift (set it after the last setup step)")
        self.assertEqual(drift.file_problems(text, today), [])
        self.assertEqual(sast.platform_step_problems(read(".github/workflows/ci.yml") or ""), [])
        for x in drift.by_hand_items(json.loads(text), today):
            left = (datetime.date.fromisoformat(x["due"]) - datetime.date.fromisoformat(today)).days
            if left <= 14:
                print(f"- guard:platform-drift warning: {x['what']} on {x['due']}" + (f" ({-left} days ago)" if left < 0 else "") + f": check it, then write the new date in {drift.FILE}")


if __name__ == "__main__":
    unittest.main()
