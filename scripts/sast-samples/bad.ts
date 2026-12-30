// The code scan's bad samples in TypeScript.
type Row = { id: string; title: string };
const run = (input: string): unknown => eval(input); // bad: js-eval
const go = (dir: string): void => { execSync(`ls ${dir}`); }; // bad: js-shell
const agent: Agent = new Agent({ keepAlive: true, rejectUnauthorized: false }); // bad: js-tls-off
const secret: string = String(Math.random()); // bad: js-weak-random
const h: string = createHash("sha1").digest("hex"); // bad: js-weak-hash
const ip: string | null = req.headers.get("x-forwarded-for"); // bad: js-forwarded-for
const rows = await db.query<Row>(`select * from t where id = ${id}`); // bad: js-sql-text
async function load(el: HTMLElement): Promise<void> {
  const r: Row = await (await fetch("/x")).json();
  el.innerHTML = `<p>${r.title}</p>`; // bad: js-html-from-input
}
(other as Window).postMessage({ ok: true }, "*"); // bad: js-post-message-any
const cors: Record<string, string> = { "access-control-allow-origin": "*" }; // bad: js-any-origin
await db.query(`select * from t where id = ${id}`); // bad: js-sql-text
