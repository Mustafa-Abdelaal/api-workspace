import { describe, expect, it } from 'vitest'
import { describeRequestChanges, type RequestSnapshot } from './requestChanges'
import { requestSnapshotOf } from './historyTab'
import { undoRequestChange } from './requestUndo'

const row = (key: string, value: string, enabled = true) => ({ id: crypto.randomUUID(), key, value, enabled })

const baseline: RequestSnapshot = requestSnapshotOf({
  method: 'GET',
  url: 'https://api.example.com/v1/users?page=2&tag=a&tag=b',
  pathParams: { id: '7' },
  headers: [row('Authorization', '[redacted]'), row('X-Trace', 'abc')],
  bodyMode: 'form',
  body: '',
  formRows: [row('name', 'Alice'), row('role', 'admin')],
  urlencodedRows: [],
  multipartRows: [],
})

/** Applies the undo of the line the edit produced and returns the lines still left. */
function undoAll(current: RequestSnapshot): { left: number; after: RequestSnapshot } {
  let now = current
  for (let guard = 0; guard < 10; guard += 1) {
    const lines = describeRequestChanges(baseline, now, [])
    if (lines.length === 0) return { left: 0, after: now }
    const patch = undoRequestChange(now, baseline, lines[0])
    now = requestSnapshotOf({ ...now, ...patch })
  }
  return { left: describeRequestChanges(baseline, now, []).length, after: now }
}

describe('undoRequestChange', () => {
  it('puts the recorded method back', () => {
    expect(undoRequestChange({ ...baseline, method: 'POST' }, baseline, { kind: 'changed', label: 'Method', location: 'method', key: '', index: 0, from: 'GET', to: 'POST', hidden: null })).toEqual({ method: 'GET' })
  })

  it('puts the recorded path back and keeps the query as it is now', () => {
    const current = requestSnapshotOf({ ...baseline, url: 'https://staging.example.com/v1/users?page=2&tag=a&tag=b&x=1' })
    const patch = undoRequestChange(current, baseline, describeRequestChanges(baseline, current, []).find((l) => l.location === 'path')!)
    expect(patch.url).toBe('https://api.example.com/v1/users?page=2&tag=a&tag=b&x=1')
  })

  it('undoes a changed, an added and a removed parameter, matching repeated names by position', () => {
    const changed = requestSnapshotOf({ ...baseline, url: 'https://api.example.com/v1/users?page=3&tag=a&tag=b' })
    expect(undoAll(changed).after.url).toBe(baseline.url)

    const added = requestSnapshotOf({ ...baseline, url: `${baseline.url}&extra=1` })
    expect(undoAll(added).after.url).toBe(baseline.url)

    const removed = requestSnapshotOf({ ...baseline, url: 'https://api.example.com/v1/users?tag=a&tag=b' })
    const back = undoAll(removed)
    expect(back.left).toBe(0)
    expect(back.after.url).toContain('page=2')

    // the second `tag` changed, the first untouched
    const second = requestSnapshotOf({ ...baseline, url: 'https://api.example.com/v1/users?page=2&tag=a&tag=z' })
    expect(undoAll(second).after.url).toBe(baseline.url)
  })

  it('undoes a changed, an added and a removed header (names compared without case)', () => {
    const changed = { ...baseline, headers: [row('Authorization', '[redacted]'), row('x-trace', 'zzz')] }
    expect(undoAll(changed).left).toBe(0)
    expect(undoAll(changed).after.headers.find((h) => h.key.toLowerCase() === 'x-trace')?.value).toBe('abc')

    const added = { ...baseline, headers: [...baseline.headers, row('X-New', '1')] }
    expect(undoAll(added).after.headers.map((h) => h.key)).toEqual(['Authorization', 'X-Trace'])

    const removed = { ...baseline, headers: [baseline.headers[0]] }
    const back = undoAll(removed)
    expect(back.left).toBe(0)
    expect(back.after.headers.map((h) => h.key).sort()).toEqual(['Authorization', 'X-Trace'])
  })

  it('undoes a header whose value is hidden without ever reading the value from the line', () => {
    const typed = { ...baseline, headers: [row('Authorization', 'Bearer SECRET'), baseline.headers[1]] }
    const lines = describeRequestChanges(baseline, typed, [])
    expect(lines[0]).toMatchObject({ hidden: 'secret', from: null, to: null })
    expect(undoAll(typed).after.headers[0].value).toBe('[redacted]')
  })

  it('undoes form body field edits, additions and removals', () => {
    const edited = { ...baseline, formRows: [row('name', 'Bob'), row('extra', '1')] }
    const back = undoAll(edited)
    expect(back.left).toBe(0)
    expect(back.after.formRows.map((r) => `${r.key}=${r.value}`).sort()).toEqual(['name=Alice', 'role=admin'])
  })

  it('undoes a raw body edit and a body mode switch (with the recorded body back)', () => {
    const rawBaseline = requestSnapshotOf({ ...baseline, bodyMode: 'raw', body: '{"a":1}', formRows: [] })
    const edited = requestSnapshotOf({ ...rawBaseline, body: '{"a":2}' })
    const line = describeRequestChanges(rawBaseline, edited, [])[0]
    expect(undoRequestChange(edited, rawBaseline, line)).toEqual({ body: '{"a":1}' })

    const switched = requestSnapshotOf({ ...baseline, bodyMode: 'raw', body: '{"x":1}' })
    const modeLine = describeRequestChanges(baseline, switched, [])[0]
    const patch = undoRequestChange(switched, baseline, modeLine)
    expect(patch.bodyMode).toBe('form')
    expect(patch.formRows).toBe(baseline.formRows)
  })

  it('puts a path value back, or drops one the recording never had', () => {
    const current = { ...baseline, pathParams: { id: '9', other: 'x' } }
    const lines = describeRequestChanges(baseline, current, [])
    expect(undoRequestChange(current, baseline, lines.find((l) => l.key === 'id')!)).toEqual({ pathParams: { id: '7', other: 'x' } })
    expect(undoRequestChange(current, baseline, lines.find((l) => l.key === 'other')!)).toEqual({ pathParams: { id: '9' } })
  })

  it('turns a header the user switched off back on, instead of adding a second row of that name', () => {
    const current = { ...baseline, headers: [row('Authorization', '[redacted]'), row('X-Trace', 'abc', false)] }
    const line = describeRequestChanges(baseline, current, []).find((l) => l.key === 'X-Trace')!
    expect(line.kind).toBe('removed')
    const headers = undoRequestChange(current, baseline, line).headers!
    expect(headers.filter((h) => h.key === 'X-Trace')).toHaveLength(1)
    expect(headers.find((h) => h.key === 'X-Trace')).toMatchObject({ value: 'abc', enabled: true, id: current.headers[1].id })
  })
})

