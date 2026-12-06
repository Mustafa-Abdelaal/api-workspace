import { beforeEach, describe, expect, it } from 'vitest'
import { clearSessionOnLogout, countUnsavedSecretDraftTabs, loadUIStoreForUser, resetUIStore, useUIStore, type WorkspaceTab } from '@/lib/store'
import { draftsStorageKey, isSecretName, lastProjectStorageKey } from '@/lib/tabDraftPersistence'
import type { RequestDraft } from '@/types/request'

const tab = (id: string, projectId = 'proj-1'): WorkspaceTab => ({ type: 'endpoint', id, endpointId: id, projectId })

const draft = (overrides: Partial<RequestDraft> = {}): RequestDraft => ({
  method: 'POST',
  url: 'https://api.test/users',
  headers: [{ id: 'h1', key: 'X-Trace', value: 'abc', enabled: true }],
  body: '{"name":"Ada"}',
  ...overrides,
})

/** Simulates a user editing an endpoint tab so it shows the unsaved dot. */
function editTab(id: string, d: RequestDraft = draft()): void {
  useUIStore.setState((s) => ({
    requestDrafts: { ...s.requestDrafts, [id]: d },
    queryParamDrafts: { ...s.queryParamDrafts, [id]: [{ id: 'q1', key: 'page', value: '2', enabled: true }] },
    bodyModes: { ...s.bodyModes, [id]: 'raw' },
    saveStatus: { ...s.saveStatus, [id]: 'unsaved' },
  }))
}

