import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  useUIStore,
  resetUIStore,
  readLegacyGlobalVariables,
  clearLegacyGlobalVariables,
  clearSessionOnLogout,
  loadUIStoreForUser,
  hasChosenNoEnvironment,
  setChosenNoEnvironment,
} from './store'
import { useScenarioRunStore } from '@/stores/scenarioRunStore'
import { newStepDraft } from '@/lib/stepDraft'
import type { JournalEntry } from '@/types/execution'
import type { Field } from '@/types/field'
import type { FavoriteEndpoint, RecentEndpoint, RecentSend } from './store'

function makeEntry(overrides: Partial<JournalEntry> = {}): JournalEntry {
  return {
    id: crypto.randomUUID(),
    endpointName: null,
    endpointId: null,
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

  // UX-scratchpad-auth-mask: the quick request's log masks its credential, which can't be sent as `[redacted]`.
  it('leaves out the header the Auth tab adds and a query parameter the log masked', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old' })
    useUIStore.getState().setAuthDraft('tab-1', 'bearer', { type: 'bearer', token: 'tok-123456' })
    useUIStore.getState().loadFromHistory('tab-1', makeEntry({
      request: {
        method: 'GET',
        url: 'https://api.example.com/users?page=2&api_key=[redacted]#top',
        headers: { Accept: 'application/json', Authorization: '[redacted]' },
        body: null,
      },
    }))

    const draft = useUIStore.getState().requestDrafts['tab-1']
    expect(draft.url).toBe('https://api.example.com/users?page=2#top')
    expect(draft.headers.map((h) => h.key)).toEqual(['Accept'])
  })

  it('keeps a hand-typed masked header as a turned-off empty row', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old' })
    useUIStore.getState().loadFromHistory('tab-1', makeEntry({
      request: {
        method: 'GET',
        url: 'https://api.example.com/users',
        headers: { Accept: 'application/json', Authorization: '[redacted]', 'X-API-Key': '[redacted]' },
        body: null,
      },
    }))

    const { headers } = useUIStore.getState().requestDrafts['tab-1']
    expect(headers.map((h) => [h.key, h.value, h.enabled])).toEqual([
      ['Accept', 'application/json', true],
      ['Authorization', '', false],
      ['X-API-Key', '', false],
    ])
  })

  it('opens a JSON object body in Form mode with its values as typed rows', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old' })
    useUIStore.getState().setBodyMode('tab-1', 'form')
    useUIStore.getState().addFormRow('tab-1')

    useUIStore.getState().loadFromHistory('tab-1', makeEntry({ request: { method: 'POST', url: '/x', headers: {}, body: '{"name":"Alice","age":30}' } }))

    expect(useUIStore.getState().bodyModes['tab-1']).toBe('form')
    expect(useUIStore.getState().formRows['tab-1'].map((r) => [r.key, r.value, r.literal ?? false])).toEqual([
      ['name', 'Alice', false],
      ['age', '30', true],
    ])
  })

  it('opens a body the Form rows cannot hold in Raw and clears the rows', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old' })
    useUIStore.getState().setBodyMode('tab-1', 'urlencoded')
    useUIStore.getState().addUrlencodedRow('tab-1')

    useUIStore.getState().loadFromHistory('tab-1', makeEntry({ request: { method: 'POST', url: '/x', headers: {}, body: 'a=1&b=2' } }))

    expect(useUIStore.getState().bodyModes['tab-1']).toBe('raw')
    expect(useUIStore.getState().formRows['tab-1']).toHaveLength(0)
    expect(useUIStore.getState().urlencodedRows['tab-1']).toHaveLength(0)
  })

  it('opens an empty-object body in Raw, so the {} is sent again instead of no body', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old' })

    useUIStore.getState().loadFromHistory('tab-1', makeEntry({ request: { method: 'POST', url: '/x', headers: {}, body: '{}' } }))

    expect(useUIStore.getState().bodyModes['tab-1']).toBe('raw')
    expect(useUIStore.getState().requestDrafts['tab-1'].body).toBe('{}')
  })

  it('treats null request body as empty string', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old' })
    const entry = makeEntry({ request: { method: 'GET', url: '/x', headers: {}, body: null } })

    useUIStore.getState().loadFromHistory('tab-1', entry)

    expect(useUIStore.getState().requestDrafts['tab-1'].body).toBe('')
  })
})

// An Example's request_body is a JSON object even for a form/urlencoded endpoint (a
// Postman-imported urlencoded example stores `{ key: value }`), so ExampleManager always
// hands the store JSON text — the urlencoded branch used to feed that straight to
// parseFormBody, producing one row keyed by the whole JSON blob.
describe('useUIStore.loadExampleIntoDraft', () => {
  beforeEach(() => {
    resetUIStore()
  })

  it('maps a JSON-object example body onto urlencoded rows and an a=b body string', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'POST', url: '/login' })
    useUIStore.getState().setBodyMode('tab-1', 'urlencoded')

    useUIStore.getState().loadExampleIntoDraft('tab-1', [], '{\n  "email": "c@d.com",\n  "note": ""\n}')

    const state = useUIStore.getState()
    expect(state.urlencodedRows['tab-1'].map((r) => [r.key, r.value])).toEqual([
      ['email', 'c@d.com'],
      ['note', ''],
    ])
    expect(state.requestDrafts['tab-1'].body).toBe('email=c%40d.com&note=')
  })

  it('still parses an a=b body string in urlencoded mode', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'POST', url: '/login' })
    useUIStore.getState().setBodyMode('tab-1', 'urlencoded')

    useUIStore.getState().loadExampleIntoDraft('tab-1', [], 'email=a%40b.com')

    expect(useUIStore.getState().urlencodedRows['tab-1'].map((r) => [r.key, r.value])).toEqual([['email', 'a@b.com']])
  })

  it('switches a Form tab to Raw for an empty-object body (a cURL -d \'{}\'), keeping the {}', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'POST', url: '/login' })
    useUIStore.getState().replaceDraft('tab-1', { method: 'POST', url: '/login', headers: [], body: '{}' })
    useUIStore.getState().loadExampleIntoDraft('tab-1', [], '{}')

    expect(useUIStore.getState().bodyModes['tab-1']).toBe('raw')
    expect(useUIStore.getState().requestDrafts['tab-1'].body).toBe('{}')
  })
})

describe('useUIStore — Example tabs', () => {
  beforeEach(() => {
    resetUIStore()
  })

  const exampleTab = { type: 'example' as const, id: 'example:01EX', endpointId: '01EP', projectId: '01PR', exampleId: '01EX' }

  it('keeps an Example tab\'s edits on close, like every other tab (UI-10)', () => {
    useUIStore.getState().openTab(exampleTab)
    useUIStore.getState().initDraft(exampleTab.id, { method: 'GET', url: '/edited' })

    useUIStore.getState().closeTab(exampleTab.id)

    expect(useUIStore.getState().requestDrafts[exampleTab.id]?.url).toBe('/edited')
  })

  it('closeEndpointTabs closes the endpoint tab and its Example tabs, leaving other tabs open', () => {
    const endpointTab = { type: 'endpoint' as const, id: '01EP', endpointId: '01EP', projectId: '01PR' }
    const otherTab = { type: 'endpoint' as const, id: '01OTHER', endpointId: '01OTHER', projectId: '01PR' }
    useUIStore.getState().openTab(endpointTab)
    useUIStore.getState().openTab(otherTab)
    useUIStore.getState().openTab(exampleTab)

    useUIStore.getState().closeEndpointTabs('01EP')

    expect(useUIStore.getState().openTabs.map((t) => t.id)).toEqual(['01OTHER'])
  })

  it('does not persist Example tabs across reloads', () => {
    useUIStore.getState().openTab({ type: 'endpoint', id: '01EP', endpointId: '01EP', projectId: '01PR' })
    useUIStore.getState().openTab(exampleTab)

    const persisted = Object.keys(localStorage)
      .filter((k) => k.startsWith('postboy:open-tabs:'))
      .flatMap((k) => JSON.parse(localStorage.getItem(k) ?? '[]') as { id: string }[])
    expect(persisted.map((t) => t.id)).toContain('01EP')
    expect(persisted.map((t) => t.id)).not.toContain(exampleTab.id)
  })
})

