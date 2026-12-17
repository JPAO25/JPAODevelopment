"""The WSGI application: GET /health, GET /api/items?limit=N, POST /api/items {"title": "..."}.

Every error is a JSON body {"error": {"code", "message"}} with a stable code; nothing internal is ever returned.
Logs are one JSON object per line, with a request ID, and never hold request bodies or secrets.
"""
import hashlib
import json
import logging
import uuid

from .logic import ApiError, Limiter, clean_title, page_size

log = logging.getLogger("service")


def _json(start_response, status, body, request_id):
    data = json.dumps(body).encode()
    reasons = {200: "OK", 201: "Created", 400: "Bad Request", 404: "Not Found", 405: "Method Not Allowed", 413: "Payload Too Large", 429: "Too Many Requests", 500: "Internal Server Error"}
    start_response(f"{status} {reasons.get(status, 'OK')}", [("Content-Type", "application/json"), ("Content-Length", str(len(data))), ("X-Request-Id", request_id)])
    return [data]


def make_app(per_minute=60, salt="change-me"):
    items, limiter = [], Limiter(per_minute)

    def caller_of(environ):
        # Only a salted hash of the address is kept (security baseline rule 3).
        return hashlib.sha256((salt + environ.get("REMOTE_ADDR", "")).encode()).hexdigest()[:16]

    def app(environ, start_response):
        request_id = uuid.uuid4().hex  # Only the service assigns response and log identifiers.
        method, path = environ.get("REQUEST_METHOD", "GET"), environ.get("PATH_INFO", "/")
        try:
            if path == "/health":
                return _json(start_response, 200, {"ok": True}, request_id)
            limiter.check(caller_of(environ))
            if path == "/api/items" and method == "GET":
                query = dict(p.split("=", 1) for p in environ.get("QUERY_STRING", "").split("&") if "=" in p)
                return _json(start_response, 200, {"items": items[: page_size(query.get("limit"))]}, request_id)
            if path == "/api/items" and method == "POST":
                length = int(environ.get("CONTENT_LENGTH") or 0)
                if length > 4096:
                    raise ApiError(413, "too_large", "request body is too large")
                try:
                    body = json.loads(environ["wsgi.input"].read(length) or b"{}")
                except ValueError:
                    raise ApiError(400, "bad_json", "body must be JSON") from None
                item = {"id": uuid.uuid4().hex, "title": clean_title(body.get("title") if isinstance(body, dict) else None)}
                items.insert(0, item)
                log.info(json.dumps({"event": "item.created", "request_id": request_id, "id": item["id"]}))
                return _json(start_response, 201, item, request_id)
            if path == "/api/items":
                raise ApiError(405, "method_not_allowed", "use GET or POST")
            raise ApiError(404, "not_found", "no such resource")
        except ApiError as e:
            log.info(json.dumps({"event": "request.refused", "request_id": request_id, "code": e.code}))
            return _json(start_response, e.status, {"error": {"code": e.code, "message": e.message}}, request_id)
        except Exception:  # fail safe outside, loud inside
            log.exception(json.dumps({"event": "request.failed", "request_id": request_id}))
            return _json(start_response, 500, {"error": {"code": "internal", "message": "something went wrong; it has been logged"}}, request_id)

    return app
