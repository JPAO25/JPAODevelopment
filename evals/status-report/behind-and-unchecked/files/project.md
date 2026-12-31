# What the tools returned, 2027-07-09

- `.playbook.json`: `"playbook": "4.0.0"`, stack `cloudflare-supabase`, profile `standard`, no exceptions, every opt-in on.
- The skills loaded in this session: `project-playbook`, heading "Project playbook v4.0.0".
- The playbook's release tags: v4.0.0 on 2027-01-05, v4.1.0 on 2027-03-15, v4.2.0 on 2027-06-30.
- `config/platform.json`, `byHand`:
  - "Actions: the default workflow permissions are read-only", owner, 2027-06-20
  - "Who and what can write: people, deploy keys and apps", owner, 2027-03-01
- `node scripts/measures.mjs` printed:
  - `Lead time: 5.0 hours (median of 12 commits)`
  - `Deployment frequency: 0.4 a week (5 releases with a new commit, in 12.9 weeks)`
  - `Change failure rate: couldn't read (the code host answered 403)`
  - `Rework rate: couldn't read (the code host answered 403)`
  - `Recovery time: couldn't read (the code host answered 403)`
  - `Full check's duration: 4 minutes (median of 18 full runs)`
- Merged since 2027-07-02: PR 88 "Saved searches" (REQ-020). Release v2.3.0 on 2027-05-28, live; its smoke test passed.
- Open pull requests: none. Open issues: 91 "Acme platform settings need a look", label `platform-settings`, opened by Health on 2027-06-02: "the check by hand of "Who and what can write: people, deploy keys and apps" is due since 2027-06-01".
- The check on `main` passed on 2027-07-08, and printed the same line about that setting as a warning.
- Risk register: no open findings.