describe('useUIStore — History tabs', () => {
  beforeEach(() => {
    resetUIStore()
  })

  const historyTab = { type: 'history' as const, id: 'history:01HIST', endpointId: '01EP', projectId: '01PR', historyEntryId: '01HIST' }

  it('a history tab is not written to the tabs localStorage key', () => {
    useUIStore.getState().openTab({ type: 'endpoint', id: '01EP', endpointId: '01EP', projectId: '01PR' })
    useUIStore.getState().openTab(historyTab)

    const persisted = Object.keys(localStorage)
      .filter((k) => k.startsWith('postboy:open-tabs:'))
      .flatMap((k) => JSON.parse(localStorage.getItem(k) ?? '[]') as { id: string }[])
    expect(persisted.map((t) => t.id)).toContain('01EP')
    expect(persisted.map((t) => t.id)).not.toContain(historyTab.id)
  })

  it('closeEndpointTabs closes history tabs of that endpoint', () => {
    const endpointTab = { type: 'endpoint' as const, id: '01EP', endpointId: '01EP', projectId: '01PR' }
    const otherTab = { type: 'endpoint' as const, id: '01OTHER', endpointId: '01OTHER', projectId: '01PR' }
    useUIStore.getState().openTab(endpointTab)
    useUIStore.getState().openTab(otherTab)
    useUIStore.getState().openTab(historyTab)

    useUIStore.getState().closeEndpointTabs('01EP')

    expect(useUIStore.getState().openTabs.map((t) => t.id)).toEqual(['01OTHER'])
  })

  it('openTab of an open history tab id only focuses it (tab count unchanged)', () => {
    useUIStore.getState().openTab(historyTab)
    expect(useUIStore.getState().openTabs).toHaveLength(1)

    useUIStore.getState().openTab(historyTab)
    expect(useUIStore.getState().openTabs).toHaveLength(1)
    expect(useUIStore.getState().activeTabId).toBe(historyTab.id)
  })
})

describe('useUIStore.restoreDraftFromHistory', () => {
  beforeEach(() => {
    resetUIStore()
  })

  const restore = {
    method: 'PUT' as const,
    url: '/users/:id?page=2',
    headers: [{ id: 'h', key: 'X-Trace', value: 'abc', enabled: true }],
    queryParams: [{ key: 'page', value: '2', enabled: true }],
    pathParams: { id: '42' },
    body: '{\n  "a": "b"\n}',
    bodyMode: 'form' as const,
    formRows: [{ id: 'r', key: 'a', value: 'b', enabled: true }],
    urlencodedRows: [],
    pathMatched: true,
    pathVariablesChanged: false,
    kept: [],
  }

  it('creates the draft when none exists for the tab', () => {
    useUIStore.getState().restoreDraftFromHistory('tab-x', restore)

    const state = useUIStore.getState()
    expect(state.requestDrafts['tab-x']).toMatchObject({
      method: 'PUT',
      url: '/users/:id?page=2',
      headers: [{ id: 'h', key: 'X-Trace', value: 'abc', enabled: true }],
      body: '{\n  "a": "b"\n}',
    })
    expect(state.queryParamDrafts['tab-x']).toEqual([{ key: 'page', value: '2', enabled: true }])
  })

  it('applies every restored field, keeping the body mode instead of forcing Raw', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old' })
    useUIStore.getState().restoreDraftFromHistory('tab-1', restore)

    const state = useUIStore.getState()
    expect(state.requestDrafts['tab-1']).toMatchObject({ method: 'PUT', url: '/users/:id?page=2', body: restore.body })
    expect(state.requestDrafts['tab-1'].headers).toEqual(restore.headers)
    expect(state.queryParamDrafts['tab-1']).toEqual(restore.queryParams)
    expect(state.pathParamDrafts['tab-1']).toEqual({ id: '42' })
    expect(state.bodyModes['tab-1']).toBe('form')
    expect(state.formRows['tab-1']).toEqual(restore.formRows)
  })

  it('reopens a Binary recording in Binary mode with its file named and no body text', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old' })
    const binaryRow = { id: 'f1', key: '', value: '', enabled: true, kind: 'binary' as const, fileName: 'photo.png', fileSize: 2048 }
    useUIStore.getState().restoreDraftFromHistory('tab-1', { ...restore, body: '', bodyMode: 'binary', formRows: [], multipartRows: [binaryRow] })

    const state = useUIStore.getState()
    expect(state.bodyModes['tab-1']).toBe('binary')
    expect(state.requestDrafts['tab-1'].body).toBe('')
    expect(state.multipartRows['tab-1']).toEqual([binaryRow])
  })
})

// Curl import/edit both call replaceDraft to overwrite a tab's whole request. Before this
// fix, formRows[tabId] survived untouched, so switching back to Form mode either showed
// stale rows from before the import (if any existed) or, if formRows was previously cleared
// but bodyMode was already 'form' (e.g. entering/exiting cURL edit mode), rendered a blank
// Form tab even though the new raw body was non-empty — the "Form is empty after cURL
// import" bug.
describe('useUIStore.replaceDraft', () => {
  beforeEach(() => {
    resetUIStore()
  })

  it('re-parses the new body into form rows when the tab is currently in form mode', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old' })
    useUIStore.getState().setBodyMode('tab-1', 'form')

    useUIStore.getState().replaceDraft('tab-1', {
      method: 'POST',
      url: '/new',
      headers: [],
      body: '{"identifier":"a@b.com","password":"secret"}',
    })

    const rows = useUIStore.getState().formRows['tab-1']
    expect(rows.map((r) => [r.key, r.value])).toEqual([
      ['identifier', 'a@b.com'],
      ['password', 'secret'],
    ])
  })

  it('clears stale form rows instead of leaving them when the tab is in raw mode', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old' })
    useUIStore.getState().setBodyMode('tab-1', 'form')
    useUIStore.getState().addFormRow('tab-1')
    useUIStore.getState().setBodyMode('tab-1', 'raw')

    useUIStore.getState().replaceDraft('tab-1', {
      method: 'POST',
      url: '/new',
      headers: [],
      body: '{"a":"b"}',
    })

    expect(useUIStore.getState().formRows['tab-1']).toHaveLength(0)
  })

  it('does not crash and yields no rows when the new body is a JSON array', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old' })
    useUIStore.getState().setBodyMode('tab-1', 'form')

    expect(() => useUIStore.getState().replaceDraft('tab-1', {
      method: 'POST',
      url: '/new',
      headers: [],
      body: '[1,2,3]',
    })).not.toThrow()

    expect(useUIStore.getState().formRows['tab-1']).toHaveLength(0)
    expect(useUIStore.getState().requestDrafts['tab-1'].body).toBe('[1,2,3]')
  })

  it('does not crash and yields no rows when the new body is invalid JSON', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old' })
    useUIStore.getState().setBodyMode('tab-1', 'form')

    expect(() => useUIStore.getState().replaceDraft('tab-1', {
      method: 'POST',
      url: '/new',
      headers: [],
      body: '{not valid json',
    })).not.toThrow()

    expect(useUIStore.getState().formRows['tab-1']).toHaveLength(0)
  })

  it('re-parses the new body into urlencoded rows when the tab is currently in urlencoded mode', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old' })
    useUIStore.getState().setBodyMode('tab-1', 'urlencoded')

    useUIStore.getState().replaceDraft('tab-1', {
      method: 'POST',
      url: '/new',
      headers: [],
      body: 'grant_type=client_credentials&client_id=abc',
    })

    const rows = useUIStore.getState().urlencodedRows['tab-1']
    expect(rows.map((r) => [r.key, r.value])).toEqual([
      ['grant_type', 'client_credentials'],
      ['client_id', 'abc'],
    ])
  })

  it('clears stale urlencoded rows instead of leaving them when the tab is in form mode', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old' })
    useUIStore.getState().setBodyMode('tab-1', 'urlencoded')
    useUIStore.getState().addUrlencodedRow('tab-1')
    useUIStore.getState().setBodyMode('tab-1', 'form')

    useUIStore.getState().replaceDraft('tab-1', {
      method: 'POST',
      url: '/new',
      headers: [],
      body: '{"a":"b"}',
    })

    expect(useUIStore.getState().urlencodedRows['tab-1']).toHaveLength(0)
  })

  it('clears stale Fields and urlencoded rows when the new body is Form-data', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old' })
    useUIStore.getState().setBodyMode('tab-1', 'urlencoded')
    useUIStore.getState().addUrlencodedRow('tab-1')
    useUIStore.getState().setBodyMode('tab-1', 'form')
    useUIStore.getState().addFormRow('tab-1')

    useUIStore.getState().replaceDraft('tab-1', {
      method: 'POST',
      url: '/new',
      headers: [],
      body: '[{"key":"caption","type":"text","value":"Dune","enabled":true}]',
      multipart: [{ id: 'row-1', key: 'caption', value: 'Dune', enabled: true, kind: 'text' }],
    })

    expect(useUIStore.getState().formRows['tab-1']).toHaveLength(0)
    expect(useUIStore.getState().urlencodedRows['tab-1']).toHaveLength(0)
  })

  it('keeps the wait set on the Settings tab, for a plain, Form-data and Binary body', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old' })
    useUIStore.getState().setDraftWaitSeconds('tab-1', 90)

    useUIStore.getState().replaceDraft('tab-1', { method: 'POST', url: '/new', headers: [], body: '{}' })
    expect(useUIStore.getState().requestDrafts['tab-1']).toMatchObject({ url: '/new', waitSeconds: 90 })

    useUIStore.getState().replaceDraft('tab-1', { method: 'POST', url: '/form', headers: [], body: '[]', multipart: [] })
    expect(useUIStore.getState().requestDrafts['tab-1']).toMatchObject({ url: '/form', waitSeconds: 90 })

    const binary = { id: 'bin-1', key: '', value: '', enabled: true, kind: 'binary' as const, fileName: 'a.csv' }
    useUIStore.getState().replaceDraft('tab-1', { method: 'POST', url: '/bin', headers: [], body: '', binary })
    expect(useUIStore.getState().requestDrafts['tab-1']).toMatchObject({ url: '/bin', waitSeconds: 90 })
  })

  it('opens a Binary body in Binary, keeping the Form-data rows beside it and clearing Fields rows', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old' })
    useUIStore.getState().addFormRow('tab-1')
    const text = { id: 'row-1', key: 'caption', value: 'Dune', enabled: true, kind: 'text' as const }
    const stale = { id: 'bin-0', key: '', value: '', enabled: true, kind: 'binary' as const, fileName: 'old.csv' }
    useUIStore.setState({ multipartRows: { 'tab-1': [text, stale] } })
    const binary = { id: 'bin-1', key: '', value: '', enabled: true, kind: 'binary' as const, fileName: 'books.csv' }

    useUIStore.getState().replaceDraft('tab-1', {
      method: 'POST',
      url: '/upload',
      headers: [],
      body: '{"file_name":"books.csv"}',
      binary,
    })

    const state = useUIStore.getState()
    expect(state.bodyModes['tab-1']).toBe('binary')
    expect(state.multipartRows['tab-1']).toEqual([text, binary])
    expect(state.formRows['tab-1']).toHaveLength(0)
    expect(state.urlencodedRows['tab-1']).toHaveLength(0)
    expect(state.requestDrafts['tab-1']).not.toHaveProperty('binary')
    expect(state.requestDrafts['tab-1'].body).toBe('')
  })

  it('keeps the tab\'s Binary row, and so its picked file, when the pasted command names the same file', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'POST', url: '/upload' })
    const picked = { id: 'bin-0', key: '', value: '', enabled: true, kind: 'binary' as const, fileName: 'books.csv', fileSize: 2048 }
    useUIStore.setState({ multipartRows: { 'tab-1': [picked] }, bodyModes: { 'tab-1': 'binary' } })
    const pasted = { id: 'bin-1', key: '', value: '', enabled: true, kind: 'binary' as const, fileName: 'books.csv' }

    useUIStore.getState().replaceDraft('tab-1', {
      method: 'POST',
      url: '/upload',
      headers: [],
      body: '{"file_name":"books.csv"}',
      binary: pasted,
    })

    expect(useUIStore.getState().multipartRows['tab-1']).toEqual([picked])
  })

  it('replaces the tab\'s Binary row when the pasted command names a different file', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'POST', url: '/upload' })
    const picked = { id: 'bin-0', key: '', value: '', enabled: true, kind: 'binary' as const, fileName: 'books.csv' }
    useUIStore.setState({ multipartRows: { 'tab-1': [picked] }, bodyModes: { 'tab-1': 'binary' } })
    const pasted = { id: 'bin-1', key: '', value: '', enabled: true, kind: 'binary' as const, fileName: 'other.csv' }

    useUIStore.getState().replaceDraft('tab-1', {
      method: 'POST',
      url: '/upload',
      headers: [],
      body: '{"file_name":"other.csv"}',
      binary: pasted,
    })

    expect(useUIStore.getState().multipartRows['tab-1']).toEqual([pasted])
  })
})

