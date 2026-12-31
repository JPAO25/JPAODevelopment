// The code scan's good samples: safe ways to do the same things, and near misses. No rule finds a line here.
import { execFileSync, execSync, execSync as run, spawn } from "node:child_process";
import * as child from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
JSON.parse(input); // good: js-eval
setTimeout(() => go(), 10); // good: js-eval
execSync("git rev-parse HEAD"); // good: js-shell
execFileSync("ls", [dir]); // good: js-shell
spawn(cmd, args, { shell: false }); // good: js-shell
run("git status"); // good: js-shell
child.exec("git status", done); // good: js-shell
child.execFile("ls", [dir], { cwd }); // good: js-shell
render(page, { shell: "app" }); // good: js-shell
const m = /a(b)/.exec(text); // good: js-shell
fetchIt(url, { rejectUnauthorized: true }); // good: js-tls-off
const sessionToken = randomUUID(); // good: js-weak-random
const footprint = Math.random(); // good: js-weak-random
const delay = 1000 * Math.random(); // good: js-weak-random
createHash("sha256").update(x); // good: js-weak-hash
const ip = request.headers.get("cf-connecting-ip"); // good: js-forwarded-for
await db.query("select * from t where id = $1", [id]); // good: js-sql-text
await db.query(`select 1`); // good: js-sql-text
document.querySelector(`#${id}`); // good: js-sql-text
el.textContent = location.hash.slice(1); // good: js-html-from-input
el.innerHTML = "<b>hello</b>"; // good: js-html-from-input
async function load(el) {
  const rows = await (await fetch("/data.json")).json();
  el.innerHTML = rows.map((r) => `<li>${esc(r.title)}</li>`).join(""); // good: js-html-from-input
}
async function draw(el) {
  const rows = await (await fetch("/data.json")).json();
  el.innerHTML = rows.map(card).join("") + rows.length; // good: js-html-from-input
}
other.postMessage({ ok: true }, "https://app.example.com"); // good: js-post-message-any
const headers = { "Access-Control-Allow-Origin": "https://app.example.com" }; // good: js-any-origin
