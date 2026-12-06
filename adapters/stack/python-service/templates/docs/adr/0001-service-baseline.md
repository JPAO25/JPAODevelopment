# ADR-0001: the service's baseline

**Status:** Accepted ({{TODAY}}) · **Deciders:** {{OWNER}} (owner) · **Builds on:** the playbook's security baseline and API design standard

## Decision

| Rule | Enforced by |
|---|---|
| Input validated at the edge, with stable error codes and nothing internal returned | `tests/test_service.py`: "errors have stable codes and no internals" |
| Each caller limited; lists paged with a maximum | `tests/test_service.py`: "one caller is limited", `page_size` |
| Only a salted hash of a caller's address is kept | `src/service/app.py` `caller_of`, reviewed |
| Logs through the logging module, never print | `tests/test_engineering.py` |
| Workflows read-only, pinned, with timeouts | `tests/test_workflows.py` |
| A current SBOM | `tests/test_sbom.py` |

## Security

Assets: the items and the service's availability. Entry points: each endpoint. Each threat (oversized or hostile input, flooding by one caller, leaking internals in an error, a vulnerable dependency) is met by a rule above.
