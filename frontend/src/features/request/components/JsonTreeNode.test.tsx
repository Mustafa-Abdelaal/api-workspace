import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { JsonTreeNode } from './JsonTreeNode'

const DEEP_VALUE = { a: { b: { c: { deep: 'value' } } } }

describe('JsonTreeNode', () => {
  // ── Default (depth-based) expansion ────────────────────────────────────────

  it('auto-expands the first two depths and leaves deeper nodes collapsed', () => {
    renderWithProviders(<JsonTreeNode value={DEEP_VALUE} />)
    expect(screen.getByText('a:')).toBeInTheDocument()
    expect(screen.getByText('b:')).toBeInTheDocument()
    expect(screen.queryByText((c) => c.includes('deep'))).not.toBeInTheDocument()
  })

  it('manually expanding a collapsed node reveals its children', async () => {
    const user = userEvent.setup()
    renderWithProviders(<JsonTreeNode value={DEEP_VALUE} />)

    await user.click(screen.getByText('b:').closest('div')!.querySelector('button')!)

    expect(screen.getByText('c:')).toBeInTheDocument()
  })

  // ── expandToken / expandTarget (Expand all / Collapse all) ─────────────────

  it('expands every nested node when expandTarget=true and expandToken changes', () => {
    const { rerender } = renderWithProviders(
      <JsonTreeNode value={DEEP_VALUE} expandToken={0} expandTarget={false} />,
    )
    expect(screen.queryByText((c) => c.includes('deep'))).not.toBeInTheDocument()

    rerender(<JsonTreeNode value={DEEP_VALUE} expandToken={1} expandTarget={true} />)

    expect(screen.getByText('c:')).toBeInTheDocument()
    expect(screen.getByText((c) => c.includes('deep'))).toBeInTheDocument()
    expect(screen.getByText('"value"')).toBeInTheDocument()
  })

  it('collapses every node when expandTarget=false and expandToken changes', () => {
    const { rerender } = renderWithProviders(
      <JsonTreeNode value={DEEP_VALUE} expandToken={0} expandTarget={true} />,
    )
    expect(screen.getByText((c) => c.includes('deep'))).toBeInTheDocument()

    rerender(<JsonTreeNode value={DEEP_VALUE} expandToken={1} expandTarget={false} />)

    expect(screen.queryByText('b:')).not.toBeInTheDocument()
  })

  it('does not re-apply an unchanged expandToken to a node manually re-toggled afterward', async () => {
    const user = userEvent.setup()
    // Root itself starts collapsed — expandToken is already defined at mount time.
    const { rerender } = renderWithProviders(
      <JsonTreeNode value={DEEP_VALUE} expandToken={1} expandTarget={false} />,
    )
    expect(screen.queryByText('a:')).not.toBeInTheDocument()

    // Manually re-expand the root via its own toggle — no new expandToken involved
    await user.click(screen.getByRole('button', { name: 'Expand' }))
    expect(screen.getByText('a:')).toBeInTheDocument()

    // Re-rendering with the same (unchanged) token/target must not stomp the manual toggle
    rerender(<JsonTreeNode value={DEEP_VALUE} expandToken={1} expandTarget={false} />)
    expect(screen.getByText('a:')).toBeInTheDocument()
  })
})
