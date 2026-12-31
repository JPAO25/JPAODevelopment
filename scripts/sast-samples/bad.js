// The code scan's bad samples (scripts/test_sast.py). Each line with a "bad:" note is found by that rule, and no other line is.
import { exec, exec as run, execSync, spawn } from "node:child_process";
import * as child from "node:child_process";
const proc = require("child_process");
import crypto, { createHash, createHmac } from "node:crypto";
eval(input); // bad: js-eval
const f = new Function("a", body); // bad: js-eval
setTimeout("go()", 10); // bad: js-eval
exec(`ls ${dir}`); // bad: js-shell
execSync("rm " + dir, { cwd }); // bad: js-shell
run(`ls ${dir}`); // bad: js-shell
child.exec("ls " + dir); // bad: js-shell
proc.exec(cmd); // bad: js-shell
require("node:child_process").exec(cmd); // bad: js-shell
spawn(cmd, args, { stdio: "pipe", shell: true }); // bad: js-shell
spawn(cmd, { shell: "/bin/bash" }); // bad: js-shell
child.spawn(cmd, args, { shell: useShell }); // bad: js-shell
fetchIt(url, { rejectUnauthorized: false }); // bad: js-tls-off
process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0"; // bad: js-tls-off
const sessionToken = Math.random().toString(36).slice(2); // bad: js-weak-random
const userOtp = Math.floor(Math.random() * 1e6); // bad: js-weak-random
const user = { apiKey: "k" + Math.random() }; // bad: js-weak-random
createHash("md5").update(x); // bad: js-weak-hash
crypto.createHmac("sha1", key); // bad: js-weak-hash
await crypto.subtle.digest("SHA-1", bytes); // bad: js-weak-hash
const ip = request.headers.get("X-Forwarded-For"); // bad: js-forwarded-for
const ip2 = req.headers["x-forwarded-for"]; // bad: js-forwarded-for
await db.query(`select * from t where id = '${id}'`); // bad: js-sql-text
await db.query("select * from t where id = " + id); // bad: js-sql-text
el.innerHTML = location.hash.slice(1); // bad: js-html-from-input
function show(el) {
  const q = new URLSearchParams(location.search).get("q");
  el.insertAdjacentHTML("beforeend", `<p>${q}</p>`); // bad: js-html-from-input
}
async function load(el) {
  const rows = await (await fetch("/data.json")).json();
  el.innerHTML = rows.map((r) => `<li>${r.title}</li>`).join(""); // bad: js-html-from-input
}
other.postMessage({ ok: true }, "*"); // bad: js-post-message-any
const headers = { "Access-Control-Allow-Origin": "*" }; // bad: js-any-origin
res.setHeader("access-control-allow-origin", "*"); // bad: js-any-origin
