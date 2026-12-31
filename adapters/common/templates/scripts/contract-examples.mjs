// Every example in docs/api/openapi.json is there, and is true (playbook: core/engineering/api-design.md; ADR-0004
// rule 7). tests/contract-examples.test.mjs (guard:contract-examples) runs it.
//
// Each request body and each response that has content needs an example: `example`, `examples`, or the schema's own
// `examples`. One with no body (a 204) needs none, and neither does a file
// (an image, a zip). A parameter's or a
// header's example is optional. Every example that is there is checked against its own schema.
//
// The checker knows the schema words below and fails on any other, so it never passes over a rule it can't read. Use
// made-up data: an example never holds a real person's.
export const SPEC = "docs/api/openapi.json";
// A body with a type like the first needs no example; one like the second always does; any other does once it has a schema.
const FILE = /^(?:(?:image|audio|video|font)\/(?!.*[+]xml)|application\/(?:octet-stream|pdf|msword|zip|epub\+zip|gzip|wasm|x-(?:tar|gzip|zip-compressed|7z-compressed|bzip2?)|vnd\.(?:ms-|openxmlformats-|oasis\.opendocument\.)[^+]*)\s*(?:;|$))/i;
const READABLE = /^text\/|[/*]\*|[/+.-](?:json5?|jsonl|xml|ya?ml|toml|csv|sql|graphql|javascript|ndjson|x-www-form-urlencoded|form-data)\b/i;
const METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"];
// Words that only describe. discriminator only helps a reader pick: oneOf or anyOf does the checking.
const NOTES = ["title", "description", "default", "example", "examples", "deprecated", "readOnly", "writeOnly", "$comment", "externalDocs", "xml", "discriminator"];
const TYPES = { null: (v) => v === null, boolean: (v) => typeof v === "boolean", object: isObject, array: Array.isArray, string: (v) => typeof v === "string", number: (v) => typeof v === "number", integer: (v) => Number.isInteger(v) };
const FORMATS = {
  "date-time": (v) => /^\d{4}-\d{2}-\d{2}[Tt]([01]\d|2[0-3]):[0-5]\d:([0-5]\d|60)(\.\d+)?([Zz]|[+-]([01]\d|2[0-3]):[0-5]\d)$/.test(v) && isDate(v.slice(0, 10)),
  date: isDate, uuid: (v) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v),
  email: (v) => /^[^\s@]+@[^\s@]+$/.test(v), uri: (v) => /^[a-z][a-z0-9+.-]*:[^\s]+$/i.test(v),
  int32: (v) => Number.isInteger(v) && Math.abs(v) <= 2147483648 && v !== 2147483648, int64: (v) => Number.isInteger(v),
  float: () => true, double: () => true, password: () => true, byte: (v) => /^[A-Za-z0-9+/]*={0,2}$/.test(v) && v.length % 4 === 0,
};
function isObject(v) { return typeof v === "object" && v !== null && !Array.isArray(v); }
function isDate(v) { const t = Date.parse(`${v}T00:00:00Z`); return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v; }
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
// One text for one JSON value, whatever order its keys are in.
const same = (v) => Array.isArray(v) ? `[${v.map(same)}]` : isObject(v) ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${same(v[k])}`)}}` : JSON.stringify(v);
const size = (v) => [...v].length, count = (n) => Number.isInteger(n) && n >= 0, number = (n) => typeof n === "number";
const show = (v) => { const s = JSON.stringify(v); return s.length > 60 ? `${s.slice(0, 57)}…` : s; };
// Patterns are held to what JavaScript and Python read alike, so a document means the same on every stack: no lookbehind,
// \B, back reference, named group, inline flag or \p{…}. Each character, class or group may be repeated once.
export function portable(p) {
  const c = [...p], at = (i) => c.slice(i).join("");
  const escape = (i, inClass) => /^\\(?:[dDwWsSnrtfv]|x[0-9a-fA-F]{2}|u(?![dD][89a-fA-F])[0-9a-fA-F]{4}|[$^\\.*+?()[\]{}|/])/.exec(at(i).slice(0, 8))?.[0].length ?? (inClass && c[i + 1] === "-" ? 2 : 0);
  const open = [];
  let repeat = false;   // whether what came just before may be repeated
  for (let i = 0; i < c.length;) {
    const x = c[i];
    if (x === "\\") { if (c[i + 1] === "b") { repeat = false; i += 2; continue; } const n = escape(i, false); if (!n) return false; i += n; repeat = true; }
    else if (x === "[") {
      i += c[i + 1] === "^" ? 2 : 1;
      if (c[i] === "]") return false;
      while (i < c.length && c[i] !== "]") { const n = c[i] === "\\" ? escape(i, true) : 1; if (!n) return false; i += n; }
      if (i >= c.length) return false;
      i++; repeat = true;
    } else if (x === "(") { const kind = c[i + 1] === "?" ? c[i + 2] : null; if (kind && !":=!".includes(kind) || kind === undefined) return false; open.push(kind !== "=" && kind !== "!"); i += kind ? 3 : 1; repeat = false; }
    else if (x === ")") { if (!open.length) return false; repeat = open.pop(); i++; }
    else if ("*+?{".includes(x)) { const n = x === "{" ? /^\{\d{1,5}(?:,\d{0,5})?\}/.exec(at(i))?.[0].length : 1; if (!repeat || !n) return false; i += n; if (c[i] === "?") i++; repeat = false; }
    else if (x === "}" || x === "]") return false;
    else { repeat = !"|^$".includes(x); i++; }
  }
  return !open.length;
}
const regex = (p) => { try { return typeof p === "string" && portable(p) ? new RegExp(p, "u") : null; } catch { return null; } };
// A number as it's written, so 0.3 is a multiple of 0.1 and 3000000001 isn't one of 2.
const decimal = (n) => { const [, sign, whole, part = "", exp = "0"] = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]\d+))?$/.exec(String(n)); return [BigInt(sign + whole + part), Number(exp) - part.length]; };
function multiple(v, w) {
  const [a, x] = decimal(v), [b, y] = decimal(w), low = Math.min(x, y);
  return (a * 10n ** BigInt(x - low)) % (b * 10n ** BigInt(y - low)) === 0n;
}

// Each word: `ok`, whether the word itself is written right, and `check`, what's wrong with a value (null: nothing).
// check(value, word, schema). The words that hold other schemas are in SCHEMAS and checked in valueProblems.
export const WORDS = {
  type: { ok: (w) => (Array.isArray(w) ? w.length > 0 && w.every((t) => has(TYPES, t)) : has(TYPES, w)), check: (v, w) => ([w].flat().some((t) => TYPES[t](v)) ? null : `isn't ${[w].flat().join(" or ")}`) },
  enum: { ok: (w) => Array.isArray(w) && w.length > 0, check: (v, w) => (w.some((x) => same(x) === same(v)) ? null : `isn't one of ${show(w)}`) },
  const: { ok: () => true, check: (v, w) => (same(v) === same(w) ? null : `isn't ${show(w)}`) },
  required: { ok: (w) => Array.isArray(w) && w.every((k) => typeof k === "string"), check: () => null },
  minLength: { ok: count, check: (v, w) => (typeof v === "string" && size(v) < w ? `is shorter than ${w}` : null) },
  maxLength: { ok: count, check: (v, w) => (typeof v === "string" && size(v) > w ? `is longer than ${w}` : null) },
  pattern: { ok: (w) => regex(w) !== null, check: (v, w) => (typeof v === "string" && !regex(w).test(v) ? `doesn't match ${w}` : null) },
  format: { ok: (w) => has(FORMATS, w), check: (v, w) => ((w.startsWith("int") ? typeof v === "number" : typeof v === "string") && !FORMATS[w](v) ? `isn't a ${w}` : null) },
  minimum: { ok: number, check: (v, w) => (number(v) && v < w ? `is under ${w}` : null) },
  maximum: { ok: number, check: (v, w) => (number(v) && v > w ? `is over ${w}` : null) },
  exclusiveMinimum: { ok: number, check: (v, w) => (number(v) && v <= w ? `isn't over ${w}` : null) },
  exclusiveMaximum: { ok: number, check: (v, w) => (number(v) && v >= w ? `isn't under ${w}` : null) },
  multipleOf: { ok: (w) => Number.isFinite(w) && w > 0, check: (v, w) => (!number(v) ? null : Math.abs(v) > Number.MAX_SAFE_INTEGER ? `is too large to check against multipleOf ${w}` : multiple(v, w) ? null : `isn't a multiple of ${w}`) },
  minItems: { ok: count, check: (v, w) => (Array.isArray(v) && v.length < w ? `has fewer than ${w} items` : null) },
  maxItems: { ok: count, check: (v, w) => (Array.isArray(v) && v.length > w ? `has more than ${w} items` : null) },
  uniqueItems: { ok: (w) => typeof w === "boolean", check: (v, w) => (w && Array.isArray(v) && new Set(v.map(same)).size < v.length ? "has the same item twice" : null) },
  minProperties: { ok: count, check: (v, w) => (isObject(v) && Object.keys(v).length < w ? `has fewer than ${w} fields` : null) },
  maxProperties: { ok: count, check: (v, w) => (isObject(v) && Object.keys(v).length > w ? `has more than ${w} fields` : null) },
};
const isSchema = (s) => typeof s === "boolean" || isObject(s), list = (w) => Array.isArray(w) && w.length > 0 && w.every(isSchema), map = (w) => isObject(w) && Object.values(w).every(isSchema);
export const SCHEMAS = { $ref: (w) => typeof w === "string", properties: map, additionalProperties: isSchema, items: isSchema, allOf: list, anyOf: list, oneOf: list, not: isSchema, $defs: map };
const inner = (s) => [...Object.values(s.properties ?? {}), ...Object.values(s.$defs ?? {}), s.additionalProperties, s.items, s.not, ...(s.allOf ?? []), ...(s.anyOf ?? []), ...(s.oneOf ?? [])].filter(isSchema);

// What a "#/…" reference points to in doc, or undefined.
export function pointer(doc, ref) {
  if (typeof ref !== "string" || !ref.startsWith("#")) return undefined;
  let at = doc;
  try { for (const k of decodeURIComponent(ref.slice(1)).split("/").slice(1).map((x) => x.replace(/~1/g, "/").replace(/~0/g, "~"))) { if (typeof at !== "object" || at === null || !has(at, k)) return undefined; at = at[k]; } } catch { return undefined; }
  return at;
}

// The words in a schema (and every schema it leads to) that the checker can't read: ["at: …"].
export function wordProblems(doc, schema, at, seen = new Set()) {
  if (typeof schema === "boolean" || seen.has(schema)) return [];
  if (!isObject(schema)) return [`${at}: isn't a schema`];
  seen.add(schema);
  const out = [];
  for (const [k, w] of Object.entries(schema)) {
    if (k.startsWith("x-") || NOTES.includes(k)) continue;
    const known = has(WORDS, k) ? WORDS[k].ok : has(SCHEMAS, k) ? SCHEMAS[k] : null;
    if (!known) out.push(`${at}: the checker doesn't know the schema word "${k}"${k === "nullable" ? ' (since OpenAPI 3.1: "type": ["string", "null"])' : ""}. Write it with words it knows, or ask for it in the playbook`);
    else if (!known(w)) out.push(`${at}: "${k}" can't be read: ${show(w)}`);
  }
  if (out.length) return out;
  if (schema.$ref !== undefined) { const to = pointer(doc, schema.$ref); out.push(...(to === undefined ? [`${at}: ${schema.$ref} leads nowhere in this document`] : wordProblems(doc, to, schema.$ref, seen))); }
  for (const s of inner(schema)) out.push(...wordProblems(doc, s, at, seen));
  return out;
}

// What's wrong with a value under a schema whose words are all readable: ["$.a.b isn't string"]. side is "request" or
// "response": a request leaves out what is readOnly, a response what is writeOnly.
export function valueProblems(doc, schema, v, side = "response", path = "$", depth = 0) {
  if (schema === true) return [];
  if (schema === false) return [`${path} isn't allowed`];
  if (depth > 200) return [`${path}: its schema refers to itself without end`];
  const out = [], go = (s, x = v, p = path) => valueProblems(doc, s, x, side, p, depth + 1);
  for (const [k, w] of Object.entries(schema)) { const m = has(WORDS, k) ? WORDS[k].check(v, w, schema) : null; if (m) out.push(`${path} ${m}`); }
  if (schema.$ref !== undefined) out.push(...go(pointer(doc, schema.$ref)));
  if (isObject(v)) {
    const props = schema.properties ?? {}, hidden = side === "request" ? "readOnly" : "writeOnly";
    const isHidden = (s) => isObject(s) && (s[hidden] === true || (s.$ref !== undefined && pointer(doc, s.$ref)?.[hidden] === true));
    for (const k of schema.required ?? []) if (!has(v, k) && !(has(props, k) && isHidden(props[k]))) out.push(`${path} has no ${k}`);
    for (const [k, x] of Object.entries(v)) {
      if (has(props, k)) out.push(...go(props[k], x, `${path}.${k}`));
      else if (schema.additionalProperties === false) out.push(`${path} has the unknown field ${k}`);
      else if (schema.additionalProperties !== undefined) out.push(...go(schema.additionalProperties, x, `${path}.${k}`));
    }
  }
  if (Array.isArray(v) && schema.items !== undefined) v.forEach((x, i) => out.push(...go(schema.items, x, `${path}[${i}]`)));
  for (const s of schema.allOf ?? []) out.push(...go(s));
  if (schema.anyOf && !schema.anyOf.some((s) => !go(s).length)) out.push(`${path} matches none of anyOf`);
  if (schema.oneOf) { const n = schema.oneOf.filter((s) => !go(s).length).length; if (n !== 1) out.push(`${path} matches ${n} of oneOf, not one`); }
  if (schema.not !== undefined && !go(schema.not).length) out.push(`${path} matches what it must not`);
  return out;
}

// Every problem in the document, and how many operations and examples were read.
export function contractProblems(doc) {
  const problems = new Set(), done = new Map();   // each schema, and the sides its own examples were checked for
  let operations = 0, examples = 0;
  if (!isObject(doc)) return { problems: [`${SPEC}: isn't an object`], operations, examples };
  const bad = (m) => problems.add(m);
  const deref = (o, at) => { let n = 0; while (isObject(o) && typeof o.$ref === "string") { const to = pointer(doc, o.$ref); if (to === undefined || ++n > 50) { bad(`${at}: ${o.$ref} leads nowhere in this document`); return null; } o = to; } return isObject(o) ? o : null; };
  const check = (schema, value, side, at) => { examples++; for (const p of valueProblems(doc, schema, value, side)) bad(`${at}: ${p}`); };
  // The examples written inside a schema, at any depth.
  const own = (schema, side, at) => {
    if (!isObject(schema) || done.get(schema)?.has(side)) return;
    done.set(schema, (done.get(schema) ?? new Set()).add(side));
    if (schema.examples !== undefined && !Array.isArray(schema.examples)) bad(`${at}: a schema's "examples" is a list`);
    for (const v of [...(Array.isArray(schema.examples) ? schema.examples : []), ...(has(schema, "example") ? [schema.example] : [])]) check(schema, v, side, `${at}, a schema's own example`);
    if (schema.$ref !== undefined) own(pointer(doc, schema.$ref), side, schema.$ref);
    for (const s of inner(schema)) own(s, side, at);
  };
  // A parameter, a header, or one media type of a body: its examples, checked. needed: having none is a problem.
  const holder = (h, side, at, needed) => {
    const given = [];
    if (has(h, "example")) given.push(["example", h.example]);
    if (h.examples !== undefined && !isObject(h.examples)) bad(`${at}: "examples" is an object of named examples`);
    for (const [name, e] of Object.entries(isObject(h.examples) ? h.examples : {})) {
      const x = deref(e, `${at}, example ${name}`);
      if (x && has(x, "value")) given.push([`example ${name}`, x.value]); else if (x) bad(`${at}, example ${name}: has no "value" (one kept elsewhere can't be checked)`);
    }
    if (h.schema === undefined) { if (given.length || needed) bad(`${at}: has no schema to check an example against`); return; }
    const words = wordProblems(doc, h.schema, at);
    if (words.length) { words.forEach(bad); return; }
    for (const [name, v] of given) check(h.schema, v, side, `${at}, ${name}`);
    const top = isObject(h.schema) ? h.schema : {}, target = top.$ref ? pointer(doc, top.$ref) : null;
    const inSchema = [top, target].some((s) => isObject(s) && ((Array.isArray(s.examples) && s.examples.length) || has(s, "example")));
    own(h.schema, side, at);
    if (needed && !given.length && !inSchema) bad(`${at}: has no example`);
  };
  const content = (c, side, at) => {
    for (const [type, media] of Object.entries(isObject(c) ? c : {})) {
      holder(isObject(media) ? media : {}, side, `${at} (${type})`, !FILE.test(type) && (READABLE.test(type) || media?.schema !== undefined));
    }
  };
  const pathItem = (raw, name) => {
    const item = deref(raw, name);
    if (!item) return;
    for (const m of METHODS) {
      const op = item[m];
      if (!isObject(op)) continue;
      operations++;
      const at = `${m.toUpperCase()} ${name}`;
      for (const raw of [...(item.parameters ?? []), ...(op.parameters ?? [])]) { const p = deref(raw, at); if (p) { holder(p, "request", `${at}, parameter ${p.name}`, false); content(p.content, "request", `${at}, parameter ${p.name}`); } }
      const body = op.requestBody === undefined ? null : deref(op.requestBody, `${at}, request body`);
      if (body) content(body.content, "request", `${at}, request body`);
      for (const [code, raw] of Object.entries(op.responses ?? {})) {
        const r = deref(raw, `${at}, response ${code}`);
        if (!r) continue;
        content(r.content, "response", `${at}, response ${code}`);
        for (const [n, h] of Object.entries(r.headers ?? {})) { const x = deref(h, `${at}, response ${code}, header ${n}`); if (x) holder(x, "response", `${at}, response ${code}, header ${n}`, false); }
      }
      for (const [n, raw] of Object.entries(op.callbacks ?? {})) for (const [url, it] of Object.entries(deref(raw, `${at}, callback ${n}`) ?? {})) pathItem(it, `${url} (callback ${n} of ${at})`);
    }
  };
  for (const part of ["paths", "webhooks"]) for (const [name, item] of Object.entries(isObject(doc[part]) ? doc[part] : {})) if (!name.startsWith("x-")) pathItem(item, name);
  for (const [n, s] of Object.entries(doc.components?.schemas ?? {})) { const at = `#/components/schemas/${n}`, words = wordProblems(doc, s, at); if (words.length) words.forEach(bad); else if (!done.has(s)) own(s, "response", at); }
  return { problems: [...problems], operations, examples };
}
