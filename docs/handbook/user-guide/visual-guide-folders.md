# Folders — A Visual Walkthrough

A screenshot-by-screenshot tour of Folders: the drag-and-drop grouping system that keeps a
project's Endpoints sidebar tidy as it grows. This is the *picture book* version — for the
complete written reference (nesting limits, permissions, deletion behavior), see the
[Folders guide](folders.md) and its [technical deep-dive](../technical/folders.md).

> **How to read this page:** Every screenshot is followed by a plain-language explanation of what to
> click and why. Some steps also have a collapsed **⚙ Technical note** right under them — that's for
> engineers who want to know what's happening under the hood. If you're not that person, just skip past
> the little arrow and keep reading normally; nothing after it is required to finish the walkthrough.

---

## 1. The Endpoints sidebar at a glance

A project's sidebar lists Folders and Endpoints side by side under **Endpoints** — folders always
sort above the ungrouped endpoints sitting at the project's root:

![The full workspace after selecting a project: the left sidebar shows a Folders group (Shipments, Carriers, Warehousing) above three ungrouped endpoints (Login, List Warehouses, List Invoices)](images/folders/01-workspace-full.png)

Close up, the same tree — folder rows have a folder icon and a chevron; endpoint rows show their
HTTP method badge instead:

![Close-up of the Endpoints panel: three collapsed folders (Shipments, Carriers, Warehousing) above POST Login, GET List Warehouses, and GET List Invoices](images/folders/02-sidebar-tree-closeup.png)

---

## 2. Creating a folder

Click the **folder-plus icon** next to Endpoints' **+** button to create a new folder at the
project's root:

![The Endpoints panel with an empty "Folder name…" input open below the existing folders, above the ungrouped endpoints](images/folders/03-new-folder-empty.png)

Type a name and press **Enter** (or click away) to commit it:

![The same input filled in with "Returns"](images/folders/04-new-folder-filled.png)

The new folder appears immediately, empty, ready to receive endpoints or sub-folders.

---

## 3. Opening a folder

Click a folder row (not just its chevron — the whole row toggles it) to expand it and see what's
inside:

![The Shipments folder expanded, showing three endpoints inside it: GET List Shipments, POST Create Shipment, and GET Get Shipment](images/folders/05-folder-expanded.png)

<details>
<summary>⚙ Technical note</summary>

Which folders are open is saved in this browser's local storage, per user and project
(`lib/sidebarFolders.ts`), so it survives a reload or a project switch. The folders around the
endpoint you have open are also opened when you switch to its tab, when the sidebar first loads
and when the endpoint moves.
</details>

---

## 4. Hovering, right-clicking, and the actions menu

Hover a folder row to reveal its action cluster — **Rename**, **New Subfolder**, **Move to…**, and
**Delete** — matching the same hover pattern an endpoint row uses:

![Close-up of the Shipments folder row on hover, showing four icon buttons: pencil (rename), folder-plus (new subfolder), folder-arrow (move to), and trash (delete)](images/folders/06-hover-actions-closeup.png)

The same four actions are also reachable by right-clicking the row for a context menu — useful if
the sidebar is narrow enough that the hover cluster wouldn't fit anyway. The menu also has
**Duplicate**, which copies the folder with its sub-folders and shared endpoints (it has no hover
icon),
**New workflow from folder** when the folder holds endpoints, and **Check folder** when it holds a
GET endpoint (see [Folders](folders.md)):

![A right-click context menu on the Shipments folder row with Rename, New Subfolder, Move to…, and Delete](images/folders/07-context-menu.png)

<details>
<summary>⚙ Technical note</summary>

