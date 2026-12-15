# U3 Making folder nesting obvious in the sidebar

> **Read first:** `00-context.md`. **Goal:** proven patterns for a tree of folders and endpoints where a reader instantly sees what is inside what, in a dense sidebar with 100 to 1,000 items.

## Why it matters

The owner's words (2026-12-07): when a folder is open, *"the endpoints' list is almost on the same horizontal level as the folder itself, so it's hard to guess if the endpoint under a folder is inside the folder or outside of it. The tree really isn't visually built very good."* It is one of the two items he calls his daily pain and it waits for a design pick. Synced projects have about 120 endpoints grouped by tag.

## Questions

1. **Survey trees**: VS Code Explorer (indent guides, sticky scroll), JetBrains project view, Finder and Windows Explorer, GitHub's file tree, Postman, Insomnia, Bruno, Linear and Notion sidebars, Figma layers, Chrome DevTools Elements. Screenshots or links. What makes a nested row read as "inside"?
2. **Techniques and their evidence**: indent width (pixels per level) and when it is too small, vertical guide lines (and the "active guide" highlight), folder icons that change when open, a coloured left rail per folder, tinted background of an open folder's children, sticky parent rows while scrolling, a path breadcrumb above the list, row height and spacing, chevron placement and size, connector lines (tree-style `├──`), method badge alignment inside the nesting. Does any published research or design write-up compare them?
3. **Dense item names**: our rows show a coloured HTTP method plus the endpoint name or path, and many endpoints share names. How do others align method badges so nesting is not hidden by them?
4. **Deep nesting** (up to 20 levels): what happens to the indent when it is deep, and how do tools cope (shrinking, truncation, horizontal scroll, breadcrumb collapse)?
5. **Keyboard and accessibility**: the ARIA tree pattern (`role=tree`, `aria-level`), arrow-key behaviour, what screen readers announce for depth.
6. **Filtering and focus**: show only a folder's subtree, "focus this folder" (zoom in, as some tools do), collapse others, a recent and pinned section. Which are used enough to matter?
7. **Light and dark**: how guide lines and tints keep enough contrast in a paper-like light theme and a neon dark theme without clutter (the owner dislikes hover-icon clutter and wants a clean, IDE-like look).

## Already known

- A multi-project sidebar shows one project at a time; endpoint names use the full row width; bulk select and move exist; the tree supports drag and drop and Undo on delete and move.
- Owner rule: nesting must be visible at a glance in any tree (sidebar folders, response JSON); see U2 for the JSON side.

## Hand back

Three candidate designs with links or sketches, a verdict per technique (high, medium, low value), and the cheapest first experiment to show the owner.
