import { beforeEach, describe, expect, it } from 'vitest'
import { useUIStore, resetUIStore } from './store'
import type { JournalEntry } from '@/types/execution'

function makeEntry(overrides: Partial<JournalEntry> = {}): JournalEntry {
  return {
    id: crypto.randomUUID(),
    endpointName: null,
    method: 'POST',
    url: 'https://api.example.com/users',
    status: 200,
    durationMs: 60,
    timestamp: new Date().toISOString(),
    request: {
      method: 'POST',
      url: 'https://api.example.com/users',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
      body: '{"name":"Alice"}',
    },
    response: { status: 200, statusText: 'OK', headers: {}, body: '{"id":"1"}', durationMs: 60 },
    ...overrides,
  }
}

describe('useUIStore.loadFromHistory', () => {
  beforeEach(() => {
    resetUIStore()
  })

  it('no-ops when no draft exists for the tab', () => {
    const entry = makeEntry()
    useUIStore.getState().loadFromHistory('tab-x', entry)
    expect(useUIStore.getState().requestDrafts['tab-x']).toBeUndefined()
  })

  it('sets URL and body from the entry', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old' })
    const entry = makeEntry()

    useUIStore.getState().loadFromHistory('tab-1', entry)

    const draft = useUIStore.getState().requestDrafts['tab-1']
    expect(draft.url).toBe('https://api.example.com/users')
    expect(draft.body).toBe('{"name":"Alice"}')
  })

  it('converts entry headers to RequestHeader rows', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old' })
    const entry = makeEntry()

    useUIStore.getState().loadFromHistory('tab-1', entry)

    const { headers } = useUIStore.getState().requestDrafts['tab-1']
    expect(headers).toHaveLength(2)
    expect(headers.every((h) => h.enabled)).toBe(true)
    expect(headers.map((h) => h.key)).toContain('Content-Type')
    expect(headers.map((h) => h.key)).toContain('Authorization')
  })

  it('excludes projectHeaderKeys from restored headers', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old' })
    const entry = makeEntry()

    useUIStore.getState().loadFromHistory('tab-1', entry, ['Authorization'])

    const { headers } = useUIStore.getState().requestDrafts['tab-1']
    expect(headers).toHaveLength(1)
    expect(headers[0].key).toBe('Content-Type')
  })

  it('forces body mode to raw and clears form rows', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old' })
    useUIStore.getState().setBodyMode('tab-1', 'form')
    useUIStore.getState().addFormRow('tab-1')

    useUIStore.getState().loadFromHistory('tab-1', makeEntry())

    expect(useUIStore.getState().bodyModes['tab-1']).toBe('raw')
    expect(useUIStore.getState().formRows['tab-1']).toHaveLength(0)
  })

  it('treats null request body as empty string', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old' })
    const entry = makeEntry({ request: { method: 'GET', url: '/x', headers: {}, body: null } })

    useUIStore.getState().loadFromHistory('tab-1', entry)

    expect(useUIStore.getState().requestDrafts['tab-1'].body).toBe('')
  })
})
