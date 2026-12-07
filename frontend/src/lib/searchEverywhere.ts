import type { KeyboardEvent } from 'react'
import type { Environment, EnvironmentVariable, GlobalVariable } from '@/types/variable'
import type { Project } from '@/types/project'

// Shared by Search everywhere's palette (`CommandPalette.tsx`) and its ranked result list
// (`GlobalSearchResults.tsx`) — kept out of those component files so Fast Refresh keeps working.

export type GlobalSearchActionId =
  | 'toggle-theme'
  | 'toggle-anime-effects'
  | 'toggle-anime-sound'
  | 'open-shortcuts'
  | 'open-postman-words'
  | 'new-project'
  | 'import-postman'
  | 'import-curl'
  | 'export-postman'
  | 'copy-link'
  | 'send-request'
  | 'run-workflow'
  | 'switch-environment'
  | 'switch-login'
  | 'reopen-closed-tab'
  | 'split-right'
  | 'split-down'
  | 'focus-other-pane'
  | 'new-request'
  | 'new-endpoint'
  | 'new-folder'
  | 'project-settings'
  | 'open-variables'
  | 'log-out'

export interface GlobalSearchAction {
  id: GlobalSearchActionId
  label: string
  /** A short preview of what the command acts on (e.g. the request it would send). */
  detail?: string
  /** Extra words that also find the command but are never shown (e.g. "scratchpad" for New request). */
  keywords?: string[]
}

/** A variable match: one row of an environment (edited in the Variables panel's Project tab)
 *  or one of the user's own Global variables (its Global tab). */
export type VariableSearchHit =
  | { scope: 'environment'; variable: EnvironmentVariable; environment: Environment; project: Project }
  | { scope: 'global'; variable: GlobalVariable }

/** Context-free workspace actions — reachable regardless of what's selected. The palette
 *  adds the context-bound commands (Send request, Run workflow, Switch environment, Switch login,
 *  New endpoint, New folder, Project settings, Log out) to these
 *  when they would do something. */
export const BASE_ACTIONS: GlobalSearchAction[] = [
  { id: 'new-project', label: 'New project' },
  { id: 'new-request', label: 'New request', keywords: ['quick', 'scratchpad'] },
  { id: 'open-variables', label: 'Open variables' },
  { id: 'import-postman', label: 'Import Postman / OpenAPI' },
  { id: 'import-curl', label: 'Import cURL' },
  { id: 'toggle-theme', label: 'Toggle theme' },
  { id: 'open-shortcuts', label: 'Keyboard shortcuts' },
  { id: 'open-postman-words', label: 'Coming from Postman', keywords: ['postman words', 'word map', 'glossary', 'terminology'] },
]

/** The optional anime-style hit effects switch (Sakuga). Not in `BASE_ACTIONS`: the
 *  results list knows nothing about reduced motion, so only the palette adds it, and only
 *  when the device allows motion. */
export const ANIME_EFFECTS_ACTION: GlobalSearchAction = {
  id: 'toggle-anime-effects',
  label: 'Anime effects: next level',
  keywords: ['sakuga', 'animation', 'vfx', 'toggle anime effects', 'level'],
}

/** The anime sound switch. Listed with the effects command; sound is independent of reduced motion. */
export const ANIME_SOUND_ACTION: GlobalSearchAction = {
  id: 'toggle-anime-sound',
  label: 'Toggle anime sound',
  keywords: ['sakuga', 'audio', 'volume', 'mute'],
}

/** Tailwind class that marks the first result row as selected while the list doesn't have focus.
 *  Used by GlobalSearchResults, environmentModeList and loginModeList. */
export const PRESELECT_FIRST_ROW = '[&:not(:focus-within)>button:first-child]:bg-accent'

/** Arrow-key walk over a list of result buttons, shared by the results below and the
 *  palette's other lists (recents, commands, environments): plain DOM focus moves between the
 *  buttons in document order, so `Enter`/`Space` select through native button semantics. */
export function handleResultListKeyDown(
  e: KeyboardEvent<HTMLElement>,
  { onExitToInput, onClose, onMove }: { onExitToInput: () => void; onClose: () => void; onMove?: (from: HTMLElement, to: HTMLElement) => void },
) {
  if (e.key === 'Escape') {
    e.preventDefault()
    onClose()
    return
  }
  const target = e.target as HTMLElement
  if (target.tagName !== 'BUTTON') return
  const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button'))
  const idx = buttons.indexOf(target as HTMLButtonElement)
  if (idx === -1) return
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    const next = buttons[idx + 1]
    next?.focus()
    if (next) onMove?.(target, next)
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    if (idx === 0) onExitToInput()
    else {
      const previous = buttons[idx - 1]
      previous?.focus()
      onMove?.(target, previous)
    }
  }
}