describe('undoRequestChange — Form-data rows', () => {
  const file = (key: string, fileName: string) => ({ id: crypto.randomUUID(), key, value: '', enabled: true, kind: 'file' as const, fileName })
  const text = (key: string, value: string) => ({ id: crypto.randomUUID(), key, value, enabled: true, kind: 'text' as const })
  const recorded: RequestSnapshot = { ...baseline, bodyMode: 'multipart', formRows: [], multipartRows: [text('title', 'Hello'), file('avatar', 'me.png')] }

  it('puts a changed field and a swapped file back, the file under its recorded id', () => {
    const swapped = { id: 'picked-now', key: 'avatar', value: '', enabled: true, kind: 'file' as const, fileName: 'you.png' }
    const now: RequestSnapshot = { ...recorded, multipartRows: [text('title', 'Bye'), swapped] }
    const lines = describeRequestChanges(recorded, now, [])
    const afterTitle = { ...now, ...undoRequestChange(now, recorded, lines[0]) }
    expect(afterTitle.multipartRows[0]).toMatchObject({ key: 'title', value: 'Hello' })
    const afterFile = { ...afterTitle, ...undoRequestChange(afterTitle, recorded, lines[1]) }
    expect(afterFile.multipartRows[1]).toMatchObject({ key: 'avatar', fileName: 'me.png', id: recorded.multipartRows[1].id })
    expect(describeRequestChanges(recorded, afterFile, [])).toEqual([])
  })

  it('brings a removed row back and drops an added one', () => {
    const removed: RequestSnapshot = { ...recorded, multipartRows: [recorded.multipartRows[0]] }
    const back = { ...removed, ...undoRequestChange(removed, recorded, describeRequestChanges(recorded, removed, [])[0]) }
    expect(back.multipartRows.map((r) => r.key)).toEqual(['title', 'avatar'])
    const added: RequestSnapshot = { ...recorded, multipartRows: [...recorded.multipartRows, text('extra', '1')] }
    const gone = { ...added, ...undoRequestChange(added, recorded, describeRequestChanges(recorded, added, [])[0]) }
    expect(gone.multipartRows.map((r) => r.key)).toEqual(['title', 'avatar'])
  })

  it('a Body mode undo brings the recorded rows with it', () => {
    const now: RequestSnapshot = { ...recorded, bodyMode: 'raw', body: 'x', multipartRows: [] }
    const patch = undoRequestChange(now, recorded, describeRequestChanges(recorded, now, [])[0])
    expect(patch.bodyMode).toBe('multipart')
    expect(patch.multipartRows).toEqual(recorded.multipartRows)
  })
})
