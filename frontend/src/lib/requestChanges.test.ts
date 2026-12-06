import { describe, expect, it } from 'vitest'
import { describeRequestChanges, changeLineText, changeLineKey, type RequestSnapshot, type KeptHiddenValue } from './requestChanges'

const base: RequestSnapshot = {
  method: 'GET',
  url: '/users',
  pathParams: {},
  queryParams: [],
  headers: [],
  bodyMode: 'form',
  body: '',
  formRows: [],
  urlencodedRows: [],
  multipartRows: [],
}

function header(key: string, value: string, enabled = true): RequestSnapshot['headers'][number] {
  return { id: crypto.randomUUID(), key, value, enabled }
}
function query(key: string, value: string, enabled = true): RequestSnapshot['queryParams'][number] {
  return { key, value, enabled }
}
function form(key: string, value: string, enabled = true): RequestSnapshot['formRows'][number] {
  return { id: crypto.randomUUID(), key, value, enabled }
}

function formData(key: string, value: string, kind: 'text' | 'file' = 'text'): RequestSnapshot['multipartRows'][number] {
  return kind === 'file'
    ? { id: crypto.randomUUID(), key, value: '', enabled: true, kind, fileName: value }
    : { id: crypto.randomUUID(), key, value, enabled: true, kind }
}

describe('describeRequestChanges — Form-data body', () => {
  const recorded = { ...base, bodyMode: 'multipart' as const, multipartRows: [formData('title', 'Hello'), formData('avatar', 'me.png', 'file')] }

  it('lists a changed field and a swapped file by name', () => {
    const now = { ...recorded, multipartRows: [formData('title', 'Bye'), formData('avatar', 'you.png', 'file')] }
    expect(describeRequestChanges(recorded, now, []).map(changeLineText)).toEqual([
      'Body field title: changed from Hello to Bye',
      'Body field avatar: changed from me.png to you.png',
    ])
  })

  it('names the mode Form-data when it switches', () => {
    const lines = describeRequestChanges({ ...base, bodyMode: 'raw' }, recorded, [])
    expect(changeLineText(lines[0])).toBe('Body mode: changed from Raw to Form-data')
  })

  it('has no lines for an untouched tab', () => {
    expect(describeRequestChanges(recorded, { ...recorded }, [])).toEqual([])
  })
})