describe('useUIStore.syncDraftFromServer', () => {
  beforeEach(() => {
    resetUIStore()
  })

  it('overwrites the draft when the endpoint changed on the server and the tab has no unsaved edits', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old', updatedAt: '2026-01-01T00:00:00Z' })

    useUIStore.getState().syncDraftFromServer('tab-1', {
      method: 'GET',
      url: '/new',
      updatedAt: '2026-01-02T00:00:00Z',
    })

    expect(useUIStore.getState().requestDrafts['tab-1'].url).toBe('/new')
  })

  it('does not touch the draft when the tab has unsaved local edits', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old', updatedAt: '2026-01-01T00:00:00Z' })
    useUIStore.getState().setSaveStatus('tab-1', 'unsaved')

    useUIStore.getState().syncDraftFromServer('tab-1', {
      method: 'GET',
      url: '/new',
      updatedAt: '2026-01-02T00:00:00Z',
    })

    expect(useUIStore.getState().requestDrafts['tab-1'].url).toBe('/old')
  })

  it('is a no-op when updatedAt matches what the draft was already seeded from', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/old', updatedAt: '2026-01-01T00:00:00Z' })
    useUIStore.getState().setDraftUrl('tab-1', '/edited-but-not-marked-unsaved')

    useUIStore.getState().syncDraftFromServer('tab-1', {
      method: 'GET',
      url: '/server-value',
      updatedAt: '2026-01-01T00:00:00Z',
    })

    expect(useUIStore.getState().requestDrafts['tab-1'].url).toBe('/edited-but-not-marked-unsaved')
  })

  it('reconciles headers, query params, and auth together', () => {
    useUIStore.getState().initDraft('tab-1', {
      method: 'GET',
      url: '/old',
      headers: [{ id: 'h1', key: 'X-Old', value: '1', enabled: true }],
      queryParams: [{ key: 'old', value: '1', enabled: true }],
      authType: 'none',
      authConfig: null,
      updatedAt: '2026-01-01T00:00:00Z',
    })

    useUIStore.getState().syncDraftFromServer('tab-1', {
      method: 'GET',
      url: '/new',
      headers: [{ id: 'h2', key: 'X-New', value: '2', enabled: true }],
      queryParams: [{ key: 'new', value: '2', enabled: true }],
      authType: 'bearer',
      authConfig: { type: 'bearer', token: 'abc' },
      updatedAt: '2026-01-02T00:00:00Z',
    })

    expect(useUIStore.getState().requestDrafts['tab-1'].headers).toEqual([
      expect.objectContaining({ key: 'X-New', value: '2' }),
    ])
    expect(useUIStore.getState().queryParamDrafts['tab-1']).toEqual([{ key: 'new', value: '2', enabled: true }])
    expect(useUIStore.getState().authDrafts['tab-1'].authType).toBe('bearer')
  })
})

