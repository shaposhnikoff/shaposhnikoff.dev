---
name: site-design
description: Design rules and visual QA for the shaposhnikoff.dev frontend. Use this skill for any work that can change how a page looks - creating or editing a page, section, layout, partial, shortcode or CSS, adding a table, image or raw HTML to content, changing spacing, fonts, colors or breakpoints, fixing something that looks off or breaks on mobile, or reviewing a design - even when the request does not mention design. It loads DESIGN.md before the edit and checks real screenshots after it.
---

# Site design

One design system (IBM Carbon, adapted in `DESIGN.md`) governs this site. Mixed systems look
wrong even when each piece looks fine alone, so values come from tokens, and the result is
judged from rendered screenshots, not from the code.

Run all commands from the repository root.

## 1. Before editing

1. Read `DESIGN.md` in full. It is short and holds the scales, the grid and the exceptions.
2. Find the existing class or component that already does the job. A new one needs a reason.
3. For a visible change to an existing page, capture it first so you can compare:
   `node .claude/skills/site-design/scripts/visual-check.mjs --out <scratch>/before /path/`

## 2. While editing

- Style through classes in `static/css/main.css`. Templates and content carry no `style` attributes.
- If no token fits, first try the neighboring step. If the design truly needs a new value, add the
  token to `main.css` and its row to `DESIGN.md` in the same change, and tell the user.
- Write the narrow layout first, then add `@media (width >= 672px)` and `(width >= 1056px)`.

A hook lints tokens after each Edit or Write. After shell edits, run it yourself:
`node .claude/skills/site-design/scripts/lint-tokens.mjs`

## 3. After editing: look at the real page

```bash
S=.claude/skills/site-design/scripts/visual-check.mjs
node $S --out <scratch>/after /changed/ /page/     # both themes, both sides of each breakpoint
node $S --out <scratch>/zoom --font-step 3 --widths 320,1056 --themes light /changed/
node $S --out <scratch>/menu --menu --widths 320,1055 /     # only if the header changed
```

With no paths it checks one page of every type; do that when shared CSS or a partial changed.
It builds into a temporary directory, so no dev server is needed. `--full` captures long pages whole.

The script reports overflow, broken key lines, small targets, heading order, small text and low
contrast. It cannot judge composition, so **open the PNGs with the Read tool**: at least the 320 and
1056 captures of each changed page type, plus one dark one. Go through:

- **Alignment**: do header, title, body, cards and footer share the left key line? In a row of tiles,
  do titles, text and arrows sit on common lines?
- **White space**: is a heading closer to its own text than to the text above? Are sections further
  apart than the items inside them? Any double gap or cramped edge?
- **Hierarchy**: is the first thing you notice the page title? Is there one accent, used sparingly?
- **Mobile**: one column, nothing cut off, no orphaned control, no word broken in the middle.

## 4. Fix and repeat

Fix every finding and every visual flaw caused by or touching your change, then rerun step 3 until
the script exits 0 and the images look right. Fix the cause in the shared rule, not with an override on
one page. If the same problem survives two attempts, stop and rethink the layout. Do not relax the
scripts to get a pass; if a rule is wrong, change `DESIGN.md` and the script together and say so.

Report what was checked (pages, widths, themes), what was fixed, and anything left open.