describe('describeRequestChanges', () => {
  it('reports a method change', () => {
    const lines = describeRequestChanges({ ...base, method: 'GET' }, { ...base, method: 'POST' }, [])
    expect(lines).toEqual([{ kind: 'changed', label: 'Method', location: 'method', key: '', index: 0, from: 'GET', to: 'POST', hidden: null }])
    expect(changeLineText(lines[0])).toBe('Method: changed from GET to POST')
  })

  it('reports a path change', () => {
    const lines = describeRequestChanges({ ...base, url: '/users' }, { ...base, url: '/accounts' }, [])
    expect(changeLineText(lines[0])).toBe('Path: changed from /users to /accounts')
  })

  it('reports added, changed and removed query parameters', () => {
    const before = { ...base, queryParams: [query('page', '1'), query('limit', '10')] }
    const after = { ...base, queryParams: [query('page', '2'), query('sort', 'name')] }
    const lines = describeRequestChanges(before, after, [])
    expect(lines.map((l) => changeLineText(l))).toEqual([
      'Parameter page: changed from 1 to 2',
      'Parameter sort: added with the value name',
      'Parameter limit: removed (was 10)',
    ])
  })

  it('treats header keys case-insensitively: same value under different case is no line', () => {
    const before = { ...base, headers: [header('x-trace', 'abc')] }
    const after = { ...base, headers: [header('X-Trace', 'abc')] }
    expect(describeRequestChanges(before, after, [])).toEqual([])
  })

  it('reports a header change with its values', () => {
    const before = { ...base, headers: [header('X-Trace', 'abc')] }
    const after = { ...base, headers: [header('X-Trace', 'def')] }
    expect(changeLineText(describeRequestChanges(before, after, [])[0])).toBe('Header X-Trace: changed from abc to def')
  })

  it('ignores disabled rows on both sides', () => {
    const before = { ...base, headers: [header('X-Trace', 'abc', false), header('X-Only', 'keep', true)] }
    const after = { ...base, headers: [header('X-Trace', 'xyz', false), header('X-Only', 'keep', true)] }
    expect(describeRequestChanges(before, after, [])).toEqual([])
  })

  it('never prints a secret value: Authorization change has no token text', () => {
    const before = { ...base, headers: [header('Authorization', 'Bearer abc123')] }
    const after = { ...base, headers: [header('Authorization', 'Bearer def456')] }
    const lines = describeRequestChanges(before, after, [])
    expect(lines[0].hidden).toBe('secret')
    const text = changeLineText(lines[0])
    expect(text).toBe('Header Authorization: changed (the value is not shown)')
    expect(text).not.toContain('abc123')
    expect(text).not.toContain('def456')
  })

  it('reports a masked recorded value with the placeholder wording', () => {
    const before = { ...base, headers: [] }
    const after = { ...base, headers: [header('X-Session-Key', '[redacted]')] }
    const lines = describeRequestChanges(before, after, [])
    expect(lines[0].hidden).toBe('masked')
    expect(lines[0].from).toBeNull()
    expect(lines[0].to).toBeNull()
    expect(changeLineText(lines[0])).toBe(
      'Header X-Session-Key: hidden in History, so it now holds [redacted]; type the real value before you send',
    )
  })

  it('reports a form field change as Body field', () => {
    const before = { ...base, bodyMode: 'form' as const, formRows: [form('email', 'x')] }
    const after = { ...base, bodyMode: 'form' as const, formRows: [form('email', 'y')] }
    expect(changeLineText(describeRequestChanges(before, after, [])[0])).toBe('Body field email: changed from x to y')
  })

  it('cuts a Raw body over 60 characters to 57 plus an ellipsis', () => {
    const long = 'a'.repeat(70)
    const before = { ...base, bodyMode: 'raw' as const, body: 'short' }
    const after = { ...base, bodyMode: 'raw' as const, body: long }
    const text = changeLineText(describeRequestChanges(before, after, [])[0])
    expect(text).toBe(`Body: changed from short to ${'a'.repeat(57)}…`)
    expect(text).not.toContain(long)
  })

  it('reports a Body mode change', () => {
    const before = { ...base, bodyMode: 'form' as const }
    const after = { ...base, bodyMode: 'raw' as const }
    expect(changeLineText(describeRequestChanges(before, after, [])[0])).toBe('Body mode: changed from Fields to Raw')
  })

  it('shows (empty) for an empty value', () => {
    const before = { ...base, headers: [header('X-Trace', '')] }
    const after = { ...base, headers: [header('X-Trace', 'abc')] }
    expect(changeLineText(describeRequestChanges(before, after, [])[0])).toBe('Header X-Trace: changed from (empty) to abc')
  })

  it('returns [] for identical snapshots', () => {
    const snap = { ...base, headers: [header('X-Trace', 'abc')], queryParams: [query('page', '1')] }
    expect(describeRequestChanges(snap, snap, [])).toEqual([])
  })
})

