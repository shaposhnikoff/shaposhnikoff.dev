# Design rules

Read this before changing anything visible. The tokens live in section 1 of
`static/css/main.css`; this file says which one to use and why. The workflow and the checks are in
`.claude/skills/site-design/`.

## 1. The system: IBM Carbon

The site is a long-form technical notebook with a CV and project cards, read by engineers, recruiters
and radio amateurs. It is static Hugo with one hand-written CSS file and no component library.
What it needs from a design system is typography, spacing and a grid, not widgets.

Six official systems were compared:

| System | What it is best at | Verdict for this site |
|---|---|---|
| **IBM Carbon** | Technical documentation and editorial pages, flat surfaces, hairline grids | **Chosen.** The site already named IBM Plex first in its font stacks, used a spacing scale that is a subset of Carbon's, and separated tiles with 1px lines, which is Carbon's condensed gutter |
| Material 3 | Adaptive apps: panes, rails, large radii, tonal surfaces | Layouts assume app navigation; the shapes fight the terminal look |
| Apple HIG | Native apps on Apple platforms | No web grid or spacing scale to adopt |
| Fluent 2 | Microsoft 365 style productivity apps | 14px body suits dense tools, not long reading |
| Atlassian | Collaborative product UI | Good spacing guidance, but built around app shells |
| GitHub Primer | GitHub product UI | Close in spirit; app-oriented and 14px-dense |

Only Carbon supplies values. Three ideas from the others are adopted as principles, expressed in Carbon
tokens: supporting content moves below the main content on narrow screens (Material supporting pane),
layouts survive enlarged text and respect safe areas (HIG), and pages work from 320px without losing
content (Primer).

