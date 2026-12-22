import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore, useUIStore } from '@/lib/store'
import { mockUser, mockProjects } from '@/test/handlers'
import { projectsQueryKey } from '@/features/projects/queries/useProjectList'
import { TabBar } from './TabBar'

const projectId = mockProjects[0].id

describe('TabBar — New request "+"', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('opens a quick-request tab, asks for the address field, and a second click opens another', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      openTabs: [{ type: 'project', id: projectId, endpointId: '', projectId, label: 'Settings' }],
      activeTabId: projectId,
    })
    renderWithProviders(<TabBar />)

    await user.click(screen.getByRole('button', { name: 'New request' }))
    expect(useUIStore.getState().activeTabId).toBe('scratchpad')
    expect(useUIStore.getState().pendingUrlBarFocusTabId).toBe('scratchpad')

    useUIStore.getState().setActiveTab(projectId)
    useUIStore.getState().setPendingUrlBarFocusTabId(null)
    await user.click(screen.getByRole('button', { name: 'New request' }))
    const quick = useUIStore.getState().openTabs.filter((t) => t.type === 'scratchpad')
    expect(quick).toHaveLength(2)
    expect(useUIStore.getState().activeTabId).toBe(quick[1].id)
    expect(useUIStore.getState().pendingUrlBarFocusTabId).toBe(quick[1].id)
  })

  it('keeps the "+" outside the tab list, so the list holds only tabs', async () => {
    useUIStore.setState({
      openTabs: [{ type: 'project', id: projectId, endpointId: '', projectId, label: 'Settings' }],
      activeTabId: projectId,
    })
    renderWithProviders(<TabBar />)
    const plus = await screen.findByRole('button', { name: 'New request' })
    expect(screen.getByRole('tablist').contains(plus)).toBe(false)
  })
})

describe('TabBar — project settings tab title', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('shows the project name when the tab was opened without a label', async () => {
    useUIStore.setState({
      openTabs: [{ type: 'project', id: projectId, endpointId: '', projectId }],
      activeTabId: projectId,
    })
    const { queryClient } = renderWithProviders(<TabBar />)
    queryClient.setQueryData(projectsQueryKey, mockProjects)

    await waitFor(() => expect(screen.getByRole('tab', { name: mockProjects[0].name })).toBeInTheDocument())
  })
})
