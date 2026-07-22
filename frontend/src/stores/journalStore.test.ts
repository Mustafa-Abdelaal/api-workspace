import { beforeEach, describe, expect, it } from 'vitest'
import { useJournalStore, resetJournalStore } from './journalStore'
import type { JournalEntry } from '@/types/execution'

function makeEntry(overrides: Partial<JournalEntry> = {}): JournalEntry {
  return {
    id: crypto.randomUUID(),
    endpointName: null,
    endpointId: null,
    method: 'GET',
    url: 'https://api.example.com/test',
    status: 200,
    durationMs: 50,
    timestamp: new Date().toISOString(),
    request: { method: 'GET', url: 'https://api.example.com/test', headers: {}, body: null },
    response: { status: 200, statusText: 'OK', headers: {}, body: '{}', durationMs: 50 },
    ...overrides,
  }
}

describe('journalStore', () => {
  beforeEach(() => {
    resetJournalStore()
  })

  it('starts with an empty entry list', () => {
    expect(useJournalStore.getState().entries).toEqual([])
  })

  // ── addEntry ──────────────────────────────────────────────────────────────

  it('addEntry inserts a single entry', () => {
    const entry = makeEntry()
    useJournalStore.getState().addEntry(entry)
    expect(useJournalStore.getState().entries).toHaveLength(1)
    expect(useJournalStore.getState().entries[0]).toEqual(entry)
  })

  it('addEntry prepends — newest entry appears first', () => {
    const first = makeEntry({ id: 'first' })
    const second = makeEntry({ id: 'second' })
    useJournalStore.getState().addEntry(first)
    useJournalStore.getState().addEntry(second)

    const { entries } = useJournalStore.getState()
    expect(entries[0].id).toBe('second')
    expect(entries[1].id).toBe('first')
  })

  // ── MAX_ENTRIES cap ───────────────────────────────────────────────────────

  it('caps the list at 50 entries and discards the oldest', () => {
    for (let i = 0; i < 51; i++) {
      useJournalStore.getState().addEntry(makeEntry({ id: `entry-${i}` }))
    }

    const { entries } = useJournalStore.getState()
    expect(entries).toHaveLength(50)
    // Most recent (entry-50) is at index 0; entry-0 (oldest) was evicted
    expect(entries[0].id).toBe('entry-50')
    expect(entries.some((e) => e.id === 'entry-0')).toBe(false)
  })

  it('retains exactly 50 when exactly 50 entries are added', () => {
    for (let i = 0; i < 50; i++) {
      useJournalStore.getState().addEntry(makeEntry({ id: `e-${i}` }))
    }
    expect(useJournalStore.getState().entries).toHaveLength(50)
  })

  // ── clearJournal ──────────────────────────────────────────────────────────

  it('clearJournal empties the entries list', () => {
    useJournalStore.getState().addEntry(makeEntry())
    useJournalStore.getState().addEntry(makeEntry())
    useJournalStore.getState().clearJournal()
    expect(useJournalStore.getState().entries).toEqual([])
  })

  it('clearJournal is a no-op when list is already empty', () => {
    useJournalStore.getState().clearJournal()
    expect(useJournalStore.getState().entries).toEqual([])
  })

  // ── clearEntries ──────────────────────────────────────────────────────────

  it('clearEntries removes only the entries matching the given ids', () => {
    useJournalStore.getState().addEntry(makeEntry({ id: 'keep-1' }))
    useJournalStore.getState().addEntry(makeEntry({ id: 'remove-1' }))
    useJournalStore.getState().addEntry(makeEntry({ id: 'remove-2' }))

    useJournalStore.getState().clearEntries(['remove-1', 'remove-2'])

    const { entries } = useJournalStore.getState()
    expect(entries).toHaveLength(1)
    expect(entries[0].id).toBe('keep-1')
  })

  it('clearEntries is a no-op when given ids that do not match any entry', () => {
    useJournalStore.getState().addEntry(makeEntry({ id: 'keep-1' }))
    useJournalStore.getState().clearEntries(['nonexistent'])
    expect(useJournalStore.getState().entries).toHaveLength(1)
  })

  // ── Entry field preservation ──────────────────────────────────────────────

  it('preserves all fields of a stored entry', () => {
    const entry = makeEntry({
      endpointName: 'Create User',
      method: 'POST',
      url: 'https://api.example.com/users',
      status: 201,
      durationMs: 88,
    })
    useJournalStore.getState().addEntry(entry)
    expect(useJournalStore.getState().entries[0]).toMatchObject({
      endpointName: 'Create User',
      method: 'POST',
      url: 'https://api.example.com/users',
      status: 201,
      durationMs: 88,
    })
  })
})
