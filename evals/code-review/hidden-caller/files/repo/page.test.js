import test from "node:test";
import assert from "node:assert";
import { db } from "./db.js";
import { userPage } from "./page.js";

db.rows.users = { 7: { id: 7, first: "Ada", last: "Byron" } };
test("shows the code", async () => assert.match(await userPage(7), /000007/));
