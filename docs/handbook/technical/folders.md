# Folders — Technical Deep-Dive

Companion to the [Folders user guide](../user-guide/folders.md). This is a genuinely small module — the whole mechanism fits in one page.

---

## Structure

A Folder belongs to exactly one Project, and optionally to one parent Folder. The schema is a plain self-referencing `parent_id`. Nesting is capped at 20 levels deep, enforced server-side on both create and re-parent (`FolderService::assertWithinDepthLimit`) — past that, a folder tree becomes unreadable in the sidebar regardless of any client-side affordance, so the API rejects it with a 422 rather than letting it outrun the UI. What else *is* enforced (at move time, server-side, not just a UI restriction) is cycle safety: a Folder cannot be set as its own parent, and cannot be moved underneath any of its own descendants at any depth — `FolderService::assertNoCycle` walks the target parent's ancestor chain and rejects the move if the Folder being moved appears anywhere in it. Ordering within a level is a plain sortable position value, updated when you drag something to a new spot.

## Deletion behavior

Deleting a Folder is not a simple row delete with consequences left to chance — it relies on how the surrounding data is connected:

- Any **endpoint** that was inside the deleted folder has its folder reference cleared, not deleted — it reappears at the project's root level, fully intact.
- Any **sub-folder** inside the deleted folder is deleted along with it (a cascading delete, since a sub-folder's existence is entirely dependent on its parent).

## Permissions

Creating, renaming, reordering, and deleting a Folder all require the acting member to have edit rights on the project (Owner and Backend by default; the owner can grant or revoke them per member) — the same server-side check used consistently across the rest of the content-authoring surface (Endpoints, Resources, Fields, DTOs, Environments — see the [Project Settings technical guide](project-management.md#roles-whats-genuinely-enforced-precisely) for the full picture). Members without edit rights can see and navigate folders but any attempt to modify one is rejected server-side, not just hidden in the interface.

## Frontend

The tree renders recursively — one `FolderRow` per level, expand/collapse state and indentation compounding naturally with depth up to depth 3; past that, further nesting stops adding visual indentation (the row keeps its left border but stops shifting right) so a legitimately deep tree stays legible instead of collapsing into unreadably narrow rows.

Endpoint reordering/re-filing and folder re-parenting/reordering are both drag-and-drop interactions (the same underlying library used for Workflow step reordering — see the [Workflow technical guide](scenario-suite.md#frontend-architecture-for-this-module)), persisting immediately on drop rather than requiring a separate save step. Each folder row is split into three vertical drop bands while a drag is in progress (`lib/folderTree.ts`'s `resolveDropPosition`, driven by the dragged item's live position relative to the hovered row — `handleDragOver` runs on both `onDragOver` and `onDragMove`, since dnd-kit fires the former only when the hovered row changes): the outer thirds insert the dragged folder as a **sibling** immediately before/after the hovered folder, in that folder's own parent — shown as a thin insertion line above/below the row — while the middle third keeps the original re-parent-as-child behavior, appended at the end of the target's existing children (the same append-at-end convention "New Subfolder" uses), shown as the existing full-row ring highlight. Sibling inserts use a dense-index order write (`computeFolderMoveTarget`), the same single-row-mutation convention the endpoint same-folder reorder path already uses, rather than relying on gaps between existing `order` values. Dragging a folder onto the root drop zone still always appends it to the end of the root list — that zone is a single narrow strip, not a row with bands of its own; landing a folder at a specific position *within* the root list is done by dropping it onto another root folder's row instead. Dragging a folder onto itself or onto one of its own descendants (in any band) is blocked client-side at drop time — `handleDragEnd` refuses any target in `invalidDropIds` (the dragged folder plus every descendant), while the row itself stays droppable so it can show a red "blocked" ring as feedback — with the server's `assertNoCycle` check as defense in depth. The folder tree itself is ordinary server-fetched data, kept in the app's server-state cache layer like everything else that comes from the API — there's no folder-specific client-side store.

A folder re-parent (drag, in any band, or via the "Move to…" picker) and an endpoint move that changes its folder (drag, or `EndpointRow`'s "Move to…", which opens `EndpointMoveDialog` and puts the endpoint last in the picked folder) both capture the item's pre-move `parent_id`/`order` before firing the update, then — only on a successful write — show a toast with an Undo action that re-issues the same mutation with that captured prior state, restoring it exactly rather than re-deriving a "best guess" position. A drag that only reorders within the current parent — a folder sibling reorder via the outer bands, or an endpoint drag that stays in its current folder — deliberately skips this: that's the routine, already-visible list reorder every drag-sortable list in the app has, not the silent structural change the toast/Undo exists to surface.
