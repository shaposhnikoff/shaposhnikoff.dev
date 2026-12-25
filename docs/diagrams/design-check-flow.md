# Design check flow

Sources: `DESIGN.md`, `.claude/skills/site-design/`, `.claude/settings.json`.

```mermaid
flowchart TD
    A[Frontend change requested] --> B[Read DESIGN.md via site-design skill]
    B --> C[Edit CSS, layout or content]
    C --> D{lint-tokens hook}
    D -- violation --> C
    D -- clean --> E[visual-check: Hugo build in temp dir, headless Chrome]
    E --> F{Audit findings?}
    F -- yes --> C
    F -- no --> G[View screenshots: alignment, white space, hierarchy, mobile]
    G -- flaw found --> C
    G -- looks right --> H[Done, report pages and widths]
```

## Header navigation

```mermaid
flowchart LR
    W{Viewport width} -- below 1056 --> M[Burger, 48px targets]
    W -- 1056 and up --> N[Full menu in one row, 32px controls]
    M -- click burger --> O[Panel under header, scrolls if taller than the screen]
    O -- click burger --> M
```