describe('useUIStore.setBodyMode — urlencoded', () => {
  beforeEach(() => {
    resetUIStore()
  })

  it('parses an existing raw urlencoded body into rows', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'POST', url: '/token' })
    useUIStore.getState().setDraftBody('tab-1', 'grant_type=client_credentials&client_id=abc%20123')

    useUIStore.getState().setBodyMode('tab-1', 'urlencoded')

    expect(useUIStore.getState().urlencodedRows['tab-1']).toEqual([
      expect.objectContaining({ key: 'grant_type', value: 'client_credentials', enabled: true }),
      expect.objectContaining({ key: 'client_id', value: 'abc 123', enabled: true }),
    ])
  })

  it('quick-loads the Form tab\'s rows when the raw body does not parse as urlencoded', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'POST', url: '/token' })
    useUIStore.getState().setBodyMode('tab-1', 'form')
    useUIStore.getState().addFormRow('tab-1')
    const formRowId = useUIStore.getState().formRows['tab-1'][0].id
    useUIStore.getState().updateFormRow('tab-1', formRowId, { key: 'client_id', value: 'abc' })

    useUIStore.getState().setBodyMode('tab-1', 'urlencoded')

    expect(useUIStore.getState().urlencodedRows['tab-1']).toEqual([
      expect.objectContaining({ key: 'client_id', value: 'abc', enabled: true }),
    ])
    // The copy is independent — editing one does not affect the other.
    expect(useUIStore.getState().urlencodedRows['tab-1'][0].id).not.toBe(formRowId)
  })

  it('quick-loads one Urlencoded row per field from an imported Form endpoint whose draft body is JSON', () => {
    useUIStore.getState().initDraft('tab-1', {
      method: 'POST',
      url: '/orders',
      body: '{\n  "customer": "Ada",\n  "quantity": 3,\n  "note": null\n}',
      bodyMode: 'form',
    })

    useUIStore.getState().setBodyMode('tab-1', 'urlencoded')

    expect(useUIStore.getState().urlencodedRows['tab-1'].map((r) => [r.key, r.value])).toEqual([
      ['customer', 'Ada'], ['quantity', '3'], ['note', ''],
    ])
  })

  it('re-reads the Form rows from the body when it was edited in Raw, and keeps them when it was not', () => {
    const store = useUIStore.getState()
    store.initDraft('tab-1', { method: 'POST', url: '/orders', body: '{"a":"1"}', bodyMode: 'form' })
    store.setBodyMode('tab-1', 'raw')
    const untouchedId = useUIStore.getState().formRows['tab-1'][0].id
    useUIStore.getState().setBodyMode('tab-1', 'form')
    expect(useUIStore.getState().formRows['tab-1'][0].id).toBe(untouchedId)

    useUIStore.getState().setBodyMode('tab-1', 'raw')
    useUIStore.getState().setDraftBody('tab-1', '{"a":"2","b":true}')
    useUIStore.getState().setBodyMode('tab-1', 'form')
    expect(useUIStore.getState().formRows['tab-1'].map((r) => [r.key, r.value, r.literal ?? false])).toEqual([
      ['a', '2', false], ['b', 'true', true],
    ])

    useUIStore.getState().setBodyMode('tab-1', 'raw')
    useUIStore.getState().setDraftBody('tab-1', '{"a": ')
    useUIStore.getState().setBodyMode('tab-1', 'form')
    expect(useUIStore.getState().formRows['tab-1']).toHaveLength(2)
  })

  it('keeps Urlencoded text that starts with a template, and keeps all-disabled Form rows after a peek at Raw', () => {
    const store = useUIStore.getState()
    store.initDraft('tab-1', { method: 'POST', url: '/t', body: '{{k}}=v&x=1' })
    store.setBodyMode('tab-1', 'urlencoded')
    expect(useUIStore.getState().urlencodedRows['tab-1'].map((r) => r.value)).toEqual(['v', '1'])

    store.initDraft('tab-2', { method: 'POST', url: '/t', body: '{"a":"1"}', bodyMode: 'form' })
    useUIStore.getState().updateFormRow('tab-2', useUIStore.getState().formRows['tab-2'][0].id, { enabled: false })
    useUIStore.getState().setBodyMode('tab-2', 'raw')
    useUIStore.getState().setBodyMode('tab-2', 'form')
    expect(useUIStore.getState().formRows['tab-2']).toMatchObject([{ key: 'a', enabled: false }])
  })

  it('falls back to DTO fields when there is no raw body and no Form rows', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'POST', url: '/token' })

    const dtoField: Field = {
      id: 'f1',
      fieldable_id: 'dto-1',
      fieldable_type: 'dto',
      name: 'client_id',
      type: 'string',
      required: true,
      nullable: false,
      default_value: null,
      example: null,
      description: null,
      enum_values: null,
      enum_labels: null, sample_value: null, alternatives: null,
      resource_id: null,
      created_at: '',
      updated_at: '',
    }

    useUIStore.getState().setBodyMode('tab-1', 'urlencoded', [dtoField])

    expect(useUIStore.getState().urlencodedRows['tab-1']).toEqual([
      expect.objectContaining({ key: 'client_id', value: '' }),
    ])
  })

  it('does not re-seed when urlencoded rows already exist for the tab', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'POST', url: '/token' })
    useUIStore.getState().setBodyMode('tab-1', 'urlencoded')
    useUIStore.getState().addUrlencodedRow('tab-1')
    const rowId = useUIStore.getState().urlencodedRows['tab-1'][0].id
    useUIStore.getState().updateUrlencodedRow('tab-1', rowId, { key: 'kept', value: 'yes' })
    useUIStore.getState().setBodyMode('tab-1', 'form') // leave and come back

    useUIStore.getState().setBodyMode('tab-1', 'urlencoded')

    expect(useUIStore.getState().urlencodedRows['tab-1']).toEqual([
      expect.objectContaining({ id: rowId, key: 'kept', value: 'yes' }),
    ])
  })

  it('corrects an explicit Content-Type header stuck on application/json when switching in', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'POST', url: '/token' })
    useUIStore.setState((s) => ({
      requestDrafts: {
        ...s.requestDrafts,
        'tab-1': {
          ...s.requestDrafts['tab-1'],
          headers: [{ id: 'ct', key: 'Content-Type', value: 'application/json', enabled: true }],
        },
      },
    }))

    useUIStore.getState().setBodyMode('tab-1', 'urlencoded')

    expect(useUIStore.getState().requestDrafts['tab-1'].headers).toEqual([
      { id: 'ct', key: 'Content-Type', value: 'application/x-www-form-urlencoded', enabled: true },
    ])
  })

  it('leaves an unrelated explicit Content-Type header untouched', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'POST', url: '/token' })
    useUIStore.setState((s) => ({
      requestDrafts: {
        ...s.requestDrafts,
        'tab-1': {
          ...s.requestDrafts['tab-1'],
          headers: [{ id: 'ct', key: 'Content-Type', value: 'application/xml', enabled: true }],
        },
      },
    }))

    useUIStore.getState().setBodyMode('tab-1', 'urlencoded')

    expect(useUIStore.getState().requestDrafts['tab-1'].headers[0].value).toBe('application/xml')
  })

  it('serializes enabled urlencoded rows back to a key=value&... string when switching to raw', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'POST', url: '/token' })
    useUIStore.getState().setBodyMode('tab-1', 'urlencoded')
    useUIStore.getState().addUrlencodedRow('tab-1')
    const rowId = useUIStore.getState().urlencodedRows['tab-1'][0].id
    useUIStore.getState().updateUrlencodedRow('tab-1', rowId, { key: 'grant_type', value: 'client_credentials' })

    useUIStore.getState().setBodyMode('tab-1', 'raw')

    expect(useUIStore.getState().requestDrafts['tab-1'].body).toBe('grant_type=client_credentials')
  })

  it('loadUrlencodedRowsFromForm copies the Form tab\'s current rows', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'POST', url: '/token' })
    useUIStore.getState().setBodyMode('tab-1', 'form')
    useUIStore.getState().addFormRow('tab-1')
    const formRowId = useUIStore.getState().formRows['tab-1'][0].id
    useUIStore.getState().updateFormRow('tab-1', formRowId, { key: 'client_id', value: 'abc', enabled: false })

    useUIStore.getState().loadUrlencodedRowsFromForm('tab-1')

    expect(useUIStore.getState().urlencodedRows['tab-1']).toEqual([
      expect.objectContaining({ key: 'client_id', value: 'abc', enabled: false }),
    ])
  })
})

// Phase 5.11 Finding 2.3 — the Environments/Variables panel reads `selectedProjectId`, but
// nothing set it when an endpoint tab became active, requiring a redundant sidebar click.
describe('useUIStore — selectedProjectId follows the active tab', () => {
  beforeEach(() => {
    resetUIStore()
  })

  it('openTab sets selectedProjectId to the new tab\'s projectId', () => {
    useUIStore.getState().openTab({ type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: 'proj-1' })
    expect(useUIStore.getState().selectedProjectId).toBe('proj-1')
  })

  it('openTab on an already-open tab still syncs selectedProjectId', () => {
    useUIStore.getState().openTab({ type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: 'proj-1' })
    useUIStore.getState().openTab({ type: 'endpoint', id: 'ep-2', endpointId: 'ep-2', projectId: 'proj-2' })
    useUIStore.getState().openTab({ type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: 'proj-1' })
    expect(useUIStore.getState().selectedProjectId).toBe('proj-1')
  })

  it('openTab on the scratchpad tab (no fixed project) leaves selectedProjectId unchanged', () => {
    useUIStore.getState().openTab({ type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: 'proj-1' })
    useUIStore.getState().openScratchpad()
    expect(useUIStore.getState().selectedProjectId).toBe('proj-1')
  })

  it('setActiveTab updates selectedProjectId when switching between tabs from different projects', () => {
    useUIStore.getState().openTab({ type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: 'proj-1' })
    useUIStore.getState().openTab({ type: 'endpoint', id: 'ep-2', endpointId: 'ep-2', projectId: 'proj-2' })
    expect(useUIStore.getState().selectedProjectId).toBe('proj-2')

    useUIStore.getState().setActiveTab('ep-1')
    expect(useUIStore.getState().selectedProjectId).toBe('proj-1')

    useUIStore.getState().setActiveTab('ep-2')
    expect(useUIStore.getState().selectedProjectId).toBe('proj-2')
  })

  it('closeTab syncs selectedProjectId to the successor tab that becomes active', () => {
    useUIStore.getState().openTab({ type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: 'proj-1' })
    useUIStore.getState().openTab({ type: 'endpoint', id: 'ep-2', endpointId: 'ep-2', projectId: 'proj-2' })
    expect(useUIStore.getState().selectedProjectId).toBe('proj-2')

    useUIStore.getState().closeTab('ep-2')

    expect(useUIStore.getState().activeTabId).toBe('ep-1')
    expect(useUIStore.getState().selectedProjectId).toBe('proj-1')
  })
})

