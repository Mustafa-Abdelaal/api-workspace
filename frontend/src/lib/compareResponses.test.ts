import { describe, expect, it } from 'vitest'
import { compareBodies, markFor } from './compareResponses'

const run = (first: unknown, second: unknown, values = false) =>
  compareBodies(JSON.stringify(first), JSON.stringify(second), { values, firstName: 'Dev', secondName: 'Staging' })

describe('compareBodies', () => {
  it('ignores a changed value in shape mode and marks a changed type', () => {
    expect(run({ total: 200 }, { total: 201 }).count).toBe(0)

    const result = run({ total: 200 }, { total: '200' })
    expect(result.count).toBe(1)
    expect(markFor(result.first, 'total', false)).toBe('number → text')
    expect(markFor(result.second, 'total', false)).toBe('number → text')
  })

  it('marks a change to or from null, and a field one side lacks on the side that has it', () => {
    const result = run({ note: 'a', total: 1 }, { note: null, extra: true })
    expect(result.count).toBe(3)
    expect(markFor(result.first, 'note', false)).toBe('text → null')
    expect(markFor(result.first, 'total', false)).toBe('missing in Staging')
    expect(markFor(result.second, 'total', false)).toBeNull()
    expect(markFor(result.second, 'extra', false)).toBe('missing in Dev')
  })

  it('judges a list by the fields of all its items, so the item count is not a difference', () => {
    expect(run({ items: [{ id: 1 }, { id: 2, note: 'a' }] }, { items: [{ id: 3, note: 'b' }] }).count).toBe(0)
    expect(run({ items: [] }, { items: [{ id: 1 }] }).count).toBe(0)

    const result = run([{ id: 1 }, { id: 2 }], [{ id: '1' }])
    expect(result.count).toBe(1)
    expect(markFor(result.first, '[1].id', false)).toBe('number → text')
  })

  it('compares values, and lists by position, with values on', () => {
    const result = run({ total: 200, items: [1] }, { total: 201, items: [1, 2] }, true)
    expect(result.count).toBe(2)
    expect(markFor(result.second, 'total', true)).toBe('200 → 201')
    expect(markFor(result.second, 'items[1]', true)).toBe('missing in Dev')
  })

  it('marks text bodies only with values on, and a body that stopped being JSON either way', () => {
    const options = { values: false, firstName: 'Dev', secondName: 'Staging' }
    expect(compareBodies('hello dev', 'hello staging', options).count).toBe(0)

    const marked = compareBodies('hello dev', 'hello staging', { ...options, values: true })
    expect(marked.count).toBe(1)
    expect(marked.first.segments?.map((s) => s.text).join('')).toBe('hello dev')
    expect(marked.second.segments?.map((s) => s.text).join('')).toBe('hello staging')

    const broken = compareBodies('{"ok":true}', '<html>', options)
    expect(broken.count).toBe(1)
    expect(broken.second.note).toBe('object → text')
  })

  it('compares and shows whole numbers past 2^53 by their exact digits', () => {
    const options = { values: true, firstName: 'Dev', secondName: 'Staging' }
    const result = compareBodies('{"id":9007199254740993}', '{"id":9007199254740992}', options)
    expect(result.count).toBe(1)
    expect(markFor(result.first, 'id', true)).toBe('9007199254740993 → 9007199254740992')
    expect(result.first.json).toEqual({ id: 9007199254740993n })

    // Both sizes of number are one shape.
    expect(compareBodies('{"id":9007199254740993}', '{"id":1}', { ...options, values: false }).count).toBe(0)
    expect(markFor(compareBodies('[9007199254740993]', '["9007199254740993"]', options).first, '[0]', true)).toBe('number → text')
  })
})
