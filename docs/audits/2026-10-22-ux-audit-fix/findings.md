# Findings — 2026-10-22 `/ux-audit fix`

New findings from this run, P2→P3. Everything open from this morning's task test stays in
[its findings](../2026-10-22-ux-audit-tasks-core/findings.md); the three fixed here are in [`fixed.md`](fixed.md).

## P2

### UX-token-refresh-readonly — a member who can't edit has no "log in now"
- **Severity** P2 · **Persona** QA (and any view-only member) · **Lens** Feedback/state · **Size** S
- **Evidence** The read-only Login Token Automation view (`LoginTokenAutomationSection.tsx`, `!canEdit` branch) shows
  the summary and the login endpoint, but no Refresh Token. The automation does run for them, and a refresh would
  write to their own override (WF-ANY-01, `useUpsertEnvironmentVariable`). Raised by the product review of e03cf2c.
- **Repro** Sign in as a QA member → Project Settings → Auth → Login Token Automation.
- **Why it matters** Owner preference 9: everyone can use auth. A QA member whose token expired has to send a request
  and hope the 401 retry kicks in.
- **Direction** Show **Refresh Token** (or "Log in now") in the read-only view too; the toast already says "Your own
  {{token}}".
- **Fix-now?** No: it changes what a view-only member can do (a write path), so it waits for promotion.

## P3

### UX-move-dialog-extra-step — Move to… needs a click before you can pick
- **Severity** P3 · **Persona** Power · **Lens** Efficiency · **Size** S
- **Evidence** `EndpointMoveDialog.tsx` and `FolderRow.tsx`'s Move dialog hold only `FolderTreePicker`, which opens
  on a click on *Select folder*; moving five requests costs five extra clicks. The "Moved …" toasts (Move to… and drag,
  `FolderTreePanel.tsx:623`) don't name the target, and the endpoint dialog's empty state names "New folder", an
  icon-only button. Raised by the product review of ba8f98a.
- **Repro** Endpoint "…" → Move to… → the picker is closed.
- **Direction** Open the list with the dialog (a `defaultOpen` on the picker), "Moved "Get book" to Books", the
  FolderPlus icon beside the words.
- **Fix-now?** Next fix run (needs the drag toast changed in step).

### UX-token-pointer-when-configured — the Extractions pointer reads as if automation is off
- **Severity** P3 · **Persona** Both · **Lens** Feedback/state · **Size** S
- **Evidence** `ScriptsEditor.tsx`'s pointer always says "To have Postboy log in again by itself … use Login Token
  Automation", even when the environment's auth config already has a login endpoint. Product review of e03cf2c.
- **Direction** With a configured login endpoint: "Login Token Automation already logs in for {{token}} here".
- **Fix-now?** Next fix run.

### UX-sidebar-same-name-projects — two projects with the same name can't be told apart
- **Severity** P3 · **Persona** Both · **Lens** Clarity · **Size** S
- **Evidence** tb.owner's sidebar lists "Bookshop" twice, same "B" avatar, same accessible name "Select project Bookshop" (`ProjectNavItem.tsx`); nothing (owner, description, member count) distinguishes them. Fixture artifact here, but names aren't unique per user in the schema.
- **Repro** Sign in as a member of two projects with one name → sidebar.
- **Why it matters** A user can open and edit the wrong project; screen-reader users get two identical buttons.
- **Direction** When names collide, append the owner's name (or description start) as muted text and to the accessible name.
- **Fix-now?** No: the disambiguator is a small direction call (owner vs description).

### UX-export-help-wall — the Export section is three dense paragraphs
- **Severity** P3 · **Persona** Beginner · **Lens** Clarity · **Size** S
- **Evidence** Settings → Overview → Export: the "Include variable values" help is ~420 characters naming `{{apiHost}}`, `user:password@`, Basic passwords and OAuth client secrets (`ProjectSettingsView` Overview, export block) — shipped with UX-export-roundtrip (887ce4f).
- **Repro** Open Project Settings → Overview → scroll to Export.
- **Why it matters** The one choice users need ("do teammates get my values?") is buried in edge cases.
- **Direction** One line per checkbox ("Off: values exported empty. On: each environment's values."); move the host/credential rules behind a "What's included" disclosure.
- **Fix-now?** No (copy restructure across a just-shipped surface; queue it).
