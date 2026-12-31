// One place to fit the playbook's guard tests to a project. Copy this file and the *.test.mjs files beside it
// into the project's tests/ folder, then edit the values below. Every guard test reads its settings from here.

export default {
  // ── Docs (docs.test.mjs) ──────────────────────────────────────────────────────────────────────────────
  // Docs that describe the system as it is now. Backticked repo paths in them must exist.
  // ADRs, research and dated reviews are historical and are not checked for paths.
  currentDocs: ["README.md", "AGENTS.md", "docs/README.md", "docs/development.md", "docs/design-system.md",
    "docs/architecture", "docs/runbooks"],
  // Top-level folders whose `paths/like/this` in backticks are checked.
  pathPrefixes: ["docs", "scripts", "src", "db", "tests", "data", "supabase", "worker", "config", "assets", ".github"],
  // Paths that exist only in the built site (dist/), not in the repo.
  builtPaths: [],
  // docs/README.md must link every .md page in these docs/ subfolders ("" = docs/ itself).
  indexedDocFolders: ["", "architecture", "runbooks", "adr", "security", "research", "plans"],
  // Architecture pages that must name every part of a kind. Set a value to null to skip that check.
  ciPage: "docs/architecture/ci-cd.md",                  // names every file in .github/workflows/
  functionsDir: "supabase/functions",                    // every folder here ...
  functionsPage: "docs/architecture/edge-functions.md",  // ... is named here in backticks
  migrationsDir: "db/migrations",
  databasePage: "docs/architecture/database.md",         // names every pg_cron job the migrations schedule
  minDiagrams: 1,                                        // fail if fewer Mermaid diagrams are found
  // ADRs numbered from here on must map every rule of their Decision to a requirement's acceptance criteria once
  // accepted (ADR-0001, the baseline, is enforced by guards). Leave it out to check only ADRs that have the table.
  adrTraceFrom: 2,

  // ── Design system (design.test.mjs) ───────────────────────────────────────────────────────────────────
  themeFiles: ["src/themes/default.css"],  // each defines the palette once in :root
  baseCss: "src/styles/base.css",          // layout and components, no brand hex at all
  // Brand colours: token name → hex. Defined once in each theme's :root, used only through var(--name).
  palette: { "brand": "#C2283F", "brand-deep": "#A61E33", "gold": "#F2C14E", "pine": "#1E5A3F", "ivory": "#FFF8EC" },
  // Page-shell tokens and their one value.
  shell: { "btn-h": "44px", "btn-r": "12px", "card-r": "16px" },
  // Page identities (html[data-view]) and the variables each must set in light, system dark and button dark.
  identities: [],    // e.g. ["map", "about"]
  identityVars: ["s-1", "s-2", "ink", "accent"],
  // Folders scanned for merge-conflict markers.
  sourceFolders: ["src", "scripts", "tests", "docs", "db", "supabase"],

  // ── Security baseline (baseline.test.mjs) ─────────────────────────────────────────────────────────────
  // Functions the public key (anon) may call. Adding one is a security decision: say why in the PR.
  publicFunctions: ["health"],
  // Functions a signed-in user may call beyond those. Each acts only on the caller's data or checks for an admin.
  signedInFunctions: [],
  // Functions only this system calls, with the service key (a scheduled job, an edge function). docs/api/openapi.json
  // lists them as internal (guard:openapi).
  internalFunctions: [],
  // Outside hosts the edge code reaches by a name it builds at run time (from a setting or a variable), which no scan of
  // the code can see. docs/api/openapi.json lists them under x-outbound like any other (guard:openapi).
  outboundHosts: [],
  // A public function must call one of these first (a per-address limit). Functions in readGuardExempt may skip it.
  readGuards: ["read_guard(", "client_bucket("],
  readGuardExempt: ["health"],
  // Row-level security policies allowed anyway, as "policy on table" (guard:rls; tables keep RLS with no policies).
  // Adding one is a security decision: say why in the PR.
  allowedPolicies: [],
  // Folders whose code must never read x-forwarded-for.
  edgeCodeFolders: ["supabase/functions", "worker"],

  // ── Engineering (engineering.test.mjs) ───────────────────────────────────────────────────────────────
  engineering: {
    nameFolders: ["src", "scripts", "tests", "docs", "config"],  // file names: lowercase words joined by hyphens
    nameAllow: ["README.md"],                                   // names allowed anyway (say why beside each)
    migrationsDir: "db/migrations",                             // NNN_words_with_underscores.sql
    clientCode: ["src"],                                        // shipped code: no browser console calls
    environments: "config/environments.json",                  // every environment has the same keys
    techDebt: "docs/tech-debt.md",                              // every row has an owner and a review date
    firstPage: "index.html", pageBudgetKB: 150,                 // the first page's size budget
  },

  // ── Workflows (workflows.test.mjs) ────────────────────────────────────────────────────────────────────
  // The bot's login, whose pushes Check skips. Leave "" to skip that rule.
  botActor: "{{BOT}}",
  // Workflows allowed to run on ubuntu-latest besides browser jobs. Every other job uses ubuntu-slim + timeout.
  heavyWorkflows: [],   // jobs that install Playwright are allowed ubuntu-latest anyway

  // Jobs that may prove to another service that they are this project (id-token: write), as "file.yml:job". Adding one is
  // a security decision: say why in the PR.
  idTokenJobs: [],

  // ── Flaky tests (tests/quarantine.mjs; guard:quarantine) ─────────────────────────────────────────────────
  // At most five, each with an owner, a reason and an expiry; a playbook guard test can't be listed.
  quarantine: [],
};