// Phase 6 Platform Audit Finding P4 — a persisted tab referencing a project the current
// user doesn't own (stale localStorage from a different account in the same browser)
// must be dropped once the real project list loads, not left pointing at nothing.
describe('useUIStore.reconcileTabsWithProjects', () => {
  beforeEach(() => {
    resetUIStore()
  })

  it('drops tabs whose projectId is not in the valid list', () => {
    useUIStore.getState().openTab({ type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: 'proj-1' })
    useUIStore.getState().openTab({ type: 'endpoint', id: 'ep-2', endpointId: 'ep-2', projectId: 'stale-proj' })

    useUIStore.getState().reconcileTabsWithProjects(['proj-1'])

    const ids = useUIStore.getState().openTabs.map((t) => t.id)
    expect(ids).toEqual(['ep-1'])
  })

  it('keeps the scratchpad tab regardless of the valid project list', () => {
    useUIStore.getState().openScratchpad()
    useUIStore.getState().openTab({ type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: 'stale-proj' })

    useUIStore.getState().reconcileTabsWithProjects([])

    const ids = useUIStore.getState().openTabs.map((t) => t.id)
    expect(ids).toEqual(['scratchpad'])
  })

  it('re-activates a successor tab when the active tab is pruned', () => {
    useUIStore.getState().openTab({ type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: 'proj-1' })
    useUIStore.getState().openTab({ type: 'endpoint', id: 'ep-2', endpointId: 'ep-2', projectId: 'stale-proj' })
    expect(useUIStore.getState().activeTabId).toBe('ep-2')

    useUIStore.getState().reconcileTabsWithProjects(['proj-1'])

    expect(useUIStore.getState().activeTabId).toBe('ep-1')
    expect(useUIStore.getState().selectedProjectId).toBe('proj-1')
  })

  it('sets activeTabId to null when every open tab is pruned', () => {
    useUIStore.getState().openTab({ type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: 'stale-proj' })

    useUIStore.getState().reconcileTabsWithProjects(['proj-1'])

    expect(useUIStore.getState().openTabs).toHaveLength(0)
    expect(useUIStore.getState().activeTabId).toBeNull()
  })

  it('is a no-op when every open tab already resolves', () => {
    useUIStore.getState().openTab({ type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: 'proj-1' })
    const before = useUIStore.getState().openTabs

    useUIStore.getState().reconcileTabsWithProjects(['proj-1', 'proj-2'])

    expect(useUIStore.getState().openTabs).toBe(before)
  })

  it('clears the pruned tab\'s request draft', () => {
    useUIStore.getState().openTab({ type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: 'stale-proj' })
    useUIStore.getState().initDraft('ep-1', { method: 'GET', url: '/x' })

    useUIStore.getState().reconcileTabsWithProjects([])

    expect(useUIStore.getState().requestDrafts['ep-1']).toBeUndefined()
  })

  it('clears the pruned tab\'s Base URL toggle override', () => {
    useUIStore.getState().openTab({ type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: 'stale-proj' })
    useUIStore.getState().toggleBaseUrlDisabled('ep-1')

    useUIStore.getState().reconcileTabsWithProjects([])

    expect(useUIStore.getState().baseUrlDisabled['ep-1']).toBeUndefined()
  })

  it('clears the pruned tab\'s scenario draft/view-mode/pending seed (Workflow-as-a-Tab, P2-7)', () => {
    useUIStore.getState().openTab({ type: 'scenario', id: 'wf-1', endpointId: '', projectId: 'stale-proj' })
    useUIStore.getState().seedScenarioDraft('wf-1', {
      name: '', description: '', thread_count: '1', delay_ms: '0', steps: [],
    })
    useUIStore.getState().setScenarioTabViewMode('wf-1', 'run')
    useUIStore.getState().setPendingScenarioSeed('wf-1', { initialTemplate: 'race-single-endpoint' })

    useUIStore.getState().reconcileTabsWithProjects([])

    expect(useUIStore.getState().scenarioDrafts['wf-1']).toBeUndefined()
    expect(useUIStore.getState().activeScenarioTabViewMode['wf-1']).toBeUndefined()
    expect(useUIStore.getState().pendingScenarioSeed['wf-1']).toBeUndefined()
  })
})

// Workflow-as-a-Tab (2026-08-20 UX audit §21 / P2-7) — a Workflow suite's authoring draft
// moved out of ScenarioSuiteFormModal's local useState into a tab-keyed store slice,
// mirroring requestDrafts.
describe('useUIStore — scenario (Workflow) tab drafts', () => {
  beforeEach(() => {
    resetUIStore()
  })

  const blankForm = { name: '', description: '', thread_count: '1', delay_ms: '0', steps: [] }

  it('seedScenarioDraft creates a draft with empty transient fields', () => {
    useUIStore.getState().seedScenarioDraft('wf-1', { ...blankForm, name: 'Coupon Race' })

    expect(useUIStore.getState().scenarioDrafts['wf-1']).toEqual({
      form: { ...blankForm, name: 'Coupon Race' },
      dryRunResults: {},
      fieldTouched: {},
      collapsedKeys: [],
      noExampleHint: {},
    })
  })

  it('seedScenarioDraft starts the form\'s steps closed (one summary row each); a step added later is not in the list', () => {
    const step = (key: string) => ({ ...newStepDraft(), key })
    useUIStore.getState().seedScenarioDraft('wf-1', { ...blankForm, steps: [step('s-1'), step('s-2')] })
    expect(useUIStore.getState().scenarioDrafts['wf-1'].collapsedKeys).toEqual(['s-1', 's-2'])

    useUIStore.getState().updateScenarioDraft('wf-1', (d) => ({ ...d, form: { ...d.form, steps: [...d.form.steps, step('s-3')] } }))
    expect(useUIStore.getState().scenarioDrafts['wf-1'].collapsedKeys).toEqual(['s-1', 's-2'])
  })

  it('seedScenarioDraft is idempotent — a tab that already has a draft is left untouched', () => {
    useUIStore.getState().seedScenarioDraft('wf-1', { ...blankForm, name: 'Original' })
    useUIStore.getState().updateScenarioDraft('wf-1', (d) => ({ ...d, form: { ...d.form, name: 'Edited' } }))

    useUIStore.getState().seedScenarioDraft('wf-1', { ...blankForm, name: 'Re-seed attempt' })

    expect(useUIStore.getState().scenarioDrafts['wf-1'].form.name).toBe('Edited')
  })

  it('updateScenarioDraft no-ops when the tab has no draft yet', () => {
    useUIStore.getState().updateScenarioDraft('never-seeded', (d) => ({ ...d, form: { ...d.form, name: 'x' } }))
    expect(useUIStore.getState().scenarioDrafts['never-seeded']).toBeUndefined()
  })

  it('discardScenarioDraft removes the draft', () => {
    useUIStore.getState().seedScenarioDraft('wf-1', blankForm)
    useUIStore.getState().discardScenarioDraft('wf-1')
    expect(useUIStore.getState().scenarioDrafts['wf-1']).toBeUndefined()
  })

  it('closeTab does not clear a scenario draft (P1-2 precedent extended to Workflow tabs)', () => {
    useUIStore.getState().openTab({ type: 'scenario', id: 'wf-1', endpointId: '', projectId: 'proj-1' })
    useUIStore.getState().seedScenarioDraft('wf-1', { ...blankForm, name: 'In progress' })

    useUIStore.getState().closeTab('wf-1')

    expect(useUIStore.getState().scenarioDrafts['wf-1'].form.name).toBe('In progress')
  })

  it('setScenarioTabViewMode sets the mode per tab id', () => {
    useUIStore.getState().setScenarioTabViewMode('wf-1', 'run')
    useUIStore.getState().setScenarioTabViewMode('wf-2', 'edit')

    expect(useUIStore.getState().activeScenarioTabViewMode).toEqual({ 'wf-1': 'run', 'wf-2': 'edit' })
  })

  it('persists saved Workflow tabs but not unsaved ones', () => {
    useUIStore.getState().openTab({ type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: 'proj-1' })
    useUIStore.getState().openTab({ type: 'scenario', id: '01HZ0000000000000000000000', endpointId: '', projectId: 'proj-1' })
    useUIStore.getState().openTab({ type: 'scenario', id: crypto.randomUUID(), endpointId: '', projectId: 'proj-1' })

    const persisted = JSON.parse(localStorage.getItem('postboy:open-tabs:__anonymous__') ?? '[]')
    expect(persisted.map((t: { id: string }) => t.id)).toEqual(['ep-1', '01HZ0000000000000000000000'])
  })

  it('setPendingScenarioSeed/clearPendingScenarioSeed round-trip a one-shot create-mode seed', () => {
    useUIStore.getState().setPendingScenarioSeed('wf-1', { initialTemplate: 'login-setup-race' })
    expect(useUIStore.getState().pendingScenarioSeed['wf-1']).toEqual({ initialTemplate: 'login-setup-race' })

    useUIStore.getState().clearPendingScenarioSeed('wf-1')
    expect(useUIStore.getState().pendingScenarioSeed['wf-1']).toBeUndefined()
  })
})

