import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { WorkspaceErrorBoundary } from './WorkspaceErrorBoundary'

function Bomb({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) throw new Error('test error')
  return <div>Workspace content</div>
}

describe('WorkspaceErrorBoundary', () => {
  it('renders children when no error is thrown', () => {
    render(
      <WorkspaceErrorBoundary>
        <Bomb shouldThrow={false} />
      </WorkspaceErrorBoundary>,
    )
    expect(screen.getByText('Workspace content')).toBeInTheDocument()
    expect(screen.queryByText('Something went wrong in the workspace.')).not.toBeInTheDocument()
  })

  it('renders the fallback UI when a child throws', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <WorkspaceErrorBoundary>
        <Bomb shouldThrow />
      </WorkspaceErrorBoundary>,
    )
    expect(screen.getByText('Something went wrong in the workspace.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload workspace' })).toBeInTheDocument()
    expect(screen.queryByText('Workspace content')).not.toBeInTheDocument()
    consoleError.mockRestore()
  })

  it('resets back to children when "Reload workspace" is clicked', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const user = userEvent.setup()
    const { rerender } = render(
      <WorkspaceErrorBoundary>
        <Bomb shouldThrow />
      </WorkspaceErrorBoundary>,
    )
    expect(screen.getByRole('button', { name: 'Reload workspace' })).toBeInTheDocument()

    // Swap out the throwing child BEFORE resetting so the boundary doesn't
    // immediately re-catch after setState({ hasError: false }).
    rerender(
      <WorkspaceErrorBoundary>
        <Bomb shouldThrow={false} />
      </WorkspaceErrorBoundary>,
    )

    await user.click(screen.getByRole('button', { name: 'Reload workspace' }))

    expect(screen.getByText('Workspace content')).toBeInTheDocument()
    expect(screen.queryByText('Something went wrong in the workspace.')).not.toBeInTheDocument()
    consoleError.mockRestore()
  })
})
