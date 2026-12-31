---
name: test-generation
description: "Write the tests that prove a requirement or a fix, and prove the tests themselves: each fails before the change and passes after, names the rule it checks, and doesn't pass for the wrong reason. Use when acceptance criteria name a test that doesn't exist yet, before fixing a bug, or when coverage of a risky area is thin."
---

# Generate and validate tests

Tests are evidence only if they can fail. This skill writes tests from acceptance criteria or a bug report and then checks that each one tells the truth. The rules are in `core/validation.md` ("Tests that tell the truth").

## Steps

1. **Start from the claim to prove**: an acceptance criterion (`AC-n`), a bug's reproduction, or a security criterion. Write the test's name as that claim in words.
2. **Pick the smallest level that proves it**: a unit test for pure logic, a behaviour test for the database, a browser test only for what a visitor does. Prefer the fast tier.
3. **Cover the edges the claim implies**: empty, the limit and one past it, wrong type, not allowed, a hostile input (`core/security/security-testing.md`), a timeout. **A parser of untrusted input also gets a property test**: a fixed number of made-up inputs from a seed it prints, under a time limit, claiming that none crashes it and nothing forbidden gets through (`core/validation.md`).
4. **Make it fail first.** Run the test against the code before the change, or with the rule broken on purpose. Record the failure message: it has to be the assertion about the claim. "Not found" or a syntax error proves nothing, so when the code doesn't exist yet, start from a stub that returns a wrong answer. A test that passes before the fix is testing something else; rewrite it.
5. **Make it pass for the right reason.** After the change, check that the assertion that passes is the one about the claim, not a setup step or a stand-in that agrees with anything.
6. **Make it honest**:
   - no wall-clock budgets, count work instead;
   - no reliance on order, network or real time;
   - each test has a time limit and fails by name;
   - the failure message says what's wrong and how to fix it;
   - test data comes from the registered datasets (`core/runbooks/test-datasets.md`) when the project has them.
7. **Record the proof** in the pull request: that the test failed before and passes after, and why it failed. In the requirement, put the test's name under Proof; Evidence waits for `main` (the **validate-acceptance** skill).

## Output

The tests, in the project's test folder, and one line per test in the pull request body: its claim, its level, and "failed before / passes after". A guard test for a rule, or a test of pure logic, also records its mutation (the rule broken, the test failing, the rule restored).

## Guardrails

Never weaken or skip an existing test to make a new one pass. Never change code under test in the same commit as its test, so a reviewer can see the test fail first. A flaky test is never retried until green: fix it, or quarantine it with an owner and an expiry (`core/validation.md`). Deleting one needs the owner's go-ahead. No test reaches a live or paid system.
