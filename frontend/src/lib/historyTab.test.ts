import { describe, expect, it } from 'vitest'
import { historyTabId, buildHistoryDraftSeed, buildHistoryBaseline, requestSnapshotOf, recordedFacts, sentAgainOf } from './historyTab'
import { describeRequestChanges } from './requestChanges'
import { parseBinaryBody, parseMultipartRows } from './multipartBody'
import type { JournalEntry } from '@/types/execution'

function makeEntry(overrides: Partial<JournalEntry> = {}): JournalEntry {
  return {
    id: '01X',
    endpointName: 'List Users',
    endpointId: 'ep-1',
    method: 'POST',
    url: 'https://api.example.com/v1/users?page=2',
    status: 200,
    durationMs: 60,
    timestamp: '2026-11-09T14:02:00Z',
    senderId: 'user-1',
    senderName: 'Ana',
    loginName: 'Seller',
    request: {
      method: 'POST',
      url: 'https://api.example.com/v1/users?page=2',
      headers: {
        'Content-Type': 'application/json',
        Authorization: '[redacted]',
      },
      body: '{"name":"Alice"}',
    },
    response: { status: 200, statusText: 'OK', headers: {}, body: '{"id":"1"}', durationMs: 60 },
    ...overrides,
  }
}

describe('historyTabId', () => {
  it('returns history:<entryId>', () => {
    expect(historyTabId('01X')).toBe('history:01X')
  })
})

describe('buildHistoryDraftSeed', () => {
  it('seed url equals the recorded absolute URL', () => {
    const entry = makeEntry()
    const seed = buildHistoryDraftSeed(entry)
    expect(seed.url).toBe('https://api.example.com/v1/users?page=2')
  })

  it('queryParams from the query split by rawQueryPairs, all enabled', () => {
    const entry = makeEntry()
    const seed = buildHistoryDraftSeed(entry)
    expect(seed.queryParams).toEqual([{ key: 'page', value: '2', enabled: true }])
  })

  it('Authorization row value [redacted] kept as [redacted]', () => {
    const entry = makeEntry()
    const seed = buildHistoryDraftSeed(entry)
    const authHeader = seed.headers?.find((h) => h.key.toLowerCase() === 'authorization')
    expect(authHeader?.value).toBe('[redacted]')
  })

  it('seeds an empty Bearer as the tab\'s own auth, which sends nothing until a token is typed', () => {
    const entry = makeEntry()
    const seed = buildHistoryDraftSeed(entry)
    expect(seed.authType).toBe('bearer')
    expect(seed.authConfig).toEqual({ type: 'bearer' })
  })

  it('JSON object body -> form', () => {
    const entry = makeEntry({ request: { ...makeEntry().request, body: '{"name":"Alice"}' } })
    const seed = buildHistoryDraftSeed(entry)
    expect(seed.bodyMode).toBe('form')
  })

  it('JSON list body -> raw', () => {
    const entry = makeEntry({ request: { ...makeEntry().request, body: '[1,2,3]' } })
    const seed = buildHistoryDraftSeed(entry)
    expect(seed.bodyMode).toBe('raw')
  })

  it('urlencoded content type -> urlencoded', () => {
    const entry = makeEntry({
      request: {
        ...makeEntry().request,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'name=Alice',
      },
    })
    const seed = buildHistoryDraftSeed(entry)
    expect(seed.bodyMode).toBe('urlencoded')
  })

  it('null body -> empty string', () => {
    const entry = makeEntry({ request: { ...makeEntry().request, body: null } })
    const seed = buildHistoryDraftSeed(entry)
    expect(seed.body).toBe('')
  })

  it('post -> POST', () => {
    const entry = makeEntry({ method: 'post' })
    const seed = buildHistoryDraftSeed(entry)
    expect(seed.method).toBe('POST')
  })

  it('unknown method -> GET', () => {
    const entry = makeEntry({ method: 'FOO' })
    const seed = buildHistoryDraftSeed(entry)
    expect(seed.method).toBe('GET')
  })
})

describe('recordedFacts', () => {
  it('is the time, the sender and the login, with no sentences around them', () => {
    const text = recordedFacts(makeEntry())
    expect(text).toMatch(/\d{1,2}:\d{2}/) // contains a time like 14:02 or 16:02
    expect(text).toMatch(/· Ana · Seller$/)
    expect(text).not.toMatch(/sent by|login|Recorded|not sent again/)
  })

  it('leaves out a sender or a login the recording does not have', () => {
    expect(recordedFacts(makeEntry({ senderName: null, senderId: null }))).toMatch(/\d{1,2}:\d{2} · Seller$/)
    expect(recordedFacts(makeEntry({ loginName: null }))).toMatch(/\d{1,2}:\d{2} · Ana$/)
    expect(recordedFacts(makeEntry({ senderName: null, senderId: null, loginName: null }))).toMatch(/^[^·]+\d{1,2}:\d{2}$/)
  })
})

