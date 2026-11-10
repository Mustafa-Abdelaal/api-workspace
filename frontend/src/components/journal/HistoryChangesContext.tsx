import { createContext, useContext } from 'react'
import { normalizeHeaderKey } from '@/lib/headerDedupe'
import type { RequestChangeLine, RequestChangeLocation } from '@/lib/requestChanges'

/** Which request sections differ from the recording, for the dot on each sub-tab. */
export interface ChangedSections {
  params: boolean
  headers: boolean
  body: boolean
  auth: boolean
}

/** What a History tab's editors read to mark what differs from the recording, in the row it is in. */
export interface HistoryChanges {
  lines: RequestChangeLine[]
  /** Everything that differs: the lines plus each setting the tab swaps in (address, default headers, credential). */
  count: number
  /** One short sentence per difference, for tooltips and screen readers only; never shown as a list. */
  descriptions: string[]
  sections: ChangedSections
  /** What the marks compare against, in words: `the recording` (a History tab) or `the tab before the load`
   *  (an endpoint tab after Load into Run). Every tooltip and screen-reader text names it, so a row a load added
   *  never says it is "not in the recording". */
  baselineName: string
  /** A History tab's Send was to carry the project's login but the address it really goes to is none of the
   *  project's environments: the login is not sent (the Auth tab says Not sent). */
  loginHeldBack: boolean
  /** The tab sends a credential the recording did not hold (its Auth row in Headers is marked). */
  authChanged: boolean
  /** The current environment's default headers are swapped in (their rows in Headers are marked). */
  defaultHeadersSwapped: boolean
  revert: (line: RequestChangeLine) => void
}

export const HistoryChangesContext = createContext<HistoryChanges | null>(null)

/** `null` outside a History tab: the editors then mark nothing. */
export function useChangeMarks() {
  return useContext(HistoryChangesContext)
}

/** The name of what the marks compare against (`the recording` outside any context). */
export function useBaselineName(): string {
  return useContext(HistoryChangesContext)?.baselineName ?? 'the recording'
}

/** The sections of the request that `lines` touch. `authChanged`: the tab sends a credential the recording did not hold. */
export function changedSectionsOf(lines: RequestChangeLine[], authChanged: boolean, defaultHeadersAdded: boolean): ChangedSections {
  const at = (...locations: RequestChangeLocation[]) => lines.some((l) => l.kind !== 'kept' && locations.includes(l.location))
  return {
    params: at('query', 'pathValue'),
    headers: at('header') || defaultHeadersAdded,
    body: at('body', 'bodyMode'),
    auth: authChanged,
  }
}

type Row = { key?: string | null; enabled: boolean }

/**
 * The line that is about one row of an editor's table: a changed or added row's own line, or, for a row the
 * user turned off, the removed line of that name. Rows that share a name are matched by their position among
 * the enabled ones, as the lines are. `rows` is the table the row is in.
 */
export function lineForRow<T extends Row>(
  lines: RequestChangeLine[],
  location: RequestChangeLocation,
  row: T,
  rows: T[],
  insensitive = false,
): RequestChangeLine | null {
  const norm = (key: string | null | undefined) => (insensitive ? normalizeHeaderKey(key ?? '') : (key ?? ''))
  const name = norm(row.key)
  if (name === '') return null
  if (!row.enabled) {
    return lines.find((l) => l.kind === 'removed' && l.location === location && norm(l.key) === name) ?? null
  }
  const index = rows.filter((r) => r.enabled && norm(r.key) === name).indexOf(row)
  return lines.find((l) => (l.kind === 'changed' || l.kind === 'added') && l.location === location && norm(l.key) === name && l.index === index) ?? null
}

/** The removed lines of a table that no turned-off row of the table stands for: these show as ghost rows. */
export function ghostLines<T extends Row>(
  lines: RequestChangeLine[],
  location: RequestChangeLocation,
  rows: T[],
  insensitive = false,
): RequestChangeLine[] {
  const norm = (key: string | null | undefined) => (insensitive ? normalizeHeaderKey(key ?? '') : (key ?? ''))
  const turnedOff = new Set(rows.filter((r) => !r.enabled).map((r) => norm(r.key)))
  return lines.filter((l) => l.kind === 'removed' && l.location === location && !turnedOff.has(norm(l.key)))
}
