#!/usr/bin/env node
// Validates the data files before anything publishes them. Start small: every JSON file in data/ parses, and every
// link field is plain http(s). Grow it with the project's schema (a JSON Schema in data/*.schema.json) and a
// "no sudden drop" check against the published version (--previous <file>).
import { existsSync, readdirSync, readFileSync } from "node:fs";
const dir = new URL("../data/", import.meta.url), bad = [];
if (existsSync(dir)) for (const f of readdirSync(dir).filter((f) => f.endsWith(".json") && !f.endsWith(".schema.json"))) {
  let data; try { data = JSON.parse(readFileSync(new URL(f, dir), "utf8")); } catch (e) { bad.push(`${f}: ${e.message}`); continue; }
  JSON.stringify(data, (k, v) => { if (/^(url|u|site|link|href)$/i.test(k) && typeof v === "string" && v && !/^https?:\/\/\S+$/i.test(v)) bad.push(`${f}: ${k} is not an http(s) link: ${v.slice(0, 60)}`); return v; });
}
if (bad.length) { console.error(bad.join("\n")); process.exit(1); }
console.log("data/ is valid");
