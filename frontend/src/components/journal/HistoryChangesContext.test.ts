import { describe, expect, it } from 'vitest'
import { changedSectionsOf, ghostLines, lineForRow } from './HistoryChangesContext'
import type { RequestChangeLine } from '@/lib/requestChanges'

const line = (over: Partial<RequestChangeLine>): RequestChangeLine => ({
  kind: 'changed', label: 'x', location: 'header', key: 'X-A', index: 0, from: '1', to: '2', hidden: null, ...over,
})
const row = (key: string, enabled = true) => ({ key, enabled })

describe('lineForRow', () => {
  it('finds the changed or added line of an enabled row, by name and by position among rows that share it', () => {
    const rows = [row('tag'), row('page'), row('tag')]
    const lines = [line({ location: 'query', key: 'tag', index: 1, kind: 'added', from: null, to: 'b' })]
    expect(lineForRow(lines, 'query', rows[0], rows)).toBeNull()
    expect(lineForRow(lines, 'query', rows[2], rows)).toBe(lines[0])
  })

  it('matches header names ignoring case', () => {
    const rows = [row('x-a')]
    const lines = [line({ key: 'X-A' })]
    expect(lineForRow(lines, 'header', rows[0], rows, true)).toBe(lines[0])
    expect(lineForRow(lines, 'header', rows[0], rows, false)).toBeNull()
  })

  it('gives a turned-off row the removed line of its name, and a row without a name nothing', () => {
    const rows = [row('X-A', false), row('')]
    const removed = line({ kind: 'removed', from: '1', to: null })
    expect(lineForRow([removed], 'header', rows[0], rows, true)).toBe(removed)
    expect(lineForRow([removed], 'header', rows[1], rows, true)).toBeNull()
  })

  it('ignores lines of another place and kept lines', () => {
    const rows = [row('X-A')]
    expect(lineForRow([line({ location: 'query' })], 'header', rows[0], rows)).toBeNull()
    expect(lineForRow([line({ kind: 'kept', hidden: 'login' })], 'header', rows[0], rows)).toBeNull()
  })
})

describe('ghostLines', () => {
  it('lists removed lines of the table that no turned-off row stands for', () => {
    const gone = line({ kind: 'removed', key: 'X-Gone' })
    const off = line({ kind: 'removed', key: 'X-Off' })
    const rows = [row('X-Off', false), row('X-Kept')]
    expect(ghostLines([gone, off, line({})], 'header', rows, true)).toEqual([gone])
  })
})

describe('changedSectionsOf', () => {
  it('marks the sections the lines touch, the credential, and swapped-in default headers', () => {
    expect(changedSectionsOf([], false, false)).toEqual({ params: false, headers: false, body: false, auth: false })
    expect(changedSectionsOf([line({ location: 'query' }), line({ location: 'bodyMode' })], true, false)).toEqual({ params: true, headers: false, body: true, auth: true })
    expect(changedSectionsOf([], false, true).headers).toBe(true)
    expect(changedSectionsOf([line({ kind: 'kept', location: 'header', hidden: 'login' })], false, false).headers).toBe(false)
  })
})