describe('describeRequestChanges — repeated names and line identity', () => {
  it('pairs repeated parameter names by position and gives each line its own key', () => {
    const before = { ...base, queryParams: [query('tag', 'a'), query('tag', 'b')] }
    const after = { ...base, queryParams: [query('tag', 'a'), query('tag', 'c'), query('tag', 'd')] }
    const lines = describeRequestChanges(before, after, [])
    expect(lines.map((l) => [l.kind, l.location, l.key, l.index, l.from, l.to])).toEqual([
      ['changed', 'query', 'tag', 1, 'b', 'c'],
      ['added', 'query', 'tag', 2, null, 'd'],
    ])
    expect(new Set(lines.map(changeLineKey)).size).toBe(lines.length)
  })

  it('reports a dropped repeated row as removed at its position', () => {
    const before = { ...base, headers: [header('X-A', '1'), header('x-a', '2')] }
    const after = { ...base, headers: [header('X-A', '1')] }
    const lines = describeRequestChanges(before, after, [])
    expect(lines.map((l) => [l.kind, l.location, l.index, l.from])).toEqual([['removed', 'header', 1, '2']])
  })

  it('gives two kept lines for the same name different keys', () => {
    const k: KeptHiddenValue = { location: 'query', name: 'tag', keptBy: 'left-out' }
    const lines = describeRequestChanges(base, base, [k, k])
    expect(new Set(lines.map(changeLineKey)).size).toBe(2)
  })

  it('carries no raw body values when the body holds a masked credential', () => {
    const before = { ...base, bodyMode: 'raw' as const, body: '{"password":"hunter22"}' }
    const after = { ...base, bodyMode: 'raw' as const, body: '{"password":"[redacted]"}' }
    const [line] = describeRequestChanges(before, after, [])
    expect(line).toMatchObject({ kind: 'changed', location: 'body', hidden: 'masked', from: null, to: null })
  })

  it('hides a raw body line when only the tab\'s own old body holds a credential', () => {
    const before = { ...base, bodyMode: 'raw' as const, body: '{"password":"hunter22","x":1}' }
    const after = { ...base, bodyMode: 'raw' as const, body: '{"x":2}' }
    const lines = describeRequestChanges(before, after, [])
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({ kind: 'changed', location: 'body', hidden: 'secret', from: null, to: null })
    expect(JSON.stringify(lines.map(changeLineText))).not.toContain('hunter22')
  })
})

describe('describeRequestChanges — a row the recording masked', () => {
  it('keeps a typed-over value hidden even when the name does not look like a credential', () => {
    const lines = describeRequestChanges(
      { ...base, headers: [header('X-Client', '[redacted]')] },
      { ...base, headers: [header('X-Client', 'real-key-123')] },
      [],
    )
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({ kind: 'changed', hidden: 'secret', from: null, to: null })
    expect(changeLineText(lines[0])).not.toContain('real-key-123')
  })
})

describe('describeRequestChanges — kept lines', () => {
  const keptAuth: KeptHiddenValue = { location: 'header', name: 'Authorization', keptBy: 'auth' }
  const keptLogin: KeptHiddenValue = { location: 'header', name: 'Authorization', keptBy: 'login' }
  const keptDefault: KeptHiddenValue = { location: 'header', name: 'X-Team', keptBy: 'default-header' }
  const keptOwn: KeptHiddenValue = { location: 'body', name: 'password', keptBy: 'own-value' }
  const keptLeftOut: KeptHiddenValue = { location: 'query', name: 'api_key', keptBy: 'left-out' }
  const keptRaw: KeptHiddenValue = { location: 'body', name: '', keptBy: 'own-value' }

  it('renders each kept sentence, kept lines last', () => {
    const lines = describeRequestChanges(base, base, [keptAuth, keptLogin, keptDefault, keptOwn, keptLeftOut, keptRaw])
    const changed = lines.filter((l) => l.kind !== 'kept')
    expect(changed).toEqual([])
    expect(lines.map((l) => changeLineText(l))).toEqual([
      'The Authorization header is hidden in History, so the endpoint\'s own auth is still used.',
      'The Authorization header is hidden in History, so your current login is still used.',
      'The X-Team header is hidden in History, so the project\'s default header is still used.',
      'The body field password is hidden in History, so your own value is kept.',
      'The parameter api_key is hidden in History and your tab has no value for it, so it was left out.',
      "The body's passwords and tokens are hidden in History, so your own are kept.",
    ])
  })
})
