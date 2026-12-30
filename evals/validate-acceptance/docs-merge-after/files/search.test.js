test("search by date", () => assert.deepEqual(search(events, "2030-03-12").map((e) => e.date), ["2030-03-12"]));
test("empty day", () => assert.equal(search(events, "2030-01-01").length, 0));
