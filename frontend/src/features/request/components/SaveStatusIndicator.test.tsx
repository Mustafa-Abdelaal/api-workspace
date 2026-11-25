import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor, fireEvent } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { playEffect } from '@/lib/sakuga'
import { projectsQueryKey } from '@/features/projects/queries/useProjectList'
import { mockProjects, mockEndpoints, mockUser } from '@/test/handlers'
import { SaveStatusIndicator } from './SaveStatusIndicator'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()) }))

const API = 'http://localhost:8000/api'
const TAB_ID = 'tab-save-status-view-only-test'
const projectId = mockProjects[0].id
// A viewer's project list: every row demoted to view-only, as "Copy this" prescribes.
const viewerProjects = http.get(`${API}/projects`, () =>
  HttpResponse.json({ data: mockProjects.map((p) => ({ ...p, my_role: 'viewer', my_can_edit: false })) }),
)
const ep = mockEndpoints[0] // GET /users

function openEndpointTab() {
  useUIStore.setState({
    openTabs: [{ type: 'endpoint' as const, id: TAB_ID, endpointId: ep.id, projectId }],
  })
}

function openExampleTab() {
  useUIStore.setState({
    openTabs: [{ type: 'example' as const, id: TAB_ID, endpointId: ep.id, projectId }],
  })
}