The four-icon hover cluster only renders once the row's container is at least 257px wide; below
that it collapses to a single compact **⋯ More actions** dropdown trigger instead — the icons
wouldn't fit next to the folder name at that width without crowding it out. The right-click
context menu is unaffected by width. The four actions and **Duplicate** only appear if you have edit rights on the
project (**Owner** and **Backend** by default; the owner can grant or revoke them per member).
**Check folder** and **New workflow from folder** need no edit rights — see
[§13](#13-what-a-member-without-edit-rights-sees) below.
</details>

---

## 5. Renaming a folder

Click **Rename** (from the hover cluster or the context menu) to turn the row into an editable
text field, pre-filled with the current name:

![The Shipments row replaced by an editable text input reading "Shipment Orders", with the sibling Carriers folder visible below it](images/folders/08-rename-inline.png)

Press **Enter** to commit, or **Escape** to cancel without changing anything.

---

## 6. Nesting: creating a sub-folder

Click **New Subfolder** on an existing folder (here, Carriers) to open an inline input nested one
level deeper:

![The Carriers folder expanded showing a "Subfolder name…" input reading "International", above the folder's own GET List Carriers endpoint](images/folders/09-new-subfolder-inline.png)

Press **Enter** and the new folder appears as a child, indented under its parent.

<details>
<summary>⚙ Technical note</summary>

A brand-new sub-folder is always appended to the end of its parent's existing children (same
append-at-end convention `handleMoveTo` and the drag-reparent path use) — it never gets inserted in
the middle, regardless of where you clicked from.
</details>

---

## 7. Drag-and-drop: moving an endpoint into a folder

Grab an endpoint's drag handle (the six-dot grip that appears on hover, to the left of its method
badge) and drag it onto a folder row. A floating badge with the endpoint's method and name follows
your cursor while the original row fades in place:

