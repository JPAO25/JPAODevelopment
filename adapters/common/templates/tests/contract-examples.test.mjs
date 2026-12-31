// guard:contract-examples (playbook: core/engineering/api-design.md; ADR-0004 rule 7). Every request body and response
// docs/api/openapi.json describes has an example, and every example fits its own schema. The rules are in
// scripts/contract-examples.mjs; the cases in contract-cases.json. It waits for optIns.contractExamples.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { contractProblems, SCHEMAS, SPEC, valueProblems, wordProblems, WORDS } from "../scripts/contract-examples.mjs";

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, "..");
const CASES = JSON.parse(readFileSync(join(HERE, "contract-cases.json"), "utf8")), DOC = { components: CASES.components };

test("each schema word the checker knows accepts what fits and refuses what doesn't", () => {
  for (const { word, schema, good, bad } of CASES.words) {
    assert.deepEqual(wordProblems(DOC, schema, "x"), [], `${word} is known`);
    for (const v of good) assert.deepEqual(valueProblems(DOC, schema, v), [], `${JSON.stringify(schema)} takes ${JSON.stringify(v)}`);
    for (const v of bad) assert.ok(valueProblems(DOC, schema, v).length, `${JSON.stringify(schema)} refuses ${JSON.stringify(v)}`);
  }
  const tried = new Set(CASES.words.filter((c) => c.bad.length).map((c) => c.word));
  assert.deepEqual([...Object.keys(WORDS), ...Object.keys(SCHEMAS)].filter((w) => !tried.has(w)), [], "every word has a case that fails");
});

test("a schema word the checker doesn't know fails by name, and is never skipped", () => {
  for (const schema of CASES.unknown) assert.match(wordProblems(DOC, schema, "x")[0] ?? "", /doesn't know the schema word "\w+"/, JSON.stringify(schema));
  for (const schema of CASES.unreadable) assert.match(wordProblems(DOC, schema, "x")[0] ?? "", /can't be read|leads nowhere/, JSON.stringify(schema));
});

test("a missing or false example fails and names its operation", () => {
  for (const { name, doc, problems } of CASES.documents) assert.deepEqual(contractProblems(doc).problems.sort(), [...problems].sort(), name);
  assert.equal(contractProblems([]).problems.length, 1);
});

test("guard:contract-examples: every documented body has an example, and every example is true", () => {
  const P = join(ROOT, ".playbook.json"), on = existsSync(P) && JSON.parse(readFileSync(P, "utf8")).optIns?.contractExamples === true;
  if (!on) { console.log("- guard:contract-examples is off: optIns.contractExamples isn't set"); return; }
  assert.ok(existsSync(join(ROOT, SPEC)), `${SPEC} is missing (start it with node scripts/playbook-drift.mjs --playbook <dir> --seed ${SPEC})`);
  const { problems, operations, examples } = contractProblems(JSON.parse(readFileSync(join(ROOT, SPEC), "utf8")));
  console.log(`- guard:contract-examples read ${examples} example(s) of ${operations} operation(s)`);
  assert.deepEqual(problems, []);
});