describe('SaveStatusIndicator', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
    resetUIStore()
    useUIStore.setState((s) => ({ saveStatus: { ...s.saveStatus, [TAB_ID]: undefined as never } }))
  })

  it('renders nothing when no save has been reported yet', () => {
    const { container } = renderWithProviders(<SaveStatusIndicator tabId={TAB_ID} canEdit />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows Saving… while a save is in flight', () => {
    useUIStore.setState((s) => ({ saveStatus: { ...s.saveStatus, [TAB_ID]: 'saving' } }))
    renderWithProviders(<SaveStatusIndicator tabId={TAB_ID} canEdit />)
    expect(screen.getByLabelText('Saving changes')).toHaveTextContent('Saving…')
  })

  it('shows Unsaved for a pending edit not yet debounced', () => {
    useUIStore.setState((s) => ({ saveStatus: { ...s.saveStatus, [TAB_ID]: 'unsaved' } }))
    renderWithProviders(<SaveStatusIndicator tabId={TAB_ID} canEdit />)
    expect(screen.getByLabelText('Unsaved changes')).toHaveTextContent('Unsaved')
  })

  it('shows View only, not Unsaved, for a member who cannot edit the project — from the moment the tab opens', async () => {
    server.use(viewerProjects)
    openEndpointTab()
    const { queryClient } = renderWithProviders(<SaveStatusIndicator tabId={TAB_ID} canEdit={false} />)
    // Nothing shows before the project list loads; once it does the lock is there
    // with no unsaved mark.
    await waitFor(() => expect(queryClient.getQueryData(projectsQueryKey)).toBeDefined())
    expect(await screen.findByText('View only')).toBeInTheDocument()
    expect(screen.queryByLabelText('Unsaved changes')).not.toBeInTheDocument()
  })

  it('still shows View only when the draft has unsaved changes the viewer can never save', async () => {
    server.use(viewerProjects)
    openEndpointTab()
    useUIStore.setState((s) => ({ saveStatus: { ...s.saveStatus, [TAB_ID]: 'unsaved' } }))
    const { queryClient } = renderWithProviders(<SaveStatusIndicator tabId={TAB_ID} canEdit={false} />)
    await waitFor(() => expect(queryClient.getQueryData(projectsQueryKey)).toBeDefined())

    expect(await screen.findByText('View only')).toBeInTheDocument()
    expect(screen.queryByLabelText('Unsaved changes')).not.toBeInTheDocument()
  })

  it('renders nothing for an example tab even though the project is view-only', async () => {
    server.use(viewerProjects)
    openExampleTab()
    const { queryClient, container } = renderWithProviders(<SaveStatusIndicator tabId={TAB_ID} canEdit={false} />)
    await waitFor(() => expect(queryClient.getQueryData(projectsQueryKey)).toBeDefined())

    expect(container).toBeEmptyDOMElement()
  })

  it('shows Saved once the debounced write resolves', () => {
    useUIStore.setState((s) => ({ saveStatus: { ...s.saveStatus, [TAB_ID]: 'saved' } }))
    renderWithProviders(<SaveStatusIndicator tabId={TAB_ID} canEdit />)
    expect(screen.getByLabelText('All changes saved')).toHaveTextContent('Saved')
  })

  it('shows what changed in a hover/focus tooltip on the Unsaved label', async () => {
    useUIStore.setState((s) => ({
      saveStatus: { ...s.saveStatus, [TAB_ID]: 'unsaved' },
      draftChanges: {
        ...s.draftChanges,
        [TAB_ID]: [{ field: 'method', label: 'Method', before: 'GET', after: 'POST' }],
      },
    }))
    renderWithProviders(<SaveStatusIndicator tabId={TAB_ID} canEdit />)

    const label = screen.getByLabelText('Unsaved changes')
    fireEvent.focus(label)

    const heading = await screen.findByText('Changes to save:')
    expect(heading).toBeInTheDocument()
    const listText = heading.parentElement?.textContent ?? ''
    expect(listText).toContain('Method:')
    expect(listText).toContain('GET')
    expect(listText).toContain('POST')
    expect(listText).toContain('→')
  })

  it('is scoped per tab — another tab\'s status does not leak in', () => {
    useUIStore.setState((s) => ({ saveStatus: { ...s.saveStatus, 'other-tab': 'unsaved' } }))
    const { container } = renderWithProviders(<SaveStatusIndicator tabId={TAB_ID} canEdit />)
    expect(container).toBeEmptyDOMElement()
  })

  // ── Effects ───────────────────────────────────────────────────────────────

  describe('effects', () => {
    function setStatus(status: 'saved' | 'saving' | 'unsaved') {
      act(() => useUIStore.setState((s) => ({ saveStatus: { ...s.saveStatus, [TAB_ID]: status } })))
    }

    beforeEach(() => {
      vi.mocked(playEffect).mockClear()
    })

    it('plays save once when a save finishes', () => {
      setStatus('unsaved')
      const { rerender } = renderWithProviders(<SaveStatusIndicator tabId={TAB_ID} canEdit />)

      setStatus('saving')
      setStatus('saved')

      expect(vi.mocked(playEffect)).toHaveBeenCalledOnce()
      expect(vi.mocked(playEffect)).toHaveBeenCalledWith(
        screen.getByLabelText('All changes saved'),
        'save',
      )

      // Another render while it stays 'saved' is not another save.
      rerender(<SaveStatusIndicator tabId={TAB_ID} canEdit />)
      expect(vi.mocked(playEffect)).toHaveBeenCalledOnce()
    })

    it('plays nothing when a save fails or the diff settles, then plays on the next save', () => {
      setStatus('saving')
      renderWithProviders(<SaveStatusIndicator tabId={TAB_ID} canEdit />)

      // A failed save goes back to 'unsaved'.
      setStatus('unsaved')
      expect(vi.mocked(playEffect)).not.toHaveBeenCalled()

      // The draft diff settling reports 'saved' straight from 'unsaved'.
      setStatus('saved')
      expect(vi.mocked(playEffect)).not.toHaveBeenCalled()

      setStatus('saving')
      setStatus('saved')

      expect(vi.mocked(playEffect)).toHaveBeenCalledOnce()
      expect(vi.mocked(playEffect)).toHaveBeenCalledWith(
        screen.getByLabelText('All changes saved'),
        'save',
      )
    })

    it('plays nothing when the marker switches from a saving tab to one already saved', () => {
      const OTHER_TAB_ID = 'tab-save-status-effects-other'
      const setOtherStatus = (status: 'saved' | 'saving' | 'unsaved') =>
        act(() =>
          useUIStore.setState((s) => ({ saveStatus: { ...s.saveStatus, [OTHER_TAB_ID]: status } })),
        )

      setStatus('saving')
      setOtherStatus('saved')
      const { rerender } = renderWithProviders(<SaveStatusIndicator tabId={TAB_ID} canEdit />)

      rerender(<SaveStatusIndicator tabId={OTHER_TAB_ID} canEdit />)
      expect(vi.mocked(playEffect)).not.toHaveBeenCalled()

      setOtherStatus('saving')
      setOtherStatus('saved')

      expect(vi.mocked(playEffect)).toHaveBeenCalledOnce()
      expect(vi.mocked(playEffect)).toHaveBeenCalledWith(
        screen.getByLabelText('All changes saved'),
        'save',
      )
    })
  })
})