// Phase 5.11 Finding 4.2 — Ctrl/Cmd+Shift+F "Format request body" shortcut.
describe('useUIStore.formatDraftBody', () => {
  beforeEach(() => {
    resetUIStore()
  })

  it('pretty-prints a minified JSON body with 2-space indent', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'POST', url: '/x' })
    useUIStore.getState().setDraftBody('tab-1', '{"a":1,"b":{"c":2}}')

    useUIStore.getState().formatDraftBody('tab-1')

    expect(useUIStore.getState().requestDrafts['tab-1'].body).toBe(
      JSON.stringify({ a: 1, b: { c: 2 } }, null, 2),
    )
  })

  it('leaves the body untouched when it is invalid JSON', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'POST', url: '/x' })
    useUIStore.getState().setDraftBody('tab-1', '{broken')

    useUIStore.getState().formatDraftBody('tab-1')

    expect(useUIStore.getState().requestDrafts['tab-1'].body).toBe('{broken')
  })

  it('no-ops when the body is empty', () => {
    useUIStore.getState().initDraft('tab-1', { method: 'GET', url: '/x' })

    useUIStore.getState().formatDraftBody('tab-1')

    expect(useUIStore.getState().requestDrafts['tab-1'].body).toBe('')
  })

  it('no-ops when no draft exists for the tab', () => {
    useUIStore.getState().formatDraftBody('nonexistent-tab')
    expect(useUIStore.getState().requestDrafts['nonexistent-tab']).toBeUndefined()
  })
})

// Global variables now live on the user's account (/api/global-variables). The old
// browser-only localStorage copy is only read once, to import it — see
// useImportLegacyGlobalVariables.
describe('legacy global variables', () => {
  beforeEach(() => {
    resetUIStore()
  })

  it('reads well-formed rows from postboy:global-variables and drops malformed ones', () => {
    localStorage.setItem(
      'postboy:global-variables',
      JSON.stringify([
        { id: 'v1', key: 'apiKey', value: 'secret' },
        { id: 'v2', key: 42, value: 'bad-key' },
        { id: 'v3', key: 'noValue' },
        null,
      ]),
    )

    expect(readLegacyGlobalVariables()).toEqual([{ id: 'v1', key: 'apiKey', value: 'secret' }])
  })

  it('returns an empty list when nothing (or invalid JSON / a non-array) is stored', () => {
    expect(readLegacyGlobalVariables()).toEqual([])

    localStorage.setItem('postboy:global-variables', '{not json')
    expect(readLegacyGlobalVariables()).toEqual([])

    localStorage.setItem('postboy:global-variables', JSON.stringify({ key: 'a', value: 'b' }))
    expect(readLegacyGlobalVariables()).toEqual([])
  })

  it('clearLegacyGlobalVariables removes the stored entry', () => {
    localStorage.setItem('postboy:global-variables', JSON.stringify([{ id: 'v1', key: 'a', value: 'b' }]))

    clearLegacyGlobalVariables()

    expect(localStorage.getItem('postboy:global-variables')).toBeNull()
  })

  it('clearSessionOnLogout forgets which projects the user switched to "No Environment"', () => {
    setChosenNoEnvironment('proj-1', true)
    expect(hasChosenNoEnvironment('proj-1')).toBe(true)

    clearSessionOnLogout()

    expect(hasChosenNoEnvironment('proj-1')).toBe(false)
    expect(localStorage.getItem('postboy:no-environment-projects')).toBeNull()
  })

  it('clearSessionOnLogout still removes any not-yet-imported legacy entry', () => {
    localStorage.setItem('postboy:global-variables', JSON.stringify([{ id: 'v1', key: 'a', value: 'b' }]))

    clearSessionOnLogout()

    expect(localStorage.getItem('postboy:global-variables')).toBeNull()
  })

  // WF-06 — workflow-local values hold extracted tokens: the next user on this tab must not send them.
  it('clearSessionOnLogout and loadUIStoreForUser both forget workflow runs and workflow-local values', () => {
    useScenarioRunStore.getState().mergeWorkflowVariables('suite-1', { authToken: 'user-a-token' })
    useScenarioRunStore.getState().startRun('suite-1', [])

    clearSessionOnLogout()
    expect(useScenarioRunStore.getState().workflowVariables).toEqual({})
    expect(useScenarioRunStore.getState().runs).toEqual({})

    useScenarioRunStore.getState().mergeWorkflowVariables('suite-1', { authToken: 'user-a-token' })
    loadUIStoreForUser('user-2')
    expect(useScenarioRunStore.getState().workflowVariables).toEqual({})
  })

  // UX-env-prod-send-unguarded — the production confirmation lasts one login session.
  it('clearSessionOnLogout and loadUIStoreForUser both forget the production confirmation', () => {
    expect(useUIStore.getState().productionRunConfirmed).toBe(false)
    useUIStore.getState().confirmProductionRun()
    expect(useUIStore.getState().productionRunConfirmed).toBe(true)

    clearSessionOnLogout()
    expect(useUIStore.getState().productionRunConfirmed).toBe(false)

    useUIStore.getState().confirmProductionRun()
    loadUIStoreForUser('user-2')
    expect(useUIStore.getState().productionRunConfirmed).toBe(false)
  })

  // History tab ids do not depend on the user: the next person's tab opens as recorded.
  it('clearSessionOnLogout forgets which History tabs send with the current settings', () => {
    useUIStore.getState().setHistorySendMode('history:row-1', 'current')
    expect(useUIStore.getState().historySendModes).toEqual({ 'history:row-1': 'current' })

    clearSessionOnLogout()

    expect(useUIStore.getState().historySendModes).toEqual({})
  })

  it('clearSessionOnLogout forgets which credential History tabs chose', () => {
    useUIStore.getState().setHistoryAuthMode('history:row-1', 'own')
    useUIStore.getState().setHistoryAuthMode('history:row-2', 'none')
    expect(useUIStore.getState().historyAuthModes).toEqual({ 'history:row-1': 'own', 'history:row-2': 'none' })

    clearSessionOnLogout()

    expect(useUIStore.getState().historyAuthModes).toEqual({})
  })
})

describe('useUIStore — full-screen response', () => {
  beforeEach(() => {
    resetUIStore()
  })

  const epTab = { type: 'endpoint' as const, id: '01EP', endpointId: '01EP', projectId: '01PR' }
  const otherTab = { type: 'endpoint' as const, id: '01OTHER', endpointId: '01OTHER', projectId: '01OTHERPR' }

  function enterFullScreenOnBoth() {
    useUIStore.getState().openTab(epTab)
    useUIStore.getState().openTab(otherTab)
    useUIStore.getState().setResponseFullScreen(epTab.id, true)
    useUIStore.getState().setResponseFullScreen(otherTab.id, true)
  }

  it('is per tab, and turning it off removes the entry', () => {
    useUIStore.getState().setResponseFullScreen('a', true)
    useUIStore.getState().setResponseFullScreen('b', true)
    useUIStore.getState().setResponseFullScreen('a', false)
    expect(useUIStore.getState().responseFullScreen).toEqual({ b: true })
  })

  it('closing the tab leaves full screen for that tab only', () => {
    enterFullScreenOnBoth()
    useUIStore.getState().closeTab(epTab.id)
    expect(useUIStore.getState().responseFullScreen).toEqual({ [otherTab.id]: true })
  })

  it('removing a project\'s tabs and reconciling removed projects both drop it', () => {
    enterFullScreenOnBoth()
    useUIStore.getState().clearProjectTabs(otherTab.projectId)
    expect(useUIStore.getState().responseFullScreen).toEqual({ [epTab.id]: true })

    enterFullScreenOnBoth()
    useUIStore.getState().reconcileTabsWithProjects([epTab.projectId])
    expect(useUIStore.getState().responseFullScreen).toEqual({ [epTab.id]: true })
  })

  it('logging out and signing in forget it, and resetUIStore too', () => {
    enterFullScreenOnBoth()
    clearSessionOnLogout()
    expect(useUIStore.getState().responseFullScreen).toEqual({})

    useUIStore.getState().setResponseFullScreen('x', true)
    loadUIStoreForUser('user-1')
    expect(useUIStore.getState().responseFullScreen).toEqual({})

    useUIStore.getState().setResponseFullScreen('x', true)
    resetUIStore()
    expect(useUIStore.getState().responseFullScreen).toEqual({})
  })

  it('keeps the side menu choice for the session and its width in localStorage', () => {
    useUIStore.getState().setResponseSideMenuOpen(false)
    useUIStore.getState().setResponseSideMenuWidth(450)
    expect(useUIStore.getState().responseSideMenuOpen).toBe(false)
    expect(localStorage.getItem('responseSideMenuWidth')).toBe('450')

    resetUIStore()
    expect(useUIStore.getState().responseSideMenuOpen).toBe(true)
    expect(useUIStore.getState().responseSideMenuWidth).toBe(380)
    expect(localStorage.getItem('responseSideMenuWidth')).toBeNull()
  })
})

