/** What's new: the hand-written list of shipped features in the account menu, newest first.
 *
 *  Each line names one user-visible feature and what its Show me button does: a `place` line
 *  toasts where the feature lives, `integrations` opens the project's Settings → Integrations
 *  (where the sync scripts and the missing-docs counts are), `official` opens Postboy's own API project.
 *
 *  Add new lines at the top, newest first: the first entry is the one "seen" records, so the
 *  dot comes back for every browser that has not opened the list since the newest entry. */

/** The newest entry id a browser has seen; a browser with nothing stored shows the dot. */
export const WHATS_NEW_SEEN_KEY = 'postboy:whats-new-seen'

interface WhatsNewBase {
  /** Stable id: what "seen" stores, so it never changes once shipped. */
  id: string
  /** The day it shipped, written as on screen. */
  date: string
  /** The feature's name, on the row. */
  title: string
  /** What it does: a hover tooltip, and Show me's accessible description. */
  tooltip: string
}

export type WhatsNewEntry =
  | (WhatsNewBase & { action: 'place'; place: string })
  | (WhatsNewBase & { action: 'integrations' })
  | (WhatsNewBase & { action: 'official' })

export const WHATS_NEW: WhatsNewEntry[] = [
  {
    id: 'built-in-variables',
    date: '2026-12-25',
    title: 'Built-in variables',
    tooltip: 'Type {{$guid}} or three others for a new value on each Send',
    action: 'place',
    place: 'Type {{ in a request field',
  },
  {
    id: 'workflow-step-files',
    date: '2026-12-25',
    title: 'Files in Workflow steps',
    tooltip: 'A step can send Form-data files or a Binary body',
    action: 'place',
    place: 'Workflow step › Body',
  },
  {
    id: 'curl-binary-file',
    date: '2026-12-25',
    title: 'cURL file uploads',
    tooltip: 'Importing --data-binary @file opens a Binary body naming the file',
    action: 'place',
    place: 'Import menu',
  },
  {
    id: 'also-send-to',
    date: '2026-12-25',
    title: 'Also send to',
    tooltip: 'Sends to a second environment and shows both answers',
    action: 'place',
    place: 'Arrow beside Send',
  },
  {
    id: 'project-check',
    date: '2026-12-22',
    title: 'Check project',
    tooltip: 'Sends every GET in a project and lists what broke',
    action: 'place',
    place: 'Project ⋯ menu',
  },
  {
    id: 'duplicate-folder',
    date: '2026-12-22',
    title: 'Duplicate a folder',
    tooltip: 'Copies it with its subfolders and endpoints',
    action: 'place',
    place: 'Right-click a folder',
  },
  {
    id: 'duplicate-environment',
    date: '2026-12-22',
    title: 'Duplicate an environment',
    tooltip: 'Copies its variables and Secret switches',
    action: 'place',
    place: 'Variables panel › environment ⋯',
  },
  {
    id: 'run-bug-report',
    date: '2026-12-22',
    title: 'Bug report from a Workflow run',
    tooltip: 'Copies one thread of a run, credentials hidden',
    action: 'place',
    place: 'Open a thread in a run',
  },
  {
    id: 'paste-curl',
    date: '2026-12-22',
    title: 'Paste a cURL command',
    tooltip: 'Paste into an empty address to fill the request',
    action: 'place',
    place: 'Address box',
  },
  {
    id: 'quick-requests',
    date: '2026-12-22',
    title: 'Several quick requests',
    tooltip: 'Each in its own tab, also Alt+N',
    action: 'place',
    place: '+ after the last tab',
  },
  {
    id: 'open-folders',
    date: '2026-12-22',
    title: 'Folders stay open',
    tooltip: 'Kept after a reload. Collapse all closes them',
    action: 'place',
    place: 'Endpoints header',
  },
  {
    id: 'keep-variable',
    date: '2026-12-22',
    title: 'Keep a variable updated',
    tooltip: 'A response value saved again on every send',
    action: 'place',
    place: 'Use as variable › Update on every send',
  },
  {
    id: 'beautify',
    date: '2026-12-22',
    title: 'Beautify JSON',
    tooltip: 'Re-indents a Raw body without changing values',
    action: 'place',
    place: 'Body tab › Raw › wand',
  },
  {
    id: 'variables-filter',
    date: '2026-12-22',
    title: 'Filter variables',
    tooltip: 'Finds a variable by its name',
    action: 'place',
    place: 'Variables panel',
  },
  {
    id: 'image-preview',
    date: '2026-12-17',
    title: 'See image responses',
    tooltip: 'An image response shows as a picture',
    action: 'place',
    place: 'Response Body tab',
  },
  {
    id: 'path-param-types',
    date: '2026-12-17',
    title: 'Path param types',
    tooltip: 'Type and allowed values from the synced docs',
    action: 'place',
    place: 'Params tab',
  },
  {
    id: 'missing-docs-filter',
    date: '2026-12-09',
    title: 'Find undocumented endpoints',
    tooltip: 'A missing-docs count narrows the sidebar to those endpoints. Needs an integration',
    action: 'integrations',
  },
  {
    id: 'folder-check',
    date: '2026-12-08',
    title: 'Check folder',
    tooltip: 'Sends every GET in a folder and lists what broke',
    action: 'place',
    place: 'Right-click a folder',
  },
  {
    id: 'bug-report',
    date: '2026-12-08',
    title: 'Copy bug report',
    tooltip: 'Copies a request and its response, credentials hidden',
    action: 'place',
    place: 'Response bug icon',
  },
  {
    id: 'split-view',
    date: '2026-12-07',
    title: 'Split view',
    tooltip: 'Two tabs side by side or stacked',
    action: 'place',
    place: 'Right-click a tab',
  },
  {
    id: 'file-bodies',
    date: '2026-12-02',
    title: 'File uploads',
    tooltip: 'Form-data file rows and Binary bodies',
    action: 'place',
    place: 'Body tab',
  },
  {
    id: 'push-scripts',
    date: '2026-11-26',
    title: 'Push scripts',
    tooltip: 'Copy-ready sync scripts: cURL, Node, Python, Go, CI pipelines. Needs an integration',
    action: 'integrations',
  },
  {
    id: 'postboy-api',
    date: '2026-11-25',
    title: 'Postboy API',
    tooltip: "Postboy's own endpoints, documented",
    action: 'official',
  },
]

/** True while this browser has not opened the list since the newest entry shipped. */
export function hasUnseenWhatsNew(): boolean {
  try {
    return localStorage.getItem(WHATS_NEW_SEEN_KEY) !== WHATS_NEW[0].id
  } catch {
    // A browser that refuses storage shows the dot on every load.
    return true
  }
}

/** Records the newest entry as seen: opening the list clears the dot for this browser. */
export function markWhatsNewSeen(): void {
  try {
    localStorage.setItem(WHATS_NEW_SEEN_KEY, WHATS_NEW[0].id)
  } catch {
    // A browser that refuses storage shows the dot again next load.
  }
}