Sources: Carbon [2x Grid](https://carbondesignsystem.com/elements/2x-grid/overview/),
[Spacing](https://carbondesignsystem.com/elements/spacing/overview/),
[Typography](https://carbondesignsystem.com/elements/typography/overview/);
Material 3 [Canonical layouts](https://m3.material.io/foundations/layout/canonical-examples/overview);
Apple [Layout](https://developer.apple.com/design/human-interface-guidelines/layout);
Fluent 2 [Layout](https://fluent2.microsoft.design/layout);
Atlassian [Spacing](https://atlassian.design/foundations/spacing/);
Primer [Layout](https://primer.style/product/getting-started/foundations/layout/).

## 2. Grid and breakpoints

Columns come from dividing by two. Mobile first: write the narrow layout, then add to it.

| Name | Width | Page inset | Area tiles | Project tiles | Other |
|---|---|---|---|---|---|
| sm | from 320 | 16 | 1 | 1 | menu collapsed, all rows stacked |
| md | from 672 | 32 | 2 | 2 | date column appears in lists |
| lg | from 1056 | 32 | 4 | 2 | full menu, hero panel beside the title, section headings in the left quarter |

- Media queries use only `672px` and `1056px`, in range syntax: `(width >= 672px)`, `(width < 672px)`.
  Carbon's 1312 and 1584 exist for wider layouts, but the page container stops at 1056.
- The container is `--w-wide` (1056) and centered. Page-level blocks use `.wrap`.
- `--page-bleed` (lg only) is the distance from the content edge to the window edge, for a photo that leaves the container.
- Reading text never exceeds `--w-prose` (42rem).
- An odd last project tile spans its row, so the grid never shows an empty cell.
- Grid tracks that hold text are `minmax(0, 1fr)`, so long words cannot widen the page.
- Home sections and articles at lg follow a 1:3 split: heading or details in the first quarter, content in the
  other three.
- Tiles sit in one bordered grid with a 1px gap.

## 3. Spacing

| Token | px | Use |
|---|---|---|
| `--s-0` | 2 | optical nudges, focus ring offset |
| `--s-1` | 4 | title to its summary, list items |
| `--s-2` | 8 | icon to text, chips, compact padding |
| `--s-3` | 12 | label to heading, control padding |
| `--s-4` | 16 | default gap, heading to its text |
| `--s-5` | 24 | tile padding, paragraphs |
| `--s-6` | 32 | article details to text, h3 above |
| `--s-7` | 48 | section header to content, h2 above |
| `--s-8` | 64 | section header and color block padding |
| `--s-9` | 96 | hero top, footer top |

White space carries the structure:

- Space inside a group is smaller than the space around it. A heading is always closer to the text it
  introduces than to the text above.
- Important elements get more room, not more color.
- Equal items get equal gaps. At a breakpoint, move a whole step along the scale.
- Parents set the distance between children with `gap` or a sibling rule; components have no outer margin
  of their own.

## 4. Typography

IBM Plex Sans for text, IBM Plex Mono for metadata, labels and code. No web fonts are loaded: visitors
without Plex get their system font, so check that layouts do not depend on Plex widths.

| Token | Size | Use |
|---|---|---|
| `--fs-hero` | 42 / 76 / 92 | home hero only, light |
| `--fs-section` | 32 / 36 / 42 | home section headings and all page titles except home, light |
| `--fs-h1` | 28 / 32 / 36 | lead post and callsign on the home page |
| `--fs-h2` | 24 | section |
| `--fs-h3` | 20 | subsection, tile titles |
| `--fs-lead` | 18 | titles of list entries |
| `--fs-body` | 16 | text, h4 |
| `--fs-label` | 14 | navigation, code blocks, tables, buttons |
| `--fs-caption` | 12 | dates, tags, crumbs. The minimum |

- Weights: `--fw-regular` and `--fw-semibold`. `--fw-light` is for expressive type only (28px and up). `--fw-bold` belongs to the reader's bold setting.
- Line height: `--lh-tight` for headings, `--lh-base` for everything else, `--lh-solid` for ASCII art.
- rem sizes follow the reader's text-size control (90 to 150%); label and caption stay fixed on purpose.
- Rank by size, then weight, then space. Never skip a heading level. In Markdown start at `##`,
  because the template already prints the `h1`.

## 5. Components

| Token | px | Use |
|---|---|---|
| `--size-icon` | 16 | icons, brand mark |
| `--size-control` | 32 | buttons with the full menu (lg) |
| `--size-touch` | 48 | menu items and buttons below lg |
| `--size-header` | 48 | sticky header |
| `--size-tile` | 256 | minimum height of a home tile from md |
| `--size-photo` | 75vw, at most 384 | height of the home hero photo below lg |
| `--radius-sm` | 2 | inline code, keycaps, focus ring |
| `--radius` | 4 | every box and control, except tiles and color blocks, which are square |
| `--radius-full` | pill | status pills, dots |

- Surfaces are flat: a 1px `--rule` border, no shadows.
- In a row of tiles, titles and text align to the top, and the footer or arrow to the bottom.
- Wide tables and code scroll inside their own box.
- A focus ring is always visible.

**Alignment.** Header, title, body and footer start on one left key line. Rules drawn under a page header
run from key line to key line. A button without a border may extend past the line so that its glyph,
not its hit area, sits on it.

## 6. Color

Colors are semantic variables (`--fg`, `--fg-soft`, `--fg-muted`, `--bg*`, `--rule*`, status hues).
There is one accent, amber. `--accent` is for lines, dots and borders; text always uses `--accent-strong`,
because plain amber fails contrast on the light background. Text contrast is at least 4.5:1, or 3:1 for
large text, in both themes. Dark values are defined twice (explicit choice and system preference): change both.

**Expressive pages.** Every page opens in Carbon's expressive style: large light type, square corners and
color blocks. `--block*` is the dark surface and `--amber*` with `--on-amber` the accent surface; both look the
same in light and dark themes. The amber block and the primary button belong to the home page. Below the header,
article text stays productive (regular weight, plain background), because it is for long reading.

**Photo.** All page headers share one photo.

| | Below lg | From lg |
|---|---|---|
| Home | above the text, fades into the block | behind the text, ends at the amber panel |
| Other pages | behind the text, under `--scrim-strong` | in the right third beside the text |

Text over a photo always gets a scrim: `--scrim-soft` under large type, `--scrim-strong` under body text. The
opacities hold the contrast minimum even over white, because the screenshot audit does not measure contrast
against images.

## 7. What is not allowed

- Raw px, rem, em, ch or color values for spacing, type, radius or component size. Allowed literals:
  `0`, percentages, `fr`, `100vw`/`100dvh`, and `1px` for borders and hairline gaps.
- Inline `style` attributes or `<style>` blocks in templates and content.
- Breakpoints outside section 2.
- Tokens, components or values from another design system.
- A token used outside its family, such as a spacing step as a font size.

`lint-tokens.mjs` enforces this. The `@media print` block is exempt, since paper has its own density.
A new value needs a new token here and in `main.css`, with a reason, before it is used.

## 8. Definition of done

1. `lint-tokens.mjs` is clean.
2. `visual-check.mjs` is clean at 320, 671, 672, 1055, 1056 and 1312px, in light and dark.
3. The page also holds at 320px with the largest text setting (`--font-step 3`).
4. Someone has looked at the screenshots for alignment, white space, hierarchy and mobile layout.
