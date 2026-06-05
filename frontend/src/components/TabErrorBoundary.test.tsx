import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TabErrorBoundary } from './TabErrorBoundary'

function Bomb({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) throw new Error('tab error')
  return <div>Tab content</div>
}

describe('TabErrorBoundary', () => {
  it('renders children when no error is thrown', () => {
    render(
      <TabErrorBoundary>
        <Bomb shouldThrow={false} />
      </TabErrorBoundary>,
    )
    expect(screen.getByText('Tab content')).toBeInTheDocument()
    expect(screen.queryByText('This tab encountered an error.')).not.toBeInTheDocument()
  })

  it('renders the fallback UI when a child throws', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <TabErrorBoundary>
        <Bomb shouldThrow />
      </TabErrorBoundary>,
    )
    expect(screen.getByText('This tab encountered an error.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Close and reopen endpoint' })).toBeInTheDocument()
    expect(screen.queryByText('Tab content')).not.toBeInTheDocument()
    consoleError.mockRestore()
  })

  it('resets back to children when the recovery button is clicked', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const user = userEvent.setup()
    const { rerender } = render(
      <TabErrorBoundary>
        <Bomb shouldThrow />
      </TabErrorBoundary>,
    )

    // Swap out the throwing child BEFORE resetting so the boundary doesn't
    // immediately re-catch after setState({ hasError: false }).
    rerender(
      <TabErrorBoundary>
        <Bomb shouldThrow={false} />
      </TabErrorBoundary>,
    )

    await user.click(screen.getByRole('button', { name: 'Close and reopen endpoint' }))

    expect(screen.getByText('Tab content')).toBeInTheDocument()
    expect(screen.queryByText('This tab encountered an error.')).not.toBeInTheDocument()
    consoleError.mockRestore()
  })
})
