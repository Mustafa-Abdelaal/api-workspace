import { beforeEach, describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockUser, mockEndpoints, mockExamples } from '@/test/handlers'
import { exampleListQueryKey } from '@/features/examples/queries/useExampleMutations'
import { ExampleTabHeader } from './ExampleTabHeader'
import type { WorkspaceTab } from '@/lib/store'

const endpoint = mockEndpoints[0]
const example = mockExamples[0]
const exampleTab: WorkspaceTab = {
  type: 'example',
  id: `example:${example.id}`,
  endpointId: endpoint.id,
  projectId: endpoint.project_id,
  exampleId: example.id,
}

describe('ExampleTabHeader', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('shows "Loading…" until the example list arrives', () => {
    renderWithProviders(<ExampleTabHeader tab={exampleTab} endpoint={endpoint} />)
    expect(screen.getByText('Loading…')).toBeInTheDocument()
  })

  it("names the example and its endpoint, and says edits aren't saved to the endpoint", () => {
    const rendered = renderWithProviders(<ExampleTabHeader tab={exampleTab} endpoint={endpoint} />)
    rendered.queryClient.setQueryData(exampleListQueryKey(endpoint.id), mockExamples)
    rendered.rerender(<ExampleTabHeader tab={exampleTab} endpoint={endpoint} />)

    expect(screen.getByText(example.name)).toBeInTheDocument()
    expect(screen.getByText(`of ${endpoint.name || endpoint.path}`)).toBeInTheDocument()
    expect(screen.getByText('Edits here aren’t saved to the endpoint')).toBeInTheDocument()
  })

  it("opens the endpoint's own tab from Open endpoint", async () => {
    const user = userEvent.setup()
    useUIStore.setState({ openTabs: [exampleTab], activeTabId: exampleTab.id })
    renderWithProviders(<ExampleTabHeader tab={exampleTab} endpoint={endpoint} />)

    await user.click(screen.getByRole('button', { name: 'Open endpoint' }))

    expect(useUIStore.getState().activeTabId).toBe(endpoint.id)
    expect(useUIStore.getState().openTabs.map((t) => t.id)).toEqual([exampleTab.id, endpoint.id])
  })
})
