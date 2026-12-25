# Project rules

General project knowledge (structure, conventions, commands) is in `AGENTS.md` when that local file exists.

## Frontend work

This applies to every change that can alter a rendered page: `static/css/`, `static/js/`,
`layouts/`, and raw HTML, tables or images in `content/`. Plain text edits are exempt.

1. Before editing, read `DESIGN.md` and invoke the `site-design` skill.
2. Take every spacing, radius, font size, component size, color and breakpoint from the tokens
   in `static/css/main.css`. If none fits, change `DESIGN.md` and the token set first.
   Do not bring in values or components from another design system.
3. After editing, run the skill's screenshot check, look at the images, and fix what is wrong.
   The work is not done until the check is clean and the screenshots have been viewed.
