# Design system standard

How the look is built so it stays consistent as pages are added, whether by people or by agents. The rules marked **(tested)** are enforced by `tests/design.test.mjs` in the check. Every project keeps its own `docs/design-system.md` (the new-project skill seeds it) as the working reference.

## Principles

1. **Name every colour once; use it by name everywhere.** Typing a palette hex anywhere but its token definition fails **(tested)**.
2. **Layout and components are theme-neutral; themes supply the variables.** `base.css` reads only `var(--…)`. Anything it reads has a fallback or is set by every theme **(tested)**.
3. **One shared version of each component.** A page changes a component only through its colours, never with a second copy of the rule set **(tested)**.
4. **A page identity is a contract**, not a free-for-all (below) **(tested)**.
5. **The same thing has the same name everywhere** in the interface **(tested for key strings)**.
6. **Accessibility is a requirement, not polish:** AA contrast, 44px buttons, focus rings, reduced motion.
7. **Check a style change by computing it**, not by eyeballing it.

## Where styles live

| File | Holds |
|---|---|
| `src/styles/base.css` | Layout and every component, in theme-neutral terms |
| `src/themes/<theme>.css` | The theme's variables first, then a `/* @after-base */` line, then its own rules. The build puts the variables before `base.css` and the rules after it. Its first two lines name its fonts and browser-bar colours: `/* @fonts <url> */`, `/* @theme-color light #… dark #… */` |
| `src/app.js` | The few looks drawn in script (canvas backgrounds, tooltip placement, haptics), reading colours through `themeVar()` with fallbacks |

**Seasonal or brand themes:** name a theme after what it's for (`spring-2027.css`, `brand-2027.css`). The build picks it from the data, with a classic fallback, so the look changes when the season does. `--theme <name>` previews any theme.

### The order inside a theme file (add rules to their section, never at the end)

1. **Tokens** (`:root`): the palette, surfaces and ink for light, the two identical dark blocks, a "night" palette for anything on imagery.
2. **Decorations** only this theme draws.
3. **The page shell**: header spacing, heading sizes, button and chip sizes.
4. **Shared components.**
5. **One section per page identity**, each opening with its three colour blocks.
6. **Reduced motion**, last, so it wins.

A rule that overrides another belongs next to it. Better still, merge it into the rule it overrides.

## Tokens

| Group | Examples | Rule |
|---|---|---|
| **Palette** (fixed in both modes) | `--brand-primary`, `--brand-primary-deep`, `--accent-gold`, `--ink-on-paper` | Defined once in `:root`, used only through `var()` **(tested)** |
| **Surfaces and ink** (change with the mode) | `--s-0` … `--s-4` (page → raised card), `--ink`, `--ink-2`, `--ink-3`, `--accent`, `--line`, `--line-2`, `--hover`, shadows `--sh-1` … `--sh-3` | Dark mode is written **twice**, once for the system setting and once for the header switch, and the two must be **identical** **(tested)** |
| **Patterns** | `--edge-stripe`, `--track-stripe`, `--panel-edge` | Each gradient is written once in its token **(tested)** |
| **Page shell** | `--btn-h` 44px, `--btn-sm-h` 38px, `--btn-r` 12px, `--chip-h` 42px, `--card-r` 16px, `--h2-section` 30px, `--h1-page` clamp 40–64px | One value for every page **(tested)** |
| **Type** | `--display` (a characterful serif), `--body` (a clean sans) | Headlines and titles use display. Everything else uses body |

## Page identities

Each page can have its own colours under `<html data-view="…">`, set by the app when it renders the view.

**The contract (tested):** three blocks per identity:
1. `:root[data-view="x"]` (light);
2. `@media (prefers-color-scheme:dark) { :root[data-view="x"]:not([data-theme="light"]) }` (system dark);
3. `:root[data-view="x"][data-theme="dark"]` (button dark).

The two dark blocks are identical. Dark sets every colour light sets. All three set at least `--s-1 --s-2 --ink --accent --view-accent --view-scene --card-line`.

**Adding one:** add the view's header words, copy an existing identity's three blocks into a new section, check contrast (text and accent ≥ 4.5:1 on `--s-1` and `--s-2`), add the view to the identity list in the test, and reuse the shared components as they are.

## Components (document each one in the project's design-system page)

For each component, record its **name and code hook** (class, function), **anatomy**, **states**, **where it's used**, **motion** (and its reduced-motion version), **accessibility** (focus, labels, live regions), and whether it's **(tested)**. This set is a good starting list:

- **Buttons:** primary and secondary, 44px (38 small), 12px corners, one primary colour.
- **Phone tab bar:** five equal tabs, the middle one raised for the main action. One indicator for the current tab. It switches instantly, and tapping the current tab scrolls to its top.
- **Search bar:** the same one on every page that searches. It searches as you type, with no submit button.
- **Filter row:** pill chips, then a gap, then toggles, then **Reset** (dimmed until something is narrowed). One rule set for every page.
- **Card and row:** picture, time, title, place, tags, and a save button with a consistent label.
- **Detail sheet:** one layout on every page. It opens with focus on its title, has two equal main actions with captions, and is three columns on desktop and rows with labels on a phone.
- **Dialog:** a head, a body and a foot of buttons. Reused for every pick or confirm.
- **Undo row:** "Removed … · Undo", inline where the item was.
- **Tooltip:** always one line, after 300ms under a mouse or at once on focus. Every icon-only control has a tooltip **and** an `aria-label`.
- **Carousel:** arrows that switch off at the ends, edge fades, and a thin branded track.
- **Toast and quips:** at most 42 characters so they fit one line on a phone, read out through a hidden status region.
- **Tuck-away panel:** sends a card to a side tab, remembered per browser, and only transforms and opacity animate.
- **Drag and drop:** a mouse drags the card; a finger uses the grip or a long press (550ms). Show where it will land, explain a refused drop, and give haptics where supported.

## Words

Keep a list of shared interface strings in the design-system page and test the important ones. For example: "Save to My <List>" / "In My <List>", "Remove from your list", "Copy link", "Drag to move". Wording visitors read about privacy changes only with the owner's approval.

## Checking a style change

- the check runs the design and theme tests.
- A style-only change must look the same at **1440, 1024 and 390px**, in **light and dark**. Best: compare the computed styles of every element before and after with a browser automation script. On one project that meant about 45,000 elements across 8 states × 3 widths × 2 modes, and it caught a stray merge marker and a 20px breakpoint gap. At minimum, look at each page in both modes.
- **Merge-conflict markers** in a stylesheet silently drop the next rule. The tests reject them anywhere in the source **(tested)**.
