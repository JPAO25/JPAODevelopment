// Design-system guard (playbook: design/design-system-standard.md). One palette, used by name; one value for
// each page-shell size; every page identity sets the same variables in light, system dark and button dark, with
// the two dark blocks identical; and no merge-conflict markers anywhere (one silently drops the next CSS rule).
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import C from "./playbook.config.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(ROOT, p), "utf8");
const noComments = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "");
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// The declarations of every rule whose selector is exactly `selector` (outside or inside @media), in order.
export function ruleBodies(css, selector) {
  const out = [], re = new RegExp(`(^|[}\\s;])${esc(selector)}\\s*\\{([^{}]*)\\}`, "g");
  for (const m of noComments(css).matchAll(re)) out.push(m[2]);
  return out;
}
// The custom properties a declaration block sets, as { name: value }.
export const vars = (body = "") => Object.fromEntries([...body.matchAll(/--([\w-]+)\s*:\s*([^;]+);?/g)].map((m) => [m[1], m[2].trim()]));
// The dark-mode block for the system setting: the rule inside @media (prefers-color-scheme:dark).
export function systemDark(css, view) {
  const sel = view ? `:root[data-view="${view}"]:not([data-theme="light"])` : `:root:not([data-theme="light"])`;
  for (const m of noComments(css).matchAll(/@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)\s*\{([\s\S]*?\})\s*\}/g)) {
    const b = ruleBodies(m[1], sel);
    if (b.length) return b[0];
  }
  return null;
}

test("the identity parser reads the three blocks", () => {
  const css = `:root[data-view="m"]{--ink:#111;--s-1:#fff}
@media (prefers-color-scheme:dark){:root[data-view="m"]:not([data-theme="light"]){--ink:#eee;--s-1:#000}}
:root[data-view="m"][data-theme="dark"]{--ink:#eee;--s-1:#000}`;
  assert.deepEqual(vars(ruleBodies(css, ':root[data-view="m"]')[0]), { ink: "#111", "s-1": "#fff" });
  assert.deepEqual(vars(systemDark(css, "m")), vars(ruleBodies(css, ':root[data-view="m"][data-theme="dark"]')[0]));
});

test("no merge-conflict markers anywhere in the source", () => {
  const bad = [];
  const walk = (dir) => {
    if (!existsSync(join(ROOT, dir))) return;
    for (const f of readdirSync(join(ROOT, dir))) {
      const p = join(dir, f);
      if (statSync(join(ROOT, p)).isDirectory()) { if (f !== "node_modules") walk(p); continue; }
      if (!/\.(js|mjs|ts|css|html|md|json|sql|ya?ml)$/.test(f)) continue;
      read(p).split("\n").forEach((l, i) => { if (/^(<{7}|={7}|>{7})( |$)/.test(l)) bad.push(`${p}:${i + 1}`); });
    }
  };
  C.sourceFolders.forEach(walk);
  assert.deepEqual(bad, [], "a merge marker in a stylesheet silently drops the rule after it");
});

for (const theme of C.themeFiles.filter((f) => existsSync(join(ROOT, f)))) {
  const css = read(theme), body = noComments(css);

  test(`${theme}: the palette is defined once, in :root`, () => {
    const top = vars(ruleBodies(css, ":root")[0]);
    for (const [name, hex] of Object.entries(C.palette)) {
      assert.equal((top[name] || "").toLowerCase(), hex.toLowerCase(), `--${name} is ${hex} in :root`);
      assert.equal(body.match(new RegExp(`--${esc(name)}\\s*:`, "g")).length, 1, `--${name} is set in one place only`);
    }
  });

  test(`${theme}: brand colours are used through their names, never typed in again`, () => {
    for (const [name, hex] of Object.entries(C.palette)) {
      const uses = [...body.matchAll(new RegExp(`(--[\\w-]+)?\\s*:[^;{}]*${esc(hex)}\\b`, "gi"))].filter((m) => m[1] !== `--${name}`);
      assert.deepEqual(uses.map((m) => m[0].trim().slice(0, 80)), [], `use var(--${name}) for ${hex}`);
    }
  });

  test(`${theme}: the two copies of the dark colours (system setting, header switch) are identical`, () => {
    const sys = systemDark(css, null), btn = ruleBodies(css, ':root[data-theme="dark"]')[0];
    assert.ok(sys != null && btn != null, 'dark mode is written for the system setting and for [data-theme="dark"]');
    assert.deepEqual(vars(btn), vars(sys), "keep both dark blocks the same");
  });

  test(`${theme}: the page-shell sizes are shared tokens`, () => {
    const top = vars(ruleBodies(css, ":root")[0]);
    for (const [name, value] of Object.entries(C.shell)) assert.equal(top[name], value, `--${name} is ${value}`);
  });

  for (const view of C.identities) {
    test(`${theme}: page identity "${view}" sets the contract in light and dark`, () => {
      const light = vars(ruleBodies(css, `:root[data-view="${view}"]`)[0]);
      const sys = systemDark(css, view);
      const btn = ruleBodies(css, `:root[data-view="${view}"][data-theme="dark"]`)[0];
      assert.ok(sys != null, `${view}: a system-dark block inside @media (prefers-color-scheme:dark)`);
      assert.ok(btn != null, `${view}: a button-dark block [data-theme="dark"]`);
      const dark = vars(sys), button = vars(btn);
      for (const v of C.identityVars) {
        assert.ok(light[v], `${view} light sets --${v}`);
        assert.ok(dark[v], `${view} dark sets --${v}`);
      }
      assert.deepEqual(button, dark, `${view}: the two dark blocks are identical`);
      for (const v of Object.keys(light)) assert.ok(v in dark, `${view}: dark sets --${v}, which light sets`);
    });
  }
}

test("guard:design: base.css types no brand colour: it reads them from the theme", { skip: !C.baseCss || !existsSync(join(ROOT, C.baseCss)) }, () => {
  const body = noComments(read(C.baseCss));
  const hits = Object.values(C.palette).filter((hex) => new RegExp(`${esc(hex)}\\b`, "i").test(body));
  assert.deepEqual(hits, [], "use var(--…) in base.css");
});
