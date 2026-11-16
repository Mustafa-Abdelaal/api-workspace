import { describe, expect, it } from 'vitest'
import type { DiffSegment } from './textDiff'
import { diffText } from './textDiff'

const kinds = (segments: DiffSegment[]): string[] => segments.map((segment) => segment.kind)
const textsOf = (segments: DiffSegment[], keep: DiffSegment['kind'][]): string =>
  segments.filter((segment) => keep.includes(segment.kind)).map((segment) => segment.text).join('')

describe('diffText', () => {
  it('gives one same segment for identical text', () => {
    expect(diffText('{"a": 1}', '{"a": 1}')).toEqual([{ kind: 'same', text: '{"a": 1}' }])
  })

  it('diffs one changed value in pretty-printed JSON as same, removed, added, same, and both texts rebuild', () => {
    const before = '{\n  "a": 1\n}'
    const after = '{\n  "a": 2\n}'
    const segments = diffText(before, after)
    expect(kinds(segments)).toEqual(['same', 'removed', 'added', 'same'])
    expect(textsOf(segments, ['same', 'removed'])).toBe(before)
    expect(textsOf(segments, ['same', 'added'])).toBe(after)
    expect(segments.find((segment) => segment.kind === 'removed')?.text).toBe('1')
    expect(segments.find((segment) => segment.kind === 'added')?.text).toBe('2')
  })

  it('marks an insertion on a new line as added', () => {
    const segments = diffText('{\n  "a": 1\n}', '{\n  "a": 1,\n  "b": 2\n}')
    expect(kinds(segments)).toEqual(['same', 'added', 'same'])
    expect(textsOf(segments, ['added'])).toContain('"b": 2')
    expect(textsOf(segments, ['same', 'added'])).toBe('{\n  "a": 1,\n  "b": 2\n}')
  })

  it('treats an empty before as one added segment and an empty after as one removed segment', () => {
    expect(diffText('', '{"a": 1}')).toEqual([{ kind: 'added', text: '{"a": 1}' }])
    expect(diffText('{"a": 1}', '')).toEqual([{ kind: 'removed', text: '{"a": 1}' }])
  })

  it('falls back to one removed and one added segment when the token product exceeds 2,000,000', () => {
    const before = 'a '.repeat(1500)
    const after = 'b '.repeat(1500)
    const segments = diffText(before, after)
    expect(segments.filter((segment) => segment.kind === 'removed')).toHaveLength(1)
    expect(segments.filter((segment) => segment.kind === 'added')).toHaveLength(1)
    expect(textsOf(segments, ['same', 'removed'])).toBe(before)
    expect(textsOf(segments, ['same', 'added'])).toBe(after)
  })
})
