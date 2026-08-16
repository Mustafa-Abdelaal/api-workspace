# Folders — User Guide

Folders are purely organizational — a way to keep a project's sidebar tidy as it grows past a handful of endpoints. They don't affect how a request behaves, what auth it uses, or anything else; they're just grouping.

- **Create a folder** from a project's sidebar, alongside creating endpoints.
- **Drag and drop** endpoints and folders to reorder them or move them into a folder.
- **Nesting** goes one level deep — a folder can hold endpoints and sub-folders, but a sub-folder can't itself contain another sub-folder. If you try to drag a folder into another folder that's already nested, Postboy blocks it with an explanation.
- **Rename or delete** a folder from its right-click context menu. Deleting a folder moves any endpoints inside it back to the project's root (they aren't deleted) — but a sub-folder inside the deleted folder is deleted along with it.

> Creating, renaming, or deleting a folder requires the **Owner** or **Backend** role on the project — Frontend/QA members can see and use folders, but can't reorganize them.
