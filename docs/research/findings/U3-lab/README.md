# U3 lab

Scratch work behind `../U3-sidebar-tree-navigation.md`. Nothing here is wired into the app, its
scripts or CI. The numbers in `results/` came from one run on 2026-12-17: Linux VM, Node 22,
headless Chromium 158.0.8127.0 (playwright-core 1.63.0 with @sparticuz/chromium 158.0.1).
Geist and JetBrains Mono were not installed, so the browser fell back to other sans and mono
fonts; the mono fallback measured 7.23 px per character at 12 px, close to JetBrains Mono's 7.2.

## Open the demo

`demo.html` is one file with no packages and no network. Open it in any browser and use the
panel on the left: design (today, A, B, C), theme (Wanderer light, Duelist dark), editor or
read-only, sidebar width. Click folders to open them; select an endpoint to see the active guide.
The same choices work as URL options: `?design=a&theme=dark&role=editor&width=256&open=all`.

The "today" design copies the classes in `FolderRow.tsx`, `EndpointRow.tsx`, `MethodBadge.tsx` and
`index.css` (at `main` 5f1a302) as plain CSS, so the geometry matches but it is not the real
React tree. Sample data: about 120 endpoints grouped by tag, plus a 19-level chain.

## Run the measurements

```bash
cd docs/research/findings/U3-lab
npm install                              # playwright-core and a Chromium build, into this folder only
node measure.mjs demo.html results       # geometry, contrast, screenshots
node ax-dump.mjs ax-tree.html > results/results-ax.json   # accessibility tree, today's DOM vs the APG shape
python3 compose.py results               # side-by-side pictures (needs Pillow)
```

Set `CHROME_PATH` to use a local Chrome instead of the downloaded build.

## Files

| File | What it does |
|---|---|
| `demo.html` | The clickable demo: today's tree and candidates A, B, C |
| `measure.mjs` | For each design, role and width (220, 256, 320 px): x of each level's chevron, method and name, parent-to-child offsets, ragged edge of names; contrast of guides, bands and text by compositing in a canvas; screenshots |
| `ax-tree.html`, `ax-dump.mjs` | The same small tree in today's DOM shape, the APG shape and a flat shape; prints Chromium's computed level for each treeitem |
| `compose.py` | Joins the per-design screenshots into `compare-*.png` (order: today, A, B, C) |
| `launch.mjs` | Starts the browser for the two scripts |
| `results/results-geometry.json` | Pixel positions per level (x from the sidebar's left edge) |
| `results/results-contrast.json` | Contrast ratios against each theme's sidebar colour |
| `results/results-ax.json` | Computed treeitem levels |
| `results/*.png` | `compare-light`, `compare-dark`, `compare-deep` (today, A, B, C), `sticky-c-*` (C scrolled), `focus-c-light` (C with one folder focused), `deep-current` |

## Limits

- Plain DOM, not React: hover, drag and drop, inline rename and virtualisation are not modelled.
- One machine and one Chromium build; the Electron app ships its own Chromium, which may render a pixel differently.
- Chromium's accessibility tree as read over CDP gives `level` but not `posinset` or `setsize`,
  so the lab cannot show what a screen reader says for position.
