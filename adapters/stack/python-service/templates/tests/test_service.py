"""The service's behaviour (core/engineering/api-design.md): health, paging, validation, stable errors, limits."""
import io
import json
import os
import random
import unicodedata
import unittest

from service.app import make_app
from service.logic import ApiError, Limiter, clean_title, page_size


def call(app, method="GET", path="/", body=None, addr="203.0.113.7"):
    raw = json.dumps(body).encode() if body is not None else b""
    env = {"REQUEST_METHOD": method, "PATH_INFO": path, "QUERY_STRING": path.split("?", 1)[1] if "?" in path else "",
           "CONTENT_LENGTH": str(len(raw)), "wsgi.input": io.BytesIO(raw), "REMOTE_ADDR": addr}
    env["PATH_INFO"] = path.split("?", 1)[0]
    seen = {}
    out = b"".join(app(env, lambda status, headers: seen.update(status=int(status.split()[0]), headers=dict(headers))))
    return seen["status"], json.loads(out)


class Service(unittest.TestCase):
    def test_request_ids_are_generated_by_the_service(self):
        app = make_app()
        headers = {}
        ids = set()
        for path, supplied in (("/health", "client-id"), ("/missing", "invalid\r\nvalue")):
            env = {"PATH_INFO": path, "HTTP_X_REQUEST_ID": supplied}
            app(env, lambda status, fields: headers.update(fields))
            request_id = headers["X-Request-Id"]
            self.assertRegex(request_id, r"^[0-9a-f]{32}$")
            self.assertNotEqual(request_id, supplied)
            ids.add(request_id)
        self.assertEqual(len(ids), 2)

    def test_health(self):
        self.assertEqual(call(make_app(), path="/health"), (200, {"ok": True}))

    def test_create_and_list_newest_first(self):
        app = make_app()
        self.assertEqual(call(app, "POST", "/api/items", {"title": "First"})[0], 201)
        call(app, "POST", "/api/items", {"title": "Second"})
        status, body = call(app, path="/api/items?limit=1")
        self.assertEqual((status, [i["title"] for i in body["items"]]), (200, ["Second"]))

    def test_errors_have_stable_codes_and_no_internals(self):
        app = make_app()
        for method, path, body, code in [("POST", "/api/items", {"title": ""}, "bad_title"), ("POST", "/api/items", {"title": "a\x00b"}, "bad_title"),
                                         ("GET", "/api/items?limit=x", None, "bad_limit"), ("DELETE", "/api/items", None, "method_not_allowed"), ("GET", "/nope", None, "not_found")]:
            status, out = call(app, method, path, body)
            self.assertEqual(out["error"]["code"], code, path)
            self.assertNotIn("Traceback", json.dumps(out))

    def test_one_caller_is_limited_others_are_not(self):
        app = make_app(per_minute=2)
        self.assertEqual([call(app, path="/api/items")[0] for _ in range(3)], [200, 200, 429])
        self.assertEqual(call(app, path="/api/items", addr="198.51.100.9")[0], 200)

    def test_rules_directly(self):
        self.assertEqual(clean_title("  Café  "), "Café")
        self.assertEqual(page_size("500"), 50)
        with self.assertRaises(ApiError):
            clean_title("x" * 201)
        clock = iter([0, 1, 61]).__next__
        limiter = Limiter(1, clock=clock)
        limiter.check("a")
        with self.assertRaises(ApiError):
            limiter.check("a")
        limiter.check("a")  # a minute later

    def test_whatever_arrives_a_field_is_refused_or_clean_and_nothing_crashes(self):
        """A property test (core/validation.md): made-up input, hostile kinds included, from a fixed seed, so a failure repeats."""
        seed = int(os.environ.get("SEED", "1"))
        rng = random.Random(seed)
        parts = ["a", "é", "\x00", "\n", " ", "\ud800", "\u202e", "<script>", "²", "٣", "-", "1", "9" * 5000, "x" * 150]
        kept = {"title": 0, "size": 0}
        for n in range(5000):
            raw = rng.choice([None, 7, [], {}, str(rng.randrange(2000)), *["".join(rng.choices(parts, k=rng.randrange(6))) for _ in range(6)]])
            with self.subTest(seed=seed, case=n, raw=repr(raw)[:80]):
                try:
                    title = clean_title(raw)
                    self.assertTrue(0 < len(title) <= 200 and not any(unicodedata.category(c) == "Cc" for c in title))
                    kept["title"] += 1
                except ApiError as e:
                    self.assertEqual(e.status, 400)
                try:
                    self.assertTrue(1 <= page_size(raw) <= 50)
                    kept["size"] += raw not in (None, "")
                except ApiError as e:
                    self.assertEqual(e.status, 400)
        self.assertGreater(kept["title"], 100, "too few titles were accepted to prove much")
        self.assertGreater(kept["size"], 100, "too few page sizes were accepted to prove much")


if __name__ == "__main__":
    unittest.main()