![Mid-drag: the GET List Warehouses endpoint's floating drag badge hovering over the Warehousing folder row, with the original row faded at its old position](images/folders/10-drag-endpoint-into-folder.png)

Drop it, and — because this actually changed which folder the endpoint lives in — a confirmation
toast appears with an **Undo** button:

![A toast in the bottom-right reading 'Moved "List Warehouses"' with an Undo button, while the endpoint now sits nested under the Warehousing folder in the sidebar](images/folders/11-drag-dropped-toast-undo.png)

<details>
<summary>⚙ Technical note</summary>

The move persists immediately on drop — there's no separate save step. Undo re-issues the exact
same move with the endpoint's captured previous `folder_id`/`order`, restoring it exactly rather
than guessing a "close enough" position. A drag that only reorders an endpoint *within* its current
folder (or within the root list) skips the toast entirely — that's treated as a routine,
already-visible reorder, not the kind of silent restructuring the toast/Undo pattern exists to
surface.
</details>

---

## 8. Drag-and-drop: nesting one folder inside another

The same drag also works folder-onto-folder. Drop a folder onto the middle of another folder's row
to re-nest it as that folder's child — the target row gets a blue ring highlight:

![Mid-drag: the Returns folder's floating badge hovering over the highlighted Warehousing folder row](images/folders/12-drag-folder-nest-inside.png)

After the drop, expanding the target shows the moved folder now nested inside it, alongside
whatever was already there:

![Warehousing expanded, showing the pre-existing Inventory folder, the newly-nested Returns folder, and the List Warehouses endpoint moved in there in §7](images/folders/13-folder-nested-result.png)

<details>
<summary>⚙ Technical note</summary>

Each folder row is actually split into three invisible vertical drop bands while a drag is in
flight: the top and bottom thirds insert the dragged folder as a **sibling** immediately
before/after the hovered row (shown as a thin blue line at the row's edge, not the full ring), while
the middle third — what both screenshots above land on — re-parents it as a **child**, appended
after the target's existing children. Dragging a folder onto itself or onto one of its own
descendants is blocked when you let go: the hovered row shows a red "blocked" ring instead of the
blue one, and the drop handler refuses the move, with the server's own cycle check as defense in
depth. The band indicator follows the pointer
continuously, so moving within a row switches the preview between line and ring as you cross the
band boundaries, and the drop lands exactly where the preview shows. Dropping onto the thin strip at
the very bottom of the whole list (the **root drop zone**) always moves a folder back to the top
level — see [§12](#12-moving-an-endpoint-back-out-of-a-folder) for the endpoint equivalent.
</details>

---

## 9. Nesting depth and the indentation cap

Folders can nest up to 20 levels deep. The sidebar indents 24px per level for the first three
levels, takes one smaller step at the next, then stops shifting right, so a deep tree stays legible
instead of the rows squeezing down to nothing. Each open folder shows a guide line beside its
contents:

![A six-level-deep folder chain (Warehousing > Inventory > Bins > Zone A > Rack 1 > Shelf 3) with an endpoint inside Shelf 3 — indentation widens for the first three levels, takes a smaller step, then stops increasing](images/folders/14-deep-nesting.png)

<details>
<summary>⚙ Technical note</summary>

The 20-level cap is enforced server-side on both create and re-parent — a request past that depth
is rejected with a 422, not silently truncated. The visual indentation cap is a purely
cosmetic frontend choice (`FolderRow`'s recursive render) and has no bearing on the actual depth
limit; a folder eighteen levels deep is fully functional, it just renders at the same indentation as
one four levels deep.
</details>

---

## 10. Deleting a folder

Click **Delete** on a folder that has contents, and the confirmation dialog spells out exactly
what will happen — separately for endpoints (re-homed) and sub-folders (deleted):

![A "Delete folder" confirmation dialog reading: Delete folder "Warehousing"? 2 endpoints (including sub-folders) will be moved to the root level. 6 sub-folders (Inventory, Bins, Zone A, Rack 1, Shelf 3, and 1 more) will be permanently deleted.](images/folders/15-delete-confirmation.png)

Confirming shows the real result: every endpoint that was anywhere inside the deleted tree
reappears at the project's root, fully intact — while the folders themselves, and all their
sub-folders, are gone:

![The sidebar after deletion: Warehousing is gone, and both List Warehouses and Get Shelf Contents now sit as ungrouped endpoints at the root](images/folders/16-delete-result-rehomed.png)

<details>
<summary>⚙ Technical note</summary>

This isn't a single cascading delete — the two halves are handled differently on purpose. An
endpoint's `folder_id` is simply cleared (nulled), so it survives at the root exactly as it was.
A sub-folder, by contrast, has no independent existence once its parent is gone, so the whole
sub-tree of folders is deleted along with the one you targeted, at every depth.
</details>

---

## 11. The "Move to…" picker

Dragging isn't the only way to re-parent something. Click **Move to…** to open a dialog with a
dropdown of every other folder in the project (excluding the folder itself and anything already
inside it, to prevent an impossible cycle):

![The "Move to…" picker dropdown open, listing "None (root)", "Shipment Orders", and "Carriers" (the current selection, checked)](images/folders/17-move-to-picker.png)

Pick a destination — here, **None (root)** — and the folder moves there immediately, the same way
a drag would:

![The sidebar after the move: International now sits as its own root-level folder instead of nested inside Carriers](images/folders/18-move-to-result.png)

<details>
<summary>⚙ Technical note</summary>

This is the keyboard-reachable, non-drag equivalent of the exact same reparent mutation the
drag-and-drop path uses — it gets the same success toast and Undo behavior. If a folder is already
at the root and no other folder exists to move it into, the picker shows a plain "nothing to move
this into" message instead of an empty, useless dropdown.
</details>

---

## 12. Moving an endpoint back out of a folder

Dragging works in both directions. Drag an endpoint out of its folder toward the very bottom of the
list — a thin **root drop zone** strip appears there while any drag is active — to move it back to
the project's ungrouped root level:

![Mid-drag: the List Carriers endpoint's floating badge being dragged down past the last folder toward the bottom of the tree, near the root drop zone](images/folders/19-root-drop-zone.png)

Drop it, and the endpoint moves out of Carriers to sit as an ungrouped root-level endpoint, same as
any other:

![The sidebar after the drop: List Carriers now sits at the root, alongside Get Shelf Contents, Login, List Warehouses, and List Invoices — Carriers now reads "Empty folder"](images/folders/20-endpoint-moved-to-root.png)

---

## 13. What a member without edit rights sees

Folders are visible to every project member, but only a member with edit rights (**Owner** and
**Backend** by default; the owner can grant or revoke them per member) can reorganize them. Signed in as a
**QA** member without edit rights on the same project, the sidebar shows the identical
tree — but with no New Folder/New Endpoint buttons in the header, no drag handles, and no
rename/move/delete actions on any row. A folder that holds endpoints still has a right-click menu
(and a **⋯** button in a narrow sidebar) with **New workflow from folder**, plus **Check folder**
when it holds a GET endpoint. Hovering an endpoint row reveals only the personal **favorites**
star:

![The same Endpoints tree seen by a QA-role member: folders and endpoints are all visible and clickable, but there are no drag handles and no folder-plus/new-endpoint buttons in the header — hovering List Warehouses shows only the favorites star](images/folders/21-qa-readonly.png)

<details>
<summary>⚙ Technical note</summary>

This isn't just a hidden button — it's the same server-side edit-rights check used across the rest of the
content-authoring surface (Endpoints, Resources, Fields, DTOs, Environments). A member without edit
rights has their create/rename/move/delete request rejected server-side even if someone tried to call
the API directly; the UI simply doesn't offer controls that would only fail anyway.
</details>