// Recently opened endpoints fill the "no project selected" empty state for a
// returning user (2026-08-20 UX audit §21) — must survive a page reload, dedupe
// by endpointId (moving the reopened entry to the front), and cap at 8 entries.
describe('recentEndpoints', () => {
  beforeEach(() => {
    resetUIStore()
  })

  function makeRecent(overrides: Partial<RecentEndpoint> = {}): RecentEndpoint {
    return {
      endpointId: crypto.randomUUID(),
      projectId: 'proj-1',
      method: 'GET',
      name: 'List tasks',
      path: '/tasks',
      ...overrides,
    }
  }

  it('records a new entry at the front and persists it', () => {
    const entry = makeRecent()
    useUIStore.getState().recordRecentEndpoint(entry)

    expect(useUIStore.getState().recentEndpoints).toEqual([entry])
    expect(
      JSON.parse(localStorage.getItem('postboy:recent-endpoints:__anonymous__') ?? '[]'),
    ).toEqual([entry])
  })

  it('moves a re-opened endpoint to the front instead of duplicating it', () => {
    const a = makeRecent({ endpointId: 'e1', name: 'A' })
    const b = makeRecent({ endpointId: 'e2', name: 'B' })
    useUIStore.getState().recordRecentEndpoint(a)
    useUIStore.getState().recordRecentEndpoint(b)
    useUIStore.getState().recordRecentEndpoint(a)

    expect(useUIStore.getState().recentEndpoints).toEqual([a, b])
  })

  it('caps the list at 8 entries, dropping the oldest', () => {
    for (let i = 0; i < 9; i++) {
      useUIStore.getState().recordRecentEndpoint(makeRecent({ endpointId: `e${i}`, name: `Endpoint ${i}` }))
    }

    const recents = useUIStore.getState().recentEndpoints
    expect(recents).toHaveLength(8)
    expect(recents[0].endpointId).toBe('e8')
    expect(recents.find((r) => r.endpointId === 'e0')).toBeUndefined()
  })

  it('restores previously-persisted recents when the store module is (re-)loaded', async () => {
    const entry = makeRecent({ endpointId: 'e1' })
    localStorage.setItem('postboy:recent-endpoints:__anonymous__', JSON.stringify([entry]))

    vi.resetModules()
    const { useUIStore: reloadedStore } = await import('./store')

    expect(reloadedStore.getState().recentEndpoints).toEqual([entry])
  })
})

// Favorited (pinned) endpoints — an explicit user choice, so unlike recentEndpoints
// there is no cap and no dedupe-and-move-to-front; the toggle is a straight
// add/remove keyed by endpointId (2026-08-20 UX audit §21).
describe('favoriteEndpoints', () => {
  beforeEach(() => {
    resetUIStore()
  })

  function makeFavorite(overrides: Partial<FavoriteEndpoint> = {}): FavoriteEndpoint {
    return {
      endpointId: crypto.randomUUID(),
      projectId: 'proj-1',
      method: 'GET',
      name: 'List tasks',
      path: '/tasks',
      ...overrides,
    }
  }

  it('adds an entry and persists it', () => {
    const entry = makeFavorite()
    useUIStore.getState().toggleFavoriteEndpoint(entry)

    expect(useUIStore.getState().favoriteEndpoints).toEqual([entry])
    expect(
      JSON.parse(localStorage.getItem('postboy:favorite-endpoints:__anonymous__') ?? '[]'),
    ).toEqual([entry])
  })

  it('removes an already-favorited entry on a second toggle', () => {
    const entry = makeFavorite({ endpointId: 'e1' })
    useUIStore.getState().toggleFavoriteEndpoint(entry)
    useUIStore.getState().toggleFavoriteEndpoint(entry)

    expect(useUIStore.getState().favoriteEndpoints).toEqual([])
  })

  it('does not cap or reorder — unlike recentEndpoints', () => {
    const a = makeFavorite({ endpointId: 'e1', name: 'A' })
    const b = makeFavorite({ endpointId: 'e2', name: 'B' })
    useUIStore.getState().toggleFavoriteEndpoint(a)
    useUIStore.getState().toggleFavoriteEndpoint(b)

    expect(useUIStore.getState().favoriteEndpoints).toEqual([a, b])
  })

  it('restores previously-persisted favorites when the store module is (re-)loaded', async () => {
    const entry = makeFavorite({ endpointId: 'e1' })
    localStorage.setItem('postboy:favorite-endpoints:__anonymous__', JSON.stringify([entry]))

    vi.resetModules()
    const { useUIStore: reloadedStore } = await import('./store')

    expect(reloadedStore.getState().favoriteEndpoints).toEqual([entry])
  })
})

// Recent global search queries — surfaced in the global search panel when the input
// is empty so a past search is one click instead of re-typing it (2026-08-22 UX audit
// follow-up). Same dedupe-and-move-to-front/cap-at-8 shape as recentEndpoints.
describe('recentSearchQueries', () => {
  beforeEach(() => {
    resetUIStore()
  })

  it('records a new query at the front and persists it', () => {
    useUIStore.getState().recordRecentSearchQuery('users')

    expect(useUIStore.getState().recentSearchQueries).toEqual(['users'])
    expect(
      JSON.parse(localStorage.getItem('postboy:recent-search-queries:__anonymous__') ?? '[]'),
    ).toEqual(['users'])
  })

  it('trims whitespace and ignores an empty/whitespace-only query', () => {
    useUIStore.getState().recordRecentSearchQuery('  users  ')
    useUIStore.getState().recordRecentSearchQuery('   ')
    useUIStore.getState().recordRecentSearchQuery('')

    expect(useUIStore.getState().recentSearchQueries).toEqual(['users'])
  })

  it('moves a re-searched query to the front instead of duplicating it, case-insensitively', () => {
    useUIStore.getState().recordRecentSearchQuery('users')
    useUIStore.getState().recordRecentSearchQuery('orders')
    useUIStore.getState().recordRecentSearchQuery('USERS')

    expect(useUIStore.getState().recentSearchQueries).toEqual(['USERS', 'orders'])
  })

  it('caps the list at 8 entries, dropping the oldest', () => {
    for (let i = 0; i < 9; i++) {
      useUIStore.getState().recordRecentSearchQuery(`query${i}`)
    }

    const recents = useUIStore.getState().recentSearchQueries
    expect(recents).toHaveLength(8)
    expect(recents[0]).toBe('query8')
    expect(recents).not.toContain('query0')
  })

  it('restores previously-persisted recent searches when the store module is (re-)loaded', async () => {
    localStorage.setItem('postboy:recent-search-queries:__anonymous__', JSON.stringify(['users']))

    vi.resetModules()
    const { useUIStore: reloadedStore } = await import('./store')

    expect(reloadedStore.getState().recentSearchQueries).toEqual(['users'])
  })
})

// Ctrl+Shift+K opens the Command Palette overlay (`CommandPalette.tsx`) — 2026-08-22
// command-palette slice, promoted from the old sidebar-embedded global-search scope toggle.
describe('commandPaletteTrigger', () => {
  beforeEach(() => {
    resetUIStore()
  })

  it('bumps commandPaletteTrigger on triggerCommandPalette', () => {
    const before = useUIStore.getState().commandPaletteTrigger
    useUIStore.getState().triggerCommandPalette()

    expect(useUIStore.getState().commandPaletteTrigger).toBe(before + 1)
  })
})