describe('sentAgainOf after a Send from the tab', () => {
  const at = '2026-11-09T14:20:00Z'

  it('has a short label with the time, and the whole sentence for the tooltip', () => {
    const sent = sentAgainOf({ at, sending: false, failed: false, saved: 'saved', settings: 'recorded' })
    expect(sent.label).toMatch(/^Sent \d{1,2}:\d{2}$/)
    expect(sent.detail).toMatch(/Sent again at \d{1,2}:\d{2} as recorded · saved to History$/)
    expect(sent.problem).toBe(false)
  })

  it('says it is sending while the request is in flight', () => {
    expect(sentAgainOf({ at, sending: true, failed: false, saved: null, settings: 'recorded' })).toEqual({ label: 'Sending', detail: 'Sending again…', problem: false })
  })

  it('flags a Send that got no response, and that it is still saved', () => {
    const sent = sentAgainOf({ at, sending: false, failed: true, saved: 'saved', settings: 'recorded' })
    expect(sent.detail).toMatch(/no response · saved to History$/)
    expect(sent.problem).toBe(true)
  })

  it('does not claim a History row the save failed to write', () => {
    const sent = sentAgainOf({ at, sending: false, failed: false, saved: 'failed', settings: 'recorded' })
    expect(sent.detail).toMatch(/as recorded · could not be saved to History$/)
    expect(sent.detail).not.toContain('· saved to History')
    expect(sent.problem).toBe(true)
  })

  it('says nothing about History while the save is still running', () => {
    expect(sentAgainOf({ at, sending: false, failed: false, saved: 'pending', settings: 'recorded' }).detail).toMatch(/as recorded$/)
  })

  it('says it went to the current environment, never "as recorded"', () => {
    const sent = sentAgainOf({ at, sending: false, failed: false, saved: 'saved', settings: 'current' })
    expect(sent.detail).toMatch(/to the current environment · saved to History$/)
    expect(sent.detail).not.toContain('as recorded')
  })
})

describe('a Form-data recording', () => {
  const plain = makeEntry()
  const multipart: JournalEntry = {
    ...plain,
    request: {
      ...plain.request,
      body: null,
      multipart: [
        { name: 'title', kind: 'text', value: 'Hello' },
        { name: 'avatar', kind: 'file', fileId: 'f1', fileName: 'me.png', size: 12 },
      ],
    },
  }

  it('opens as Form-data rows with the file name and no file', () => {
    const seed = buildHistoryDraftSeed(multipart)
    expect(seed.bodyMode).toBe('multipart')
    expect(parseMultipartRows(seed.body)?.map((r) => [r.key, r.kind, r.fileName ?? r.value])).toEqual([['title', 'text', 'Hello'], ['avatar', 'file', 'me.png']])
  })

  it('is its own baseline: an untouched tab has no changes, a retyped field does', () => {
    const baseline = buildHistoryBaseline(multipart)
    expect(baseline.bodyMode).toBe('multipart')
    expect(baseline.multipartRows.map((r) => r.key)).toEqual(['title', 'avatar'])
    const edited = { ...baseline, multipartRows: baseline.multipartRows.map((r) => (r.key === 'title' ? { ...r, value: 'Bye' } : r)) }
    expect(describeRequestChanges(baseline, edited, []).map((l) => l.label)).toEqual(['Body field title'])
  })
})

describe('a Binary recording', () => {
  const plain = makeEntry()
  const binary: JournalEntry = {
    ...plain,
    request: { ...plain.request, body: null, binary: { fileId: 'f1', fileName: 'photo.png', size: 2048 } },
  }

  it('opens in Binary mode naming the file, with no description text as the body', () => {
    const seed = buildHistoryDraftSeed(binary)
    expect(seed.bodyMode).toBe('binary')
    expect(seed.body).toBe('{"file_name":"photo.png"}')
    expect(parseBinaryBody(seed.body).fileName).toBe('photo.png')
  })

  it('is its own baseline: the baseline body equals the seed body, so an untouched tab has no changes', () => {
    const baseline = buildHistoryBaseline(binary)
    expect(baseline.body).toBe(buildHistoryDraftSeed(binary).body)
    expect(describeRequestChanges(baseline, { ...baseline }, [])).toEqual([])
  })
})

describe('buildHistoryBaseline', () => {
  it('equals the request a freshly opened tab holds, so an untouched tab has no changes', () => {
    const entry = makeEntry()
    const baseline = buildHistoryBaseline(entry)
    const seed = buildHistoryDraftSeed(entry)
    const opened = requestSnapshotOf({
      method: seed.method,
      url: seed.url,
      pathParams: {},
      headers: seed.headers ?? [],
      bodyMode: baseline.bodyMode,
      body: seed.body ?? '',
      formRows: baseline.formRows,
      urlencodedRows: baseline.urlencodedRows,
      multipartRows: baseline.multipartRows,
    })
    expect(describeRequestChanges(baseline, opened, [])).toEqual([])
    expect(baseline.queryParams).toEqual([{ key: 'page', value: '2', enabled: true }])
    expect(baseline.bodyMode).toBe('form')
    expect(baseline.formRows.map((r) => r.key)).toEqual(['name'])
  })

  it('reads the parameters from the address, so an edit made in the address bar shows', () => {
    const entry = makeEntry()
    const baseline = buildHistoryBaseline(entry)
    const edited = requestSnapshotOf({ ...baseline, url: 'https://api.example.com/v1/users?page=3' })
    const lines = describeRequestChanges(baseline, edited, [])
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({ kind: 'changed', location: 'query', key: 'page', from: '2', to: '3' })
  })
})