describe('unsaved drafts and the last project survive a reload (UX-restore-tabs-after-reload)', () => {
  beforeEach(() => {
    resetUIStore()
  })

  it('restores the same person\'s unsaved drafts after logging out and back in', () => {
    loadUIStoreForUser('user-a')
    useUIStore.getState().openTab(tab('ep-1'))
    editTab('ep-1')

    clearSessionOnLogout()
    expect(useUIStore.getState().requestDrafts).toEqual({})

    loadUIStoreForUser('user-a')
    const s = useUIStore.getState()
    expect(s.requestDrafts['ep-1']).toEqual(draft())
    expect(s.queryParamDrafts['ep-1']).toEqual([{ id: 'q1', key: 'page', value: '2', enabled: true }])
    expect(s.bodyModes['ep-1']).toBe('raw')
    expect(s.saveStatus['ep-1']).toBe('unsaved')
  })

  it('never gives one account another account\'s drafts', () => {
    loadUIStoreForUser('user-a')
    useUIStore.getState().openTab(tab('ep-1'))
    editTab('ep-1')
    clearSessionOnLogout()

    loadUIStoreForUser('user-b')
    expect(useUIStore.getState().requestDrafts).toEqual({})
    expect(useUIStore.getState().saveStatus).toEqual({})
    expect(localStorage.getItem(draftsStorageKey('user-b'))).not.toContain('Ada')
  })

  it('does not save a tab whose changes are saved', () => {
    loadUIStoreForUser('user-a')
    useUIStore.getState().openTab(tab('ep-1'))
    editTab('ep-1')
    useUIStore.setState((s) => ({ saveStatus: { ...s.saveStatus, 'ep-1': 'saved' } }))

    expect(JSON.parse(localStorage.getItem(draftsStorageKey('user-a')) ?? '{}').requestDrafts).toEqual({})
  })

  it('never saves auth drafts or credentials in clear', () => {
    loadUIStoreForUser('user-a')
    useUIStore.getState().openTab(tab('ep-1'))
    editTab('ep-1', draft({
      url: 'https://api.test/users?api_key=sk-live-123&page=2',
      headers: [
        { id: 'h1', key: 'Authorization', value: 'Bearer sk-live-456', enabled: true },
        { id: 'h2', key: 'X-Api-Key', value: '{{apiKey}}', enabled: true },
        { id: 'h3', key: 'X-Trace', value: 'abc', enabled: true },
      ],
      body: '{"password":"hunter2","name":"Ada"}',
    }))
    useUIStore.setState({ authDrafts: { 'ep-1': { type: 'bearer', token: 'sk-live-789' } as never } })

    const saved = localStorage.getItem(draftsStorageKey('user-a')) ?? ''
    expect(saved).not.toContain('sk-live')
    expect(saved).not.toContain('hunter2')
    expect(saved).not.toContain('authDrafts')
    // A `{{variable}}` reference is a name, not a secret, and ordinary values stay.
    expect(saved).toContain('{{apiKey}}')
    expect(saved).toContain('Ada')
    expect(saved).toContain('page=2')

    clearSessionOnLogout()
    loadUIStoreForUser('user-a')
    expect(useUIStore.getState().authDrafts).toEqual({})
  })

  it('puts a blanked value back from the server when it was the endpoint\'s own, so Save never writes a blank', () => {
    const server = {
      method: 'POST' as const,
      url: 'https://api.test/users?api_key=sk-server&page=1',
      headers: [{ id: 'h1', key: 'X-Api-Key', value: 'abc', enabled: true }],
      body: '{\n  "author": "Jane",\n  "password": "server-pass",\n  "title": "X"\n}',
    }
    loadUIStoreForUser('user-a')
    useUIStore.getState().openTab(tab('ep-1'))
    useUIStore.getState().initDraft('ep-1', server)
    // Only the URL's ordinary query changes; every secret is still the server's.
    editTab('ep-1', { ...server, url: 'https://api.test/users?api_key=sk-server&page=2' })

    const saved = localStorage.getItem(draftsStorageKey('user-a')) ?? ''
    expect(saved).not.toContain('sk-server')
    expect(saved).not.toContain('server-pass')
    expect(saved).not.toContain('"abc"')
    // `author` is an ordinary name, not a secret: it is saved as typed.
    expect(saved).toContain('Jane')

    clearSessionOnLogout()
    loadUIStoreForUser('user-a')
    useUIStore.getState().initDraft('ep-1', server)
    const restored = useUIStore.getState().requestDrafts['ep-1']
    expect(restored.url).toBe('https://api.test/users?api_key=sk-server&page=2')
    expect(restored.headers[0].value).toBe('abc')
    // Back to the server's exact text, formatting included.
    expect(restored.body).toBe(server.body)
    expect(useUIStore.getState().saveStatus['ep-1']).toBe('unsaved')
  })

  it('keeps a secret the person typed blank after a reload, and never drops a body only for an ordinary word', () => {
    const server = {
      method: 'POST' as const,
      url: 'https://api.test/users',
      headers: [{ id: 'h1', key: 'X-Api-Key', value: 'abc', enabled: true }],
      body: '<item><key>1</key><author>Jane</author></item>',
    }
    loadUIStoreForUser('user-a')
    useUIStore.getState().openTab(tab('ep-1'))
    useUIStore.getState().initDraft('ep-1', server)
    editTab('ep-1', { ...server, headers: [{ id: 'h1', key: 'X-Api-Key', value: 'typed-new', enabled: true }] })

    clearSessionOnLogout()
    loadUIStoreForUser('user-a')
    useUIStore.getState().initDraft('ep-1', server)
    const restored = useUIStore.getState().requestDrafts['ep-1']
    expect(restored.headers[0].value).toBe('')
    expect(restored.body).toBe(server.body)
  })

  it('matches secret names by whole word', () => {
    for (const name of ['Authorization', 'X-Api-Key', 'apiKey', 'access_token', 'client_secret', 'password', 'key'])
      expect(isSecretName(name), name).toBe(true)
    for (const name of ['author', 'keyword', 'sort_key', 'authorized', 'key_id', 'title'])
      expect(isSecretName(name), name).toBe(false)
  })

  it('selects the last project on sign-in even with no tab open', () => {
    loadUIStoreForUser('user-a')
    useUIStore.getState().setSelectedProject('proj-7')
    clearSessionOnLogout()
    expect(useUIStore.getState().selectedProjectId).toBeNull()

    loadUIStoreForUser('user-a')
    expect(useUIStore.getState().openTabs).toEqual([])
    expect(useUIStore.getState().selectedProjectId).toBe('proj-7')

    clearSessionOnLogout()
    loadUIStoreForUser('user-b')
    expect(useUIStore.getState().selectedProjectId).toBeNull()
  })

  it('drops a remembered last project that no longer exists', () => {
    localStorage.setItem(lastProjectStorageKey('user-a'), 'proj-gone')
    loadUIStoreForUser('user-a')
    expect(useUIStore.getState().selectedProjectId).toBe('proj-gone')

    useUIStore.getState().reconcileTabsWithProjects(['proj-1'])
    expect(useUIStore.getState().selectedProjectId).toBeNull()
  })

  describe('countUnsavedSecretDraftTabs (UX-warn-unsaved-secret-drafts)', () => {
    const server = {
      method: 'POST' as const,
      url: 'https://api.test/users?api_key=sk-server',
      headers: [{ id: 'h1', key: 'X-Api-Key', value: 'abc', enabled: true }],
      body: '{"password":"server-pass","name":"Ada"}',
    }

    it('is zero when the only secrets are the endpoint\'s own, which come back from the server', () => {
      loadUIStoreForUser('user-a')
      useUIStore.getState().openTab(tab('ep-1'))
      useUIStore.getState().initDraft('ep-1', server)
      editTab('ep-1', { ...server, body: '{"password":"server-pass","name":"Grace"}' })

      expect(countUnsavedSecretDraftTabs()).toBe(0)
    })

    it('counts a tab where a secret differs from the endpoint\'s own, in the body, headers or URL', () => {
      loadUIStoreForUser('user-a')
      useUIStore.getState().openTab(tab('ep-1'))
      useUIStore.getState().openTab(tab('ep-2'))
      useUIStore.getState().openTab(tab('ep-3'))
      useUIStore.getState().initDraft('ep-1', server)
      useUIStore.getState().initDraft('ep-2', server)
      useUIStore.getState().initDraft('ep-3', server)
      editTab('ep-1', { ...server, body: '{"password":"typed-new","name":"Ada"}' })
      editTab('ep-2', { ...server, headers: [{ id: 'h1', key: 'X-Api-Key', value: 'typed-new', enabled: true }] })
      editTab('ep-3', { ...server, url: 'https://api.test/users?api_key=typed-new' })

      expect(countUnsavedSecretDraftTabs()).toBe(3)
    })

    it('ignores a saved tab, a bare {{variable}} and a non-secret edit', () => {
      loadUIStoreForUser('user-a')
      useUIStore.getState().openTab(tab('ep-1'))
      useUIStore.getState().openTab(tab('ep-2'))
      useUIStore.getState().initDraft('ep-1', server)
      useUIStore.getState().initDraft('ep-2', server)
      editTab('ep-1', { ...server, headers: [{ id: 'h1', key: 'X-Api-Key', value: '{{apiKey}}', enabled: true }], body: '{"name":"Grace"}' })
      editTab('ep-2', { ...server, headers: [{ id: 'h1', key: 'X-Api-Key', value: 'typed-new', enabled: true }] })
      useUIStore.setState((s) => ({ saveStatus: { ...s.saveStatus, 'ep-2': 'saved' } }))

      expect(countUnsavedSecretDraftTabs()).toBe(0)
    })

    it('counts a literal credential typed in the Auth panel, but not one that is the saved one or a variable', () => {
      loadUIStoreForUser('user-a')
      useUIStore.getState().openTab(tab('ep-1'))
      useUIStore.getState().openTab(tab('ep-2'))
      useUIStore.getState().openTab(tab('ep-3'))
      const withAuth = { ...server, authType: 'bearer' as const, authConfig: { type: 'bearer' as const, token: 'saved-token' } }
      for (const id of ['ep-1', 'ep-2', 'ep-3']) useUIStore.getState().initDraft(id, withAuth)
      for (const id of ['ep-1', 'ep-2', 'ep-3']) editTab(id, { ...server })
      useUIStore.getState().setAuthDraft('ep-1', 'bearer', { type: 'bearer', token: 'typed-new' })
      useUIStore.getState().setAuthDraft('ep-2', 'bearer', { type: 'bearer', token: 'saved-token' })
      useUIStore.getState().setAuthDraft('ep-3', 'bearer', { type: 'bearer', token: '{{token}}' })

      expect(countUnsavedSecretDraftTabs()).toBe(1)
    })
  })

  it('drops the saved draft of a deleted endpoint and of a pruned project\'s tabs', () => {
    loadUIStoreForUser('user-a')
    useUIStore.getState().openTab(tab('ep-1', 'proj-1'))
    useUIStore.getState().openTab(tab('ep-2', 'proj-2'))
    useUIStore.getState().openTab(tab('ep-3', 'proj-1'))
    editTab('ep-1')
    editTab('ep-2')
    editTab('ep-3')

    useUIStore.getState().closeEndpointTabs('ep-1')
    useUIStore.getState().reconcileTabsWithProjects(['proj-1'])

    const saved = JSON.parse(localStorage.getItem(draftsStorageKey('user-a')) ?? '{}') as { requestDrafts: Record<string, unknown> }
    expect(Object.keys(saved.requestDrafts)).toEqual(['ep-3'])

    clearSessionOnLogout()
    loadUIStoreForUser('user-a')
    expect(Object.keys(useUIStore.getState().requestDrafts)).toEqual(['ep-3'])
  })
})