// Per-tab Base URL override — the URLBar chip's on/off toggle for sending a request
// against a different host without the project's Base URL (and auth) applied.
describe('baseUrlDisabled', () => {
  beforeEach(() => {
    resetUIStore()
  })

  it('defaults to enabled (not disabled) for a tab that never toggled it', () => {
    expect(useUIStore.getState().baseUrlDisabled['ep-1']).toBeUndefined()
  })

  it('flips a tab\'s Base URL override on toggleBaseUrlDisabled, independent of other tabs', () => {
    useUIStore.getState().toggleBaseUrlDisabled('ep-1')

    expect(useUIStore.getState().baseUrlDisabled['ep-1']).toBe(true)
    expect(useUIStore.getState().baseUrlDisabled['ep-2']).toBeUndefined()
  })

  it('toggles back off on a second call', () => {
    useUIStore.getState().toggleBaseUrlDisabled('ep-1')
    useUIStore.getState().toggleBaseUrlDisabled('ep-1')

    expect(useUIStore.getState().baseUrlDisabled['ep-1']).toBe(false)
  })
})

describe('useUIStore.applyRequestPatch — Form-data rows', () => {
  beforeEach(() => {
    resetUIStore()
  })

  it("writes the Form-data rows and keeps the tab's Binary file row", () => {
    const binary = { id: 'bin', key: '', value: '', enabled: true, kind: 'binary' as const, fileName: 'a.zip' }
    useUIStore.setState({
      requestDrafts: { 'ep-1': { method: 'POST', url: 'https://api.test/x', headers: [], body: '' } },
      multipartRows: { 'ep-1': [{ id: 'old', key: 'a', value: '1', enabled: true, kind: 'text' }, binary] },
    })

    useUIStore.getState().applyRequestPatch('ep-1', { multipartRows: [{ id: 'new', key: 'a', value: '0', enabled: true, kind: 'text' }] })

    expect(useUIStore.getState().multipartRows['ep-1'].map((r) => r.id)).toEqual(['new', 'bin'])
  })
})

// Per-project "last viewed" timestamp for the Contract Health tab — lets
// ContractHealthTab flag rows whose lastModifiedAt is newer than the last time this
// user opened the tab, with no new backend persistence (2026-08-22 UX audit
// follow-up, "contract change history" opportunity, scoped).
describe('contractHealthLastViewedAt', () => {
  beforeEach(() => {
    resetUIStore()
  })

  it('records the current time for a project and persists it', () => {
    useUIStore.getState().markContractHealthViewed('proj-1')

    expect(useUIStore.getState().contractHealthLastViewedAt['proj-1']).toBeDefined()
    const persisted = JSON.parse(
      localStorage.getItem('postboy:contract-health-last-viewed:__anonymous__') ?? '{}',
    )
    expect(persisted['proj-1']).toBe(useUIStore.getState().contractHealthLastViewedAt['proj-1'])
  })

  it('tracks each project independently', () => {
    useUIStore.getState().markContractHealthViewed('proj-1')
    useUIStore.getState().markContractHealthViewed('proj-2')

    const state = useUIStore.getState().contractHealthLastViewedAt
    expect(Object.keys(state).sort()).toEqual(['proj-1', 'proj-2'])
  })

  it('restores previously-persisted last-viewed timestamps when the store module is (re-)loaded', async () => {
    localStorage.setItem(
      'postboy:contract-health-last-viewed:__anonymous__',
      JSON.stringify({ 'proj-1': '2026-01-01T00:00:00.000000Z' }),
    )

    vi.resetModules()
    const { useUIStore: reloadedStore } = await import('./store')

    expect(reloadedStore.getState().contractHealthLastViewedAt).toEqual({
      'proj-1': '2026-01-01T00:00:00.000000Z',
    })
  })
})

describe('triggerRunActiveScenarioSuite (UX-workflow-run-shortcut-target)', () => {
  beforeEach(() => {
    resetUIStore()
  })

  it('targets the active workflow tab, not the workflow last picked in the sidebar', () => {
    useUIStore.getState().setActiveScenarioSuiteId('01SUITE-A')
    useUIStore.getState().openTab({ type: 'scenario', id: '01SUITE-B', endpointId: '', projectId: '01PR' })

    useUIStore.getState().triggerRunActiveScenarioSuite()

    expect(useUIStore.getState().runScenarioSuiteTargetId).toBe('01SUITE-B')
    expect(useUIStore.getState().runActiveScenarioSuiteTrigger).toBe(1)
  })

  it('targets the last picked workflow when the active tab is not a workflow', () => {
    useUIStore.getState().openTab({ type: 'scenario', id: '01SUITE-B', endpointId: '', projectId: '01PR' })
    useUIStore.getState().openTab({ type: 'endpoint', id: '01EP', endpointId: '01EP', projectId: '01PR' })
    useUIStore.getState().setActiveScenarioSuiteId('01SUITE-A')

    useUIStore.getState().triggerRunActiveScenarioSuite()

    expect(useUIStore.getState().runScenarioSuiteTargetId).toBe('01SUITE-A')
    expect(useUIStore.getState().runActiveScenarioSuiteTrigger).toBe(1)
  })

  it('keeps the last pick after a press in an unsaved workflow tab, so a later press elsewhere still runs it', () => {
    useUIStore.getState().setActiveScenarioSuiteId('01SUITE-A')
    useUIStore.getState().openTab({ type: 'scenario', id: 'unsaved-draft-tab', endpointId: '', projectId: '01PR' })

    useUIStore.getState().triggerRunActiveScenarioSuite()
    expect(useUIStore.getState().runScenarioSuiteTargetId).toBe('unsaved-draft-tab')
    expect(useUIStore.getState().activeScenarioSuiteId).toBe('01SUITE-A')

    useUIStore.getState().openTab({ type: 'endpoint', id: '01EP', endpointId: '01EP', projectId: '01PR' })
    useUIStore.getState().triggerRunActiveScenarioSuite()
    expect(useUIStore.getState().runScenarioSuiteTargetId).toBe('01SUITE-A')
  })
})

// "My recent sends" (UX-postman-history-global): a light client-side list, capped, deduped by the
// server history entry's id and kept per user, so one person's sends never show for another.
describe('recentSends', () => {
  beforeEach(() => {
    resetUIStore()
  })

  function makeSend(overrides: Partial<RecentSend> = {}): RecentSend {
    return {
      id: crypto.randomUUID(),
      endpointId: 'ep-1',
      projectId: 'proj-1',
      method: 'GET',
      name: 'List tasks',
      url: 'https://api.example.com/tasks',
      status: 200,
      sentAt: '2026-11-14T10:00:00.000Z',
      environmentName: 'Staging',
      ...overrides,
    }
  }

  it('records the newest send first and persists it', () => {
    const a = makeSend({ id: 'h1' })
    const b = makeSend({ id: 'h2' })
    useUIStore.getState().recordRecentSend(a)
    useUIStore.getState().recordRecentSend(b)

    expect(useUIStore.getState().recentSends).toEqual([b, a])
    expect(JSON.parse(localStorage.getItem('postboy:recent-sends:__anonymous__') ?? '[]')).toEqual([b, a])
  })

  it('replaces a send recorded again with the same entry id instead of duplicating it', () => {
    useUIStore.getState().recordRecentSend(makeSend({ id: 'h1', status: 500 }))
    useUIStore.getState().recordRecentSend(makeSend({ id: 'h2' }))
    useUIStore.getState().recordRecentSend(makeSend({ id: 'h1', status: 200 }))

    const sends = useUIStore.getState().recentSends
    expect(sends.map((x) => x.id)).toEqual(['h1', 'h2'])
    expect(sends[0].status).toBe(200)
  })

  it('caps the list at 12 sends, dropping the oldest', () => {
    for (let i = 0; i < 13; i++) useUIStore.getState().recordRecentSend(makeSend({ id: 'h' + i }))

    const sends = useUIStore.getState().recentSends
    expect(sends).toHaveLength(12)
    expect(sends[0].id).toBe('h12')
    expect(sends.find((x) => x.id === 'h0')).toBeUndefined()
  })

  it("keeps each user's sends apart across login, logout and a second login", () => {
    loadUIStoreForUser('user-a')
    useUIStore.getState().recordRecentSend(makeSend({ id: 'a1' }))

    loadUIStoreForUser('user-b')
    expect(useUIStore.getState().recentSends).toEqual([])
    useUIStore.getState().recordRecentSend(makeSend({ id: 'b1' }))

    clearSessionOnLogout()
    expect(useUIStore.getState().recentSends).toEqual([])
    expect(useUIStore.getState().pendingSendLoad).toBeNull()

    loadUIStoreForUser('user-a')
    expect(useUIStore.getState().recentSends.map((x) => x.id)).toEqual(['a1'])
  })
})

describe('useUIStore.setAnimeVolume', () => {
  it('keeps the chosen volume for this page load when the browser refuses storage', () => {
    const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError')
    })
    useUIStore.getState().setAnimeVolume(80)
    expect(useUIStore.getState().animeVolume).toBe(80)
    useUIStore.getState().setAnimeVolume(250)
    expect(useUIStore.getState().animeVolume).toBe(100)
    refuse.mockRestore()
    resetUIStore()
  })
})
