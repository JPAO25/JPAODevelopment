# ADR-0005 proposed design clarifications

These revisions to [ADR-0005](../../adr/0005-project-independent-initialization.md) are for re-review. D1–D4 remain open. The [resolution table](round1-resolution.md) lists tests to add to [REQ-005](../../requirements/REQ-005-project-independent-initialization.md). No implementation or test result is claimed.

## 1. Risk and local proof (§2 rules 2–3, 7–8)

Add three independent Advanced triggers to the versioned rules. A second agent joining the build qualifies even without privileges. So do figures people act on and security tooling. Explain each trigger on discovery and reassessment. Preview promotion for approval and retain existing protections.

Only confirmed local-only scope with evidence of no host makes hosted checks inapplicable. Under an approved local equivalence rule, require the same passing check and a protected owner decision accepting the exact reviewed change before integration. Without that rule or proof, keep the obligation open. Denied host access leaves hosted controls unverified.

## 2. Preview and consent (§2 rules 5–6, §§4–5, 7)

Both entry points display the recommended and selected profiles separately from each action's T0–T3 tier. Show a plan ID covering canonical target identity, input revision and working snapshot, bundle and policy versions, and exact scoped diff. A correction produces a fresh preview showing what changed. Without consent, print the pending decision and how to approve that ID and scope, then exit unchanged.

Accept single-use confirmation through a protected owner channel, including a noninteractive approval reference. Revalidate before writing. Local approval excludes host actions. Keep only references to authority in the project. Independently confirm exceptions and manual evidence against protected originals. Project edits cannot authorize actions, reduce obligations or establish readiness.

## 3. Execution boundaries (§4, phase 2 onward)

Before unpacking or executing, verify the bundle against an independently obtained digest or trusted signing key. Normalize paths, reject aliases and escapes, and enforce containment without following links at each read and write. Discovery runs no project code. Run mandatory guards from the trusted bundle independently. Show project commands separately and require explicit approval to run them in isolation without host credentials. Pin third-party CI steps to immutable revisions. PR jobs stay read-only and secret-free.

## 4. Records and file ownership (§2 rules 4, 6, 8, phase 1)

Recognize the existing schema as legacy. Introduce a format version distinguishing unknown, confirmed absent and one or more named providers per component. Never infer defaults from omissions. Upgrade schema, validators, guards and drift together before emitting new records. Refuse unsupported formats before mutation. Preserve one selected profile, file modes, bases, pending changes, exceptions, opt-ins and migration cutoff.

Resolve each normalized destination to one owner or an explicitly approved deterministic composition before writing. Preserve conflicting bytes. Required unresolved paths stay pending and block version advancement and release readiness.

## 5. Current evidence (§2 rules 4, 7)

Match automated and manual proof to control, component, destination environment, reviewed content digest and current policy. For migrations compare each destination to the repository, including applicable fingerprints, grants and behaviour checks. Initialization never applies migrations or grants release authority.

Require an approved exception for the exact obligation and scope, with owner, reason and a valid calendar expiry. Fail the day after expiry. Ambiguous legacy scope needs review before use. Keep exceptions distinct from verified controls.

## 6. Bounded work and recovery (§6, phases 2 and 5)

Set finite limits in versioned policy. Proposed fixture limits are 10,000 files, 1 MiB per file, 64 MiB total, 50 host calls, one retry for transient reads only, 10,000 ms per read or call, 120,000 ms per check and 300,000 ms total. Every operation ends by the overall deadline. On exhaustion stop writes, report incomplete work and next steps, and block readiness where required evidence is missing.

Preview undo even without history. Before each mutation persist protected, redacted intent and expected before/after hashes or settings, retaining recoverable prior content for approved replacements. On restart compare actual state to both. List completed and pending actions, stop on divergence or uncertainty and name edits needing review. Resume only confirmed pending work under fresh approval. Separately approve rollback, including explicit permission for deletion. Reverse only this run's unchanged outputs and preserve unrelated files and later edits.

## 7. Host enforcement (§2 rule 6, §§4, 6, phase 5)

Review and approve any new supplier before contact. Restrict requests to the approved HTTPS origin and repository. Refuse redirects and changed destinations, redact credentials and leave unconfirmed settings unverified. Before requiring the exact passing check on the actual default branch, prove it reports on every eligible PR, including documentation-only changes and drafts marked ready. Narrow steps inside the job. On rollback first restore and verify the approved requirement change. Stop on concurrent edits and retain any still-required workflow.
