# Folders — Technical Deep-Dive

Companion to the [Folders user guide](../user-guide/folders.md). This is a genuinely small module — the whole mechanism fits in one page.

---

## Structure

A Folder belongs to exactly one Project, and optionally to one parent Folder. Nesting is explicitly capped at two levels: a Folder that already has a parent cannot itself be chosen as a parent for another Folder — enforced as a validation rule at creation and move time, not just a UI restriction. Ordering within a level is a plain sortable position value, updated when you drag something to a new spot.

## Deletion behavior

Deleting a Folder is not a simple row delete with consequences left to chance — it relies on how the surrounding data is connected:

- Any **endpoint** that was inside the deleted folder has its folder reference cleared, not deleted — it reappears at the project's root level, fully intact.
- Any **sub-folder** inside the deleted folder is deleted along with it (a cascading delete, since a sub-folder's existence is entirely dependent on its parent).

## Permissions

Creating, renaming, reordering, and deleting a Folder all require the acting member's project role to be Owner or Backend — the same server-side role check used consistently across the rest of the content-authoring surface (Endpoints, Resources, Fields, DTOs, Environments — see the [Project Settings technical guide](project-management.md#roles-whats-genuinely-enforced-precisely) for the full picture). Frontend/QA members can see and navigate folders but any attempt to modify one is rejected server-side, not just hidden in the interface.

## Frontend

Reordering and re-nesting is a drag-and-drop interaction (the same underlying library used for Workflow step reordering — see the [Workflow technical guide](scenario-suite.md#frontend-architecture-for-this-module)), which persists the new order/parent immediately on drop rather than requiring a separate save step. The folder tree itself is ordinary server-fetched data, kept in the app's server-state cache layer like everything else that comes from the API — there's no folder-specific client-side store.
