# Map to the Secure Software Development Framework

Customers and auditors often ask for NIST's Secure Software Development Framework (SSDF, SP 800-218, version 1.1). This maps each of its 19 practices to the playbook rule that carries it out, and says plainly what isn't covered. PW.3 has no row: version 1.1 moved it into PW.4.

**This is a map, not a claim of conformance.** A row says where the playbook asks for something. Whether one project does it is evidence that a security assessment collects. Say "mapped to", never "compliant with".

| Practice | Carried out by | Not covered |
|---|---|---|
| **PO.1** Define security requirements for software development | Baseline rules 21 and 22; security acceptance criteria (`security/security-testing.md`); a supplier's assessment (rule 34) | Requirements written into contracts with suppliers |
| **PO.2** Implement roles and responsibilities | `process/roles-and-go-aheads.md`: the owner, the reviewers, what each may approve | Security training by role, and its review |
| **PO.3** Implement supporting toolchains | `process/ci-standard.md`; `security/supply-chain.md` rules 2 and 3; the stack adapter's guards | None known |
| **PO.4** Define and use criteria for software security checks | `core/validation.md`; baseline rules 23 and 24; the risk register that blocks Release | None known |
| **PO.5** Implement and maintain secure environments for software development | Baseline rules 14, 15, 27 and 32: protected main, least access for workflows, approvals out of reach, no production data | Hardening and monitoring of developers' own machines |
| **PS.1** Protect all forms of code from unauthorized access and tampering | Baseline rules 13, 14, 15 and 27; an owner for each control file | Signed commits |
| **PS.2** Provide a mechanism for verifying software release integrity | `security/supply-chain.md` rule 7: built by CI from a known commit, which the release records | A signature or attestation that someone outside can verify |
| **PS.3** Archive and protect each software release | A tag for each release, the SBOM committed with the code, and a rollback that rebuilds a released commit (the **release** skill) | A separate, write-once archive of built files |
| **PW.1** Design software to meet security requirements and mitigate security risks | A threat model in each ADR with security stakes (rule 22); secure defaults (rules 1 to 12); `engineering/api-design.md`; `engineering/events-and-webhooks.md` | None known |
| **PW.2** Review the software design to verify compliance with security requirements and risk information | The **independent-review** skill, by someone who didn't write the design (`process/decisions-and-reviews.md`) | None known |
| **PW.4** Reuse existing, well-secured software when feasible instead of duplicating functionality | Baseline rule 28; `security/supply-chain.md` rules 1, 2, 5, 8 and 9 | Checking where each dependency was built |
| **PW.5** Create source code by adhering to secure coding practices | `engineering/coding-and-naming.md`; baseline rules 9, 11 and 25 | None known |
| **PW.6** Configure the compilation, interpreter, and build processes to improve executable security | Exact runtimes and a locked install with scripts off (`security/supply-chain.md` rule 2) | Compiler hardening options: no stack compiles native code |
| **PW.7** Review and/or analyze human-readable code to identify vulnerabilities and verify compliance with security requirements | The **code-review** skill before each merge, with an attack on each security control; guard tests on every change; the code scan (`guard:static-analysis`), once a project sets its key | None known |
| **PW.8** Test executable code to identify vulnerabilities and verify compliance with security requirements | `security/security-testing.md`: hostile-input, behaviour and penetration tests (baseline rule 26) | Fuzzing, and an automated scan of the running product |
| **PW.9** Configure software to have secure settings by default | Baseline rules 1, 3, 10 and 12 to 12c; `engineering/configuration.md` | None known |
| **RV.1** Identify and confirm vulnerabilities on an ongoing basis | `security/supply-chain.md` rule 6: scans on every change and on a clock; a `SECURITY.md` that says how to report privately | A bug bounty, or a promised time to answer |
| **RV.2** Assess, prioritize, and remediate vulnerabilities | Severity and deadlines (rules 23 and 24); the risk register | Published security advisories: each project decides |
| **RV.3** Analyze vulnerabilities to identify their root causes | A test that would catch each closed risk (the baseline's risk register section); the postmortem (the **production-incident** skill); `process/continuous-improvement.md` | None known |

## Enforced by

review: the **security-assessment** skill loads this page, and a change to a rule named here updates its row. Source: NIST SP 800-218, version 1.1, February 2022.
