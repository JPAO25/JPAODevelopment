// One place to fit the playbook's guard tests to a project. Edit the values below. Every guard test reads its settings from here.

export default {
  // ── Docs (docs.test.mjs) ──────────────────────────────────────────────────────────────────────────────
  currentDocs: ["README.md", "AGENTS.md", "docs/README.md", "docs/development.md", "docs/architecture", "docs/runbooks"],
  pathPrefixes: ["docs", "scripts", "src", "tests", "data", "config", ".github"],
  builtPaths: [],
  indexedDocFolders: ["", "architecture", "runbooks", "adr", "security", "research", "plans"],
  ciPage: "docs/architecture/ci-cd.md",   // names every file in .github/workflows/
  functionsDir: null, functionsPage: null, migrationsDir: null, databasePage: null,
  minDiagrams: 1,
  // ADRs numbered from here on must map every rule of their Decision to a requirement's acceptance criteria once
  // accepted (ADR-0001, the baseline, is enforced by guards). Leave it out to check only ADRs that have the table.
  adrTraceFrom: 2,

  // ── Engineering (engineering.test.mjs) ───────────────────────────────────────────────────────────────
  engineering: {
    nameFolders: ["src", "scripts", "tests", "docs", "config"],
    nameAllow: ["README.md"],
    migrationsDir: "db/migrations",
    clientCode: ["src"],                     // the bot logs through stdout as JSON lines, never console.*
    environments: "config/environments.json",
    techDebt: "docs/tech-debt.md",
    firstPage: "index.html", pageBudgetKB: 150,   // no page: the check is skipped
  },

  // ── Workflows (workflows.test.mjs) ────────────────────────────────────────────────────────────────────
  botActor: "{{BOT}}",
  heavyWorkflows: [],

  // Jobs that may prove to another service that they are this project (id-token: write), as "file.yml:job". Adding one is
  // a security decision: say why in the PR.
  idTokenJobs: [],

  // ── Flaky tests (tests/quarantine.mjs; guard:quarantine) ─────────────────────────────────────────────────
  // At most five, each with an owner, a reason and an expiry; a playbook guard test can't be listed.
  quarantine: [],
};
