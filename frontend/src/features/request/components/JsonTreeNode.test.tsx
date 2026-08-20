import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useUIStore, resetUIStore } from '@/lib/store'
import { JsonTreeNode } from './JsonTreeNode'

const DEEP_VALUE = { a: { b: { c: { deep: 'value' } } } }

const writeTextMock = vi.fn().mockResolvedValue(undefined)

describe('JsonTreeNode', () => {
  beforeEach(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    })
    writeTextMock.mockClear()
  })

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

  // ── Per-node copy actions (2026-08-20 UX audit P1-6) ────────────────────────

  it('renders no copy actions on an empty root, where there is no meaningful path', () => {
    renderWithProviders(<JsonTreeNode value={{}} expandToken={0} expandTarget={true} />)
    expect(screen.queryByRole('button', { name: 'Copy JSON path' })).not.toBeInTheDocument()
  })

  it('copies a leaf value and its JSON path built from the response root', () => {
    renderWithProviders(
      <JsonTreeNode value={{ data: { items: [{ id: 42 }] } }} expandToken={0} expandTarget={true} />,
    )

    const copyValueButtons = screen.getAllByRole('button', { name: 'Copy value' })
    const copyPathButtons = screen.getAllByRole('button', { name: 'Copy JSON path' })

    fireEvent.click(copyValueButtons[copyValueButtons.length - 1]!)
    expect(writeTextMock).toHaveBeenLastCalledWith('42')

    fireEvent.click(copyPathButtons[copyPathButtons.length - 1]!)
    expect(writeTextMock).toHaveBeenLastCalledWith('data.items[0].id')
  })

  it('copies "null" for a null leaf value rather than an empty string', () => {
    renderWithProviders(<JsonTreeNode value={{ nickname: null }} expandToken={0} expandTarget={true} />)

    fireEvent.click(screen.getByRole('button', { name: 'Copy value' }))
    expect(writeTextMock).toHaveBeenCalledWith('null')
  })

  it('lets a nested object/array node copy its own path without copying a value', () => {
    renderWithProviders(<JsonTreeNode value={{ data: { items: [1] } }} expandToken={0} expandTarget={true} />)

    // "data" (object) and "items" (array) each get exactly one path button, plus one for the leaf value "1".
    expect(screen.getAllByRole('button', { name: 'Copy JSON path' })).toHaveLength(3)
    expect(screen.getAllByRole('button', { name: 'Copy value' })).toHaveLength(1)
  })

  // ── Use as variable (2026-08-20 UX audit P1-6 remainder) ────────────────────

  describe('use as variable', () => {
    beforeEach(() => {
      resetUIStore()
    })

    it('saves a leaf value as a global variable, defaulting the key from the path', async () => {
      const user = userEvent.setup()
      renderWithProviders(
        <JsonTreeNode value={{ data: { token: 'abc123' } }} expandToken={0} expandTarget={true} />,
      )

      await user.click(screen.getByRole('button', { name: 'Use as variable' }))
      expect(screen.getByLabelText('Variable key')).toHaveValue('token')

      await user.click(screen.getByRole('button', { name: 'Save' }))

      expect(useUIStore.getState().globalVariables).toEqual([
        expect.objectContaining({ key: 'token', value: 'abc123' }),
      ])
    })

    it('offers only the Global scope when no project/environment is given', async () => {
      const user = userEvent.setup()
      renderWithProviders(<JsonTreeNode value={{ id: 42 }} expandToken={0} expandTarget={true} />)

      await user.click(screen.getByRole('button', { name: 'Use as variable' }))
      expect(screen.getByLabelText('Variable scope')).toHaveTextContent('Global')
    })
  })
})
