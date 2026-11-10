import { describe, expect, it } from 'vitest'
import { historyTabId, buildHistoryDraftSeed, buildHistoryBaseline, requestSnapshotOf, recordedStripText } from './historyTab'
import { describeRequestChanges } from './requestChanges'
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

  it('authType none, authConfig null', () => {
    const entry = makeEntry()
    const seed = buildHistoryDraftSeed(entry)
    expect(seed.authType).toBe('none')
    expect(seed.authConfig).toBeNull()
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

describe('recordedStripText', () => {
  it('with sender and login', () => {
    const entry = makeEntry()
    const text = recordedStripText(entry)
    expect(text).toContain('Recorded')
    expect(text).toMatch(/\d{1,2}:\d{2}/) // contains a time like 14:02 or 16:02
    expect(text).toContain('sent by Ana')
    expect(text).toContain('login Seller')
    expect(text).toMatch(/not sent again$/)
  })

  it('without sender', () => {
    const entry = makeEntry({ senderName: null, senderId: null })
    const text = recordedStripText(entry)
    expect(text).not.toContain('sent by')
    expect(text).toContain('login Seller')
    expect(text).toMatch(/not sent again$/)
  })

  it('without login', () => {
    const entry = makeEntry({ loginName: null })
    const text = recordedStripText(entry)
    expect(text).toContain('sent by Ana')
    expect(text).not.toContain('login')
    expect(text).toMatch(/not sent again$/)
  })

  it('without sender or login', () => {
    const entry = makeEntry({ senderName: null, senderId: null, loginName: null })
    const text = recordedStripText(entry)
    expect(text).not.toContain('sent by')
    expect(text).not.toContain('login')
    expect(text).toMatch(/not sent again$/)
  })

  it('always ends with · not sent again and contains a time', () => {
    const entry = makeEntry()
    const text = recordedStripText(entry)
    expect(text).toMatch(/· not sent again$/)
    expect(text).toMatch(/\d{1,2}:\d{2}/) // contains a time like 14:02 or 16:02
  })
})

describe('recordedStripText after a Send from the tab', () => {
  const at = '2026-11-09T14:20:00Z'

  it('says when it was sent again and that it is saved to History, never "not sent again"', () => {
    const text = recordedStripText(makeEntry(), { at, sending: false, failed: false, saved: 'saved', settings: 'recorded' })
    expect(text).toMatch(/sent again at \d{1,2}:\d{2} as recorded · saved to History$/)
    expect(text).not.toContain('not sent again')
    expect(text).toContain('sent by Ana')
  })

  it('says it is sending while the request is in flight', () => {
    const text = recordedStripText(makeEntry(), { at, sending: true, failed: false, saved: null, settings: 'recorded' })
    expect(text).toMatch(/sending again…$/)
    expect(text).not.toContain('not sent again')
  })

  it('says there was no response when the send failed, and that it is still saved', () => {
    const text = recordedStripText(makeEntry(), { at, sending: false, failed: true, saved: 'saved', settings: 'recorded' })
    expect(text).toMatch(/no response · saved to History$/)
  })

  it('does not claim a History row the save failed to write', () => {
    const text = recordedStripText(makeEntry(), { at, sending: false, failed: false, saved: 'failed', settings: 'recorded' })
    expect(text).toMatch(/sent again at \d{1,2}:\d{2} as recorded · could not be saved to History$/)
    expect(text).not.toContain('· saved to History')
  })

  it('says nothing about History while the save is still running', () => {
    const text = recordedStripText(makeEntry(), { at, sending: false, failed: false, saved: 'pending', settings: 'recorded' })
    expect(text).toMatch(/sent again at \d{1,2}:\d{2} as recorded$/)
  })

  it('says it went out with the current settings, and still never calls it a recorded Send', () => {
    const text = recordedStripText(makeEntry(), { at, sending: false, failed: false, saved: 'saved', settings: 'current' })
    expect(text).toMatch(/sent again at \d{1,2}:\d{2} with your current settings · saved to History$/)
    expect(text).not.toContain('as recorded')
    expect(text).not.toContain('not sent again')
  })

  it('keeps the mode word before the no-response note', () => {
    const text = recordedStripText(makeEntry(), { at, sending: false, failed: true, saved: 'saved', settings: 'current' })
    expect(text).toMatch(/with your current settings, no response · saved to History$/)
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
