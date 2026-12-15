# U2 Reading a big response at a glance

> **Read first:** `00-context.md`. **Goal:** the best known ways to make a large, deeply nested JSON response readable without using the mouse cursor as a ruler.

## Why it matters

The owner's words (2026-12-07): big responses turn *"into a mess of characters"*, he needs *"a good visual cleanup job … easy to understand the structure of it at a glance, instead of having to use my mouse cursor as a ruler"*. This is the second complaint: indent guides were added after the first (2026-11-09) and it is still not enough. The owner sees a sketch before anything is built, so the research should produce **candidate designs with pictures or links**, not one answer.

## Questions

1. **Survey the viewers**: Postman, Insomnia, Bruno, Hoppscotch, Yaak, Chrome DevTools (Network preview), Firefox's JSON viewer, `jless`, `fx`, `gron`, VS Code's JSON outline and sticky scroll, JSON Crack, Datasette, Gitpod and GitHub's code navigation. For each: how nesting is shown, search and filter, copy path, folding, breadcrumbs, size handling. Screenshots or links for each.
2. **Techniques for seeing structure at once**: indent guides with depth colours, sticky header showing the current path while scrolling (as VS Code does), a breadcrumb or path bar, a mini-outline or minimap, a type-and-count summary on collapsed nodes (`items: [12]`, `{8 keys}`), key-column alignment, table view for arrays of objects, collapse-by-depth buttons (level 1, 2, 3), "peek" of values, row banding, bracket matching, highlight of the node under the cursor with its parent chain. Which have evidence (studies, user feedback) of working?
3. **Arrays of objects.** A list of 50 orders is the most common big response. Grid or table view versus tree: how do tools offer it, and how do they switch?
4. **Search and filter**: JSONPath, JMESPath, `jq`-like filters in a dev tool without a scripting engine (our rules forbid free-text expressions for assertions; a view filter is different, say if it is acceptable and how others keep it safe).
5. **Colour and type cues**: colour-blind safe palettes for keys, strings, numbers, nulls, booleans, types shown as small badges; how to keep it readable in a light "paper" theme and a dark neon theme.
6. **Large responses.** Virtualised rendering of 10 MB or 100k nodes (libraries, tricks), lazy parsing in a worker, progressive display, what to do about numbers that lose precision in JavaScript (big integers). Cost versus benefit.
7. **The contract overlay** (our difference): colouring or marking fields that are in the contract, missing, extra or of a different type directly in the tree. Does any tool do this? Sketch how it could look.
8. **Evidence on reading**: eye-tracking or readability research for code and structured data (indentation width, line spacing, monospace choices, rainbow brackets). Keep to what is credible.

## Already known

- Our JSON tree has indent guides, folding, a Raw/Pretty switch, search inside the response, and keeps scroll and folded nodes when you switch tabs.
- Form first, JSON only when the user asks; the response is read-only so it is a viewer, not an editor.
- No second JSON library choice has been made; the tree is our own component.

## Hand back

Three candidate designs described in words and linked examples (conservative, bold, table-first), a verdict on each technique in question 2 (high, medium or low value for our users), and the cheapest first experiment.
