---
name: ux-review
description: "Evaluate a page, flow or mockup, or a command-line tool's messages, for usability and accessibility against the playbook's design and UX standards: what a user is trying to do, where they'd get stuck, what fails WCAG 2.2 AA, and what breaks the design system, each finding with evidence and a fix. Use before building a new page or flow, before a style change merges, or when users report confusion."
---

# UX and accessibility review

Judges an interface by whether people can do what they came for, on any device, with any ability. The standards are `core/design/ux-and-accessibility.md` and `core/design/design-system-standard.md`.

**Pick the interface first.** Steps 2 to 6 are for pages. For a command-line tool, walk each task in a terminal instead: help text, defaults, error wording, exit codes, output without colour, use without a prompt. For something with no interface (a scheduled job, a library), review the messages or errors people receive, or report "Doesn't apply". For a mockup, mark whatever needs a running page as Not run.

## Steps

1. **Name the users and their top tasks**, from the charter and the requirements. A review without tasks becomes a list of opinions.
2. **Walk each task** at three widths (desktop, tablet, phone) and in light and dark, with a keyboard only, and with a screen reader for the key steps. Use test accounts and test payments only. Record each walk as **Done**, **Not run** (with why) or **Doesn't apply**. An agent without a screen reader checks the accessibility tree, says that's what it did, and lists the real check under **Waiting on you**. A walk that wasn't run is never reported as passed. Note every place a user would hesitate, guess, or be stopped.
3. **Check accessibility (WCAG 2.2 AA)**, with an automated checker where there is one, then by hand. Mark each A and AA criterion Pass, Fail, Not checked or Doesn't apply, and say "meets AA" only when none is Not checked. The ones most often missed:
   - text contrast at least 4.5:1, and 3:1 for large text and controls (the house standard asks 4.5:1 for all text);
   - every control reachable and usable by keyboard, with a visible focus;
   - names and roles for every control, labels for every input, alt text that says what an image is for;
   - targets at least 24 by 24 pixels (the house standard: 40, and 44 for buttons); nothing that needs a precise drag or a timed action;
   - errors named in words beside the field, not by colour alone;
   - motion that can be reduced, and no flashing;
   - no sideways scrolling at 320 pixels or at 200% text; status messages announced; the page's language set; focus never hidden behind something sticky; a sign-in that lets password managers work.
4. **Check the design system**: brand colours only through tokens, one shared version of each component, identities complete in light and dark.
5. **Check the words**: plain, specific, and the same word for the same thing everywhere; an empty state that says what to do; errors that say what happened and what to try.
6. **Rate each finding**: Blocker (a task can't be done, or an AA failure), Major (done with real difficulty, or a house standard missed), Minor (friction). Each has evidence (a screenshot, the element, the measured value) and a concrete fix.

## Output

`docs/research/<date>-ux-review-<area>.md`: the tasks and where each succeeded or stuck; the accessibility table; the design-system and words findings; "What's good and should stay". Blockers go to the owner at once. A style-only change also records that computed styles match before and after (`core/design/design-system-standard.md`).

## Guardrails

Review only. Wording visitors read about privacy or counting is the owner's to approve. Never judge by taste alone: every finding names the task it hurts or the rule it breaks.
