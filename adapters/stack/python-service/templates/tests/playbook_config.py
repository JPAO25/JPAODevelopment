"""One place to fit the playbook's guard tests to this project. Every guard reads its settings from here."""

# Docs (test_docs.py)
CURRENT_DOCS = ["README.md", "AGENTS.md", "docs/README.md", "docs/development.md", "docs/architecture", "docs/runbooks"]
PATH_PREFIXES = ["docs", "scripts", "src", "tests", "config", ".github"]
INDEXED_DOC_FOLDERS = ["", "architecture", "runbooks", "adr", "security", "research"]
CI_PAGE = "docs/architecture/ci-cd.md"   # names every file in .github/workflows/
MIN_DIAGRAMS = 1

# Engineering (test_engineering.py)
NAME_FOLDERS = ["src", "scripts", "tests", "docs", "config"]
NAME_ALLOW = ["README.md", "__init__.py", "__main__.py"]
SERVICE_CODE = ["src"]                    # no print(): log through the logging module
ENVIRONMENTS = "config/environments.json"
TECH_DEBT = "docs/tech-debt.md"

# Workflows (test_workflows.py)
BOT_ACTOR = "{{BOT}}"
