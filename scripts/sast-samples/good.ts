// The code scan's good samples in TypeScript.
type Row = { id: string; title: string };
const run = (input: string): unknown => JSON.parse(input); // good: js-eval
const go = (dir: string): void => { execFileSync("ls", [dir]); }; // good: js-shell
const agent: Agent = new Agent({ keepAlive: true, rejectUnauthorized: true }); // good: js-tls-off
const secret: string = crypto.randomUUID(); // good: js-weak-random
const h: string = createHash("sha256").digest("hex"); // good: js-weak-hash
const ip: string | null = req.headers.get("cf-connecting-ip"); // good: js-forwarded-for
const rows = await db.query<Row>("select * from t where id = $1", [id]); // good: js-sql-text
async function load(el: HTMLElement): Promise<void> {
  const r: Row = await (await fetch("/x")).json();
  el.innerHTML = `<p>${esc(r.title)}</p>`; // good: js-html-from-input
}
(other as Window).postMessage({ ok: true }, origin); // good: js-post-message-any
const cors: Record<string, string> = { "access-control-allow-origin": origin }; // good: js-any-origin
await db.query("select * from t where id = $1", [id]); // good: js-sql-text
