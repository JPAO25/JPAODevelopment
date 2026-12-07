// The quarantine list (playbook: core/validation.md; ADR-0001 rule 10). A truly flaky test is skipped while it's
// listed in tests/playbook.config.mjs, under `quarantine`, each entry with an owner and an expiry:
//
//   quarantine: [{ test: "tests/site.test.mjs > the map loads", owner: "<owner>", reason: "<what flakes, issue #>", expires: "YYYY-MM-DD" }]
//
// and the test itself asks: test("the map loads", { skip: quarantined("tests/site.test.mjs", "the map loads") }, …).
// guard:quarantine (tests/quarantine.test.mjs) fails more than five entries, an expired one, an entry that names no
// test, and any playbook guard test (a "guard:" test, or a test in a file the required job must run).
import C from "./playbook.config.mjs";

export const MAX_QUARANTINE = 5, WARN_DAYS = 14;
const today = () => new Date().toISOString().slice(0, 10);

// Why the test is skipped (its reason, owner and expiry), or false. An expired entry no longer skips.
export function quarantined(file, name, list = C.quarantine ?? [], now = today()) {
  const e = (Array.isArray(list) ? list : []).find((x) => x?.test === `${file} > ${name}`);
  return e && typeof e.expires === "string" && e.expires >= now ? `quarantined until ${e.expires} (${e.owner}): ${e.reason}` : false;
}
