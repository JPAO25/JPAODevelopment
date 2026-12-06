# The {{PROJECT}} design system

How the look is built and how to change it without breaking consistency. `tests/design.test.mjs` enforces the rules marked **(tested)**. The standard behind this page is the playbook's `core/design/design-system-standard.md`.

## Where the styles live

| File | What it holds |
|---|---|
| `src/styles/base.css` | Layout and every component, in theme-neutral terms. No brand hex **(tested)** |
| `src/themes/default.css` | The theme: tokens in `:root`, then the dark blocks, then its sections in order |

### The theme, in order (add rules to their section, never at the end)

1. **Tokens.** 2. **Decorations.** 3. **The page shell.** 4. **Shared components.** 5. **One section per page identity.** 6. **Reduced motion**, last.

## Tokens

### Palette (fixed in both modes)

| Token | Value | Used for |
|---|---|---|
| `--brand` | `#C2283F` | Primary buttons, the logo |
| `--brand-deep` | `#A61E33` | Hover and pressed primary |
| `--gold` | `#F2C14E` | Accents |
| `--pine` | `#1E5A3F` | Secondary accent |
| `--ivory` | `#FFF8EC` | Cream panels, text on dark |

Every brand colour is named once and used through its name **(tested)**.

### Surfaces, ink and light (change with the mode)

`--s-0` … `--s-4`, `--ink`, `--ink-2`, `--ink-3`, `--accent`, `--line`. Dark mode is written twice (system setting, header switch), and the two copies are identical **(tested)**.

### The page shell

| Token | Value |
|---|---|
| `--btn-h` | 44px **(tested)** |
| `--btn-r` | 12px **(tested)** |
| `--card-r` | 16px **(tested)** |

Type: `--display` for headlines, `--body` for everything else.

## Page identities

| Page | `data-view` | Look |
|---|---|---|
| {{page}} | `{{view}}` | {{one line}} |

**The contract (tested):** three blocks (`:root[data-view="x"]`, the same inside `@media (prefers-color-scheme:dark)` with `:not([data-theme="light"])`, and `[data-theme="dark"]`). The dark blocks are identical, and all three set `--s-1 --s-2 --ink --accent`.

## Components

For each one: **name and code hook**, anatomy, states, where it's used, motion (and the reduced-motion version), accessibility, and whether it's **(tested)**.

- **Buttons** (`.btn`, `.btn.pri`): 44px, 12px corners, one primary colour.
- …

## Words

The same thing has the same name everywhere:
- "{{Save to My List}}" / "{{In My List}}" **(tested)**
- …

## Accessibility

- Text and accents pass WCAG AA (4.5:1) on their surfaces in both modes.
- Touch targets ≥ 40px, buttons 44px. Every control shows a focus ring.
- Motion stops under `prefers-reduced-motion`.
- Every icon-only control has a tooltip and an `aria-label`.

## Checking a change

- `npm run check` runs the design tests.
- A style-only change looks the same at 1440, 1024 and 390px in light and dark. Compare computed styles before and after.
