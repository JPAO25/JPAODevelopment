# {{PROJECT}}: overview

## Purpose

{{PROJECT}} is an HTTP JSON service on the Python standard library.

## Context

Callers send requests; each but `/health` passes the per-caller limit, then the endpoint's validation, then the rule in `src/service/logic.py`.

```mermaid
flowchart LR
  caller["Caller"] --> app["WSGI app<br/>src/service/app.py"]
  app --> limit["Per-caller limit"]
  limit --> rules["Validation and rules<br/>src/service/logic.py"]
  rules --> store["Items<br/>in memory, to be replaced by a store"]
  app -.-> logs["JSON logs<br/>request ID, no bodies"]

  classDef code fill:#EEEDFE,stroke:#534AB7,color:#26215C
  class app,limit,rules,store code
```

## Parts

The parts of the code, as `config/architecture.json` declares them. `guard:layers` fails when one isn't named here, or when a file is in none.

| Part | Where | What it does | May use |
|---|---|---|---|
| **Web** | `src/service/app.py`, `src/service/__main__.py` | Reads the request, answers with JSON, writes the logs | Rules, the standard library |
| **Rules** | `src/service/logic.py` | Validation, paging and the per-caller limit | Only time and Unicode data: no files, no network |

## Main flows

- **A request:** the per-caller limit, validation, the rule, then a JSON answer with its request ID. `/health` skips the limit. Refused, failed and creating requests are logged, without their body.

## Where it runs

Wherever a WSGI server runs `make_app()`. Locally, `python3 -m service` on 127.0.0.1.

## Known risks

The open ones, with owners and dates, are in `docs/security/risk-register.md`. Known: items are held in memory, so a restart loses them, until a store replaces it.

## The contract

Every response carries a fresh server-generated `X-Request-Id` (32 lowercase hexadecimal characters).
Use that value to correlate the response with service logs. Caller-supplied IDs are ignored.

| Endpoint | Input | Output | Errors |
|---|---|---|---|
| `GET /health` | none | `{"ok": true}` | none |
| `GET /api/items?limit=N` | `limit`: 1 to 50, default 20 | `{"items": [{"id", "title"}]}`, newest first | `bad_limit`, `too_many_requests` |
| `POST /api/items` | `{"title"}`: 1 to 200 characters, no control characters; body at most 4 KB | `201` with the item | `bad_json`, `bad_title`, `too_large`, `too_many_requests` |

Every error is `{"error": {"code", "message"}}`. Codes don't change meaning; a new error gets a new code.
