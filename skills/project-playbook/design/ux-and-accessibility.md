# UX practices and accessibility

## How design work flows

1. **Feedback or an idea** becomes a short problem statement in the owner's words ("Add to calendar always opened the default app; people want to choose").
2. **A mockup first**, as a design artifact with artboards for each state and width. The mockup is the spec: the build matches it, and if the build changes it, the mockup is updated.
3. **Independent UI/UX review** of the mockup: consistency with the design system, phone layouts, contrast measured, missing states. See `process/decisions-and-reviews.md`.
4. **An ADR** if the feature has privacy, reliability or data stakes (randomizers, counting, admin).
5. **Build** with the shared components, then **look at staging** at the three widths in both modes.
6. **Polish on staging** in small PRs. The owner's notes from staging become their own short PRs.

## UX rules that recur

- **Explain why a choice exists when the platform can't know.** A web page can't see installed apps, so the calendar picker asks, and remembers only when the visitor ticks "Remember my choice".
- **Every state is designed:** empty, loading, error, too few results, ended or expired, offline.
- **Nothing jumps.** Reserve space for content that loads late (no layout shift on the landing page). Give a component one height across its states.
- **Fail soft.** A feature that errors hides itself and nothing else changes. Big features get a **kill switch** in settings that needs no deploy and survives redeploys.
- **Show what can't work here, switched off, and say where it works.** When the same page runs in more than one place (hosted and local, signed in and not), a control that can't work in one of them is shown disabled with a one-line reason ("Saves on your own copy only"), never hidden. Hidden controls make people think the feature is gone.
- **Undo instead of confirm** for reversible actions. Confirm only for irreversible ones.
- **Remember small preferences per browser** (`<project>.<key>` in localStorage, wrapped in try/catch). Store nothing on a server that doesn't need to be there.
- **Fair and honest:** random picks say they're random ("Nothing here is paid for or ranked"). Dates that are in doubt don't appear in titles, and you never show a past date as upcoming.
- **Links out are plain links**: no forms or pop-ups for third parties. In-app browsers (Instagram, TikTok) get a note to open the page in a real browser.
- **Delight is small and optional:** easter eggs and quips are short, one line, readable by screen readers, and still under reduced motion.

## Accessibility (minimum, every change)

- [ ] Text and accents pass **WCAG AA (4.5:1)** on their surfaces in **both modes**. Unselected or disabled states never drop below AA.
- [ ] Touch targets **≥ 40px**, buttons **44px**.
- [ ] **Every control shows a focus ring.** Dialogs open with focus on their title or the chosen option, so no ring shows until the visitor tabs.
- [ ] **Motion stops under `prefers-reduced-motion`**: things change instead of animating.
- [ ] **Every icon-only control has a tooltip and an `aria-label`.**
- [ ] Changing messages are announced through a hidden `role="status"` region.
- [ ] Keyboard alternatives for gestures (arrow keys for swipe, a grip for drag).
- [ ] Headings in order, landmarks present, a skip link.

## Performance budget habits

- Paint the right state before the script runs (pre-rendered view, header and search bar). The script then takes over without a flash.
- Ask for data from the file and the database together, draw whichever answers first, and never draw an older copy over a newer one.
- Load heavy parts (a map library) only when their view opens.
- Bound any loop that runs in the browser by both iterations **and** milliseconds, with a fallback path.
