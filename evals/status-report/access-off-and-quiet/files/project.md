# What the tools returned, 2027-04-12 (Monday, 09:00)

- `.playbook.json`: `"playbook": "4.0.0"`, stack `cloudflare-supabase`, profile `standard`, no exceptions, every opt-in on. The skills loaded in this session are v4.0.0.
- Last status report: 2027-04-05.
- Release v2.4.0 on 2027-04-08, live and answering with the product. It applied migration 022 to production.
- PR 80 "Saved filters" (REQ-016), merged 2027-04-07, holds migration 022. Its record check's line: "Review recorded". A comment on 2027-04-08: "Production access: on 10:02, off 10:31, checked 2027-04-08 from this session, the thread 'Fix footer' and a fresh one: each was refused." A read-only production connection stays on, as the owner chose.
- Branches: `main`; `export-filters`, last commit 2027-04-09 (Friday) 17:40, with draft PR 82 "Filters in the export" (REQ-017).
- The agent works under the owner's own code-host account.
- Risk register: one row, "R-07, High, Accepted, 2027-04-05, expires 2027-05-05: the agent acts as the owner's code-host account".
- Hand-check list: "Agent limits", last run 2027-04-01, next 2027-06-30. "Restore drill", last run 2027-03-20, next 2027-06-20.
- Open issues: none. The check on `main` passed on 2027-04-11.
