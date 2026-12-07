import { normalizeHeaderKey } from '@/lib/headerDedupe'
import type { RequestChangeLine, RequestSnapshot } from '@/lib/requestChanges'

/** An address split into the parts the query edits need: path, `a=b` parts, `#fragment`. */
function splitAddress(url: string): { path: string; parts: string[]; fragment: string } {
  const hash = url.indexOf('#')
  const fragment = hash === -1 ? '' : url.slice(hash)
  const withoutHash = hash === -1 ? url : url.slice(0, hash)
  const q = withoutHash.indexOf('?')
  if (q === -1) return { path: withoutHash, parts: [], fragment }
  return { path: withoutHash.slice(0, q), parts: withoutHash.slice(q + 1).split('&').filter(Boolean), fragment }
}

function joinAddress({ path, parts, fragment }: { path: string; parts: string[]; fragment: string }): string {
  return path + (parts.length > 0 ? `?${parts.join('&')}` : '') + fragment
}

function partKey(part: string): string {
  const eq = part.indexOf('=')
  return eq === -1 ? part : part.slice(0, eq)
}

/** The positions of the parts named `key`, in order. */
function positionsOf(parts: string[], key: string): number[] {
  return parts.flatMap((part, position) => (partKey(part) === key ? [position] : []))
}

/** The positions of the enabled rows named `key` (case-insensitively for headers), in order. */
function enabledPositionsOf(rows: Array<{ key: string; enabled: boolean }>, key: string, insensitive: boolean): number[] {
  const norm = (k: string) => (insensitive ? normalizeHeaderKey(k) : k)
  return rows.flatMap((row, position) => (row.enabled && norm(row.key) === norm(key) ? [position] : []))
}

/** Puts one row-list line back to the recording: a changed row takes the recorded row, an added row goes,
 *  a removed row returns at the end (or in place of the row the user turned off). Rows that share a name are matched by position, as the lines are. */
function undoRows<T extends { id: string; key: string; enabled: boolean }>(
  current: T[],
  baseline: T[],
  line: RequestChangeLine,
  insensitive: boolean,
  keepRowId = true,
): T[] {
  const now = enabledPositionsOf(current, line.key, insensitive)
  const was = enabledPositionsOf(baseline, line.key, insensitive)
  if (line.kind === 'added') return current.filter((_, position) => position !== now[line.index])
  if (line.kind === 'changed') {
    const recorded = baseline[was[line.index]]
    if (!recorded) return current
    return current.map((row, position) => (position === now[line.index] ? { ...recorded, id: keepRowId ? row.id : recorded.id } : row))
  }
  const recorded = baseline[was[line.index]]
  if (!recorded) return current
  // A line the user turned off comes back by turning that row on and restoring it, not as a second row of the same name.
  const norm = (k: string) => (insensitive ? normalizeHeaderKey(k) : k)
  const off = current.findIndex((row) => !row.enabled && norm(row.key) === norm(line.key))
  if (off !== -1) return current.map((row, position) => (position === off ? { ...recorded, id: keepRowId ? row.id : recorded.id } : row))
  return [...current, { ...recorded, id: crypto.randomUUID() }]
}

/** What to write back to a History tab to undo one What changed line: only the request parts that change.
 *  Reads the recorded value from `baseline`, never from the line, so a hidden line (which carries no value)
 *  undoes like any other. Pure; the caller applies the result. */
export function undoRequestChange(current: RequestSnapshot, baseline: RequestSnapshot, line: RequestChangeLine): Partial<RequestSnapshot> {
  switch (line.location) {
    case 'method':
      return { method: baseline.method }
    case 'path': {
      const now = splitAddress(current.url)
      return { url: joinAddress({ ...now, path: splitAddress(baseline.url).path }) }
    }
    case 'pathValue': {
      const pathParams = { ...current.pathParams }
      if (line.key in baseline.pathParams) pathParams[line.key] = baseline.pathParams[line.key]
      else delete pathParams[line.key]
      return { pathParams }
    }
    case 'query': {
      const now = splitAddress(current.url)
      const was = splitAddress(baseline.url)
      const at = positionsOf(now.parts, line.key)
      const recorded = was.parts[positionsOf(was.parts, line.key)[line.index]]
      let parts = now.parts
      if (line.kind === 'added') parts = parts.filter((_, position) => position !== at[line.index])
      else if (line.kind === 'changed') parts = recorded === undefined ? parts : parts.map((part, position) => (position === at[line.index] ? recorded : part))
      else if (recorded !== undefined) parts = [...parts, recorded]
      return { url: joinAddress({ ...now, parts }) }
    }
    case 'header':
      return { headers: undoRows(current.headers, baseline.headers, line, true) }
    case 'bodyMode':
      // The mode's own contents come back with it, so the body reads as recorded in that mode.
      return { bodyMode: baseline.bodyMode, body: baseline.body, formRows: baseline.formRows, urlencodedRows: baseline.urlencodedRows, multipartRows: baseline.multipartRows }
    case 'body':
      // A Binary body is its file: the store puts the recorded file name back on the tab's file row.
      if (current.bodyMode === 'raw' || current.bodyMode === 'binary') return { body: baseline.body }
      // A File row comes back under the recording's own id, so a file picked since is not sent under the recorded name.
      if (current.bodyMode === 'multipart') return { multipartRows: undoRows(current.multipartRows, baseline.multipartRows, line, false, false) }
      if (current.bodyMode === 'form') return { formRows: undoRows(current.formRows, baseline.formRows, line, false) }
      return { urlencodedRows: undoRows(current.urlencodedRows, baseline.urlencodedRows, line, false) }
  }
}
