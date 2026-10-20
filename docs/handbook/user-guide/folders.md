# Folders — User Guide

> Prefer pictures? [Folders — A Visual Walkthrough](visual-guide-folders.md)

Folders are purely organizational — a way to keep a project's sidebar tidy as it grows past a handful of endpoints. They don't affect how a request behaves, what auth it uses, or anything else; they're just grouping.

- **Create a folder** from a project's sidebar, alongside creating endpoints.
- **Drag and drop** endpoints to reorder them or move them into a folder, and drag folders onto the middle of another folder's row to re-nest them as its child — or onto the very top or bottom edge of a row to drop it *beside* that folder instead, reordering it as a sibling without re-nesting it. Drop onto the root drop zone to move a folder back to the top level. An endpoint **managed by sync** (from OpenAPI, in a project with an integration) only reorders within its folder: its folder comes from the backend's code, so dragging it into another folder turns the drag red, says so, and leaves it where it was. Folders themselves can still be renamed, moved and deleted; the next push files its endpoints back under the folder the code names.
- **Moving a folder** (re-nesting it, or via the right-click **Move to…** picker) or moving an endpoint into a different folder shows a confirmation toast naming what moved, with an **Undo** button that puts it straight back — no need to re-drag if it lands somewhere you didn't intend. A plain reorder — a folder dropped beside a sibling, or an endpoint reordered within the same folder — doesn't need this, since nothing structurally changed.
- **Nesting goes up to 20 levels deep** — folders can hold endpoints and sub-folders that deep, just like Postman or a regular file explorer. The only thing blocked is dragging a folder into itself or into one of its own sub-folders — Postboy simply won't let the drop land there.
- **Rename, delete, move, or add a sub-folder** from a folder row's hover actions (matching an endpoint row's own hover cluster) or its right-click context menu. Deleting a folder moves any endpoints inside it back to the project's root (they aren't deleted) — but any sub-folders inside the deleted folder are deleted along with it, at every depth.

> Creating, renaming, or deleting a folder requires edit rights on the project — the **Owner** and **Backend** members have them by default, and the owner can grant or revoke them per member in the Members tab. Members without edit rights can see and use folders, but can't reorganize them.
