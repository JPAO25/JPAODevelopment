"""One place to fit the playbook's guard tests to this project. Every guard reads its settings from here."""

# Docs (test_docs.py)
CURRENT_DOCS = ["README.md", "AGENTS.md", "docs/README.md", "docs/development.md", "docs/architecture", "docs/runbooks"]
PATH_PREFIXES = ["docs", "scripts", "src", "tests", "config", ".github"]
INDEXED_DOC_FOLDERS = ["", "architecture", "runbooks", "adr", "security", "research", "plans"]
CI_PAGE = "docs/architecture/ci-cd.md"   # names every file in .github/workflows/
MIN_DIAGRAMS = 1
# ADRs numbered from here on must map every rule of their Decision to a requirement's acceptance criteria once
# accepted (ADR-0001, the baseline, is enforced by guards). None: check only ADRs that have the table.
ADR_TRACE_FROM = 2

# Engineering (test_engineering.py)
NAME_FOLDERS = ["src", "scripts", "tests", "docs", "config"]
NAME_ALLOW = ["README.md", "__init__.py", "__main__.py"]
SERVICE_CODE = ["src"]                    # no print(): log through the logging module
ENVIRONMENTS = "config/environments.json"
TECH_DEBT = "docs/tech-debt.md"

# Workflows (test_workflows.py)
BOT_ACTOR = "{{BOT}}"
# Jobs that may prove to another service that they are this project (id-token: write), as "file.yml:job". Adding one is a
# security decision: say why in the PR.
ID_TOKEN_JOBS = []

# Flaky tests (scripts/run_tests.py skips them; guard:quarantine checks the list): at most five, each
# {"test": "tests.<module>.<Class>.<test_method>", "owner": ..., "reason": ..., "expires": "YYYY-MM-DD"}.
# A playbook guard test can't be listed.
QUARANTINE = []

# Routes only this system calls, with a service credential (guard:openapi tags them internal in docs/api/openapi.json).
INTERNAL_ROUTES = []

# Outside hosts the code reaches by a name it builds at run time (from a setting), which no scan of the code can see.
# docs/api/openapi.json lists them under x-outbound like any other (guard:openapi).
OUTBOUND_HOSTS = []
