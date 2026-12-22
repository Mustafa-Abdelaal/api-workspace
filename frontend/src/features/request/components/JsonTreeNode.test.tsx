import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { resetUIStore } from '@/lib/store'
import { useAuthStore } from '@/lib/authStore'
import { mockToken, mockUser, mockGlobalVariables } from '@/test/handlers'
import { JsonTreeNode } from './JsonTreeNode'

const DEEP_VALUE = { a: { b: { c: { deep: 'value' } } } }

const writeTextMock = vi.fn().mockResolvedValue(undefined)

/** The row actions mount only for the hovered/focused row; focus the leaf row named by its JSON path.
 * Focus rather than hover: user-event's pointer moves send no `relatedTarget`, so moving onto a
 * button inside the row reads as leaving it, which a real browser never does. */
function revealActions(path: string) {
  act(() => rowAt(path).focus())
}

/** A row (`treeitem`) by its JSON path; the root row's path is ''. */
function rowAt(path: string): HTMLElement {
  const row = document.querySelector<HTMLElement>(`[data-row-id="${path}"]`)
  if (!row) throw new Error(`no tree row at path "${path}"`)
  return row
}

/** userEvent.setup() replaces navigator.clipboard with its own stub; put the mock back after calling it. */
function restoreClipboardMock() {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: writeTextMock }, configurable: true })
}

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
    expect(screen.getByText((_, el) => el?.textContent === '"a":')).toBeInTheDocument()
    expect(screen.getByText((_, el) => el?.textContent === '"b":')).toBeInTheDocument()
    expect(screen.queryByText((c) => c.includes('deep'))).not.toBeInTheDocument()
  })

  it('manually expanding a collapsed node reveals its children', async () => {
    const user = userEvent.setup()
    renderWithProviders(<JsonTreeNode value={DEEP_VALUE} />)

    await user.click(
      screen.getByText((_, el) => el?.textContent === '"b":').closest('div')!.querySelector('button')!,
    )

    expect(screen.getByText((_, el) => el?.textContent === '"c":')).toBeInTheDocument()
  })

  // ── expandToken / expandTarget (Expand all / Collapse all) ─────────────────

  it('expands every nested node when expandTarget=true and expandToken changes', () => {
    const { rerender } = renderWithProviders(
      <JsonTreeNode value={DEEP_VALUE} expandToken={0} expandTarget={false} />,
    )
    expect(screen.queryByText((c) => c.includes('deep'))).not.toBeInTheDocument()

    rerender(<JsonTreeNode value={DEEP_VALUE} expandToken={1} expandTarget={true} />)

    expect(screen.getByText((_, el) => el?.textContent === '"c":')).toBeInTheDocument()
    expect(screen.getByText((c) => c.includes('deep'))).toBeInTheDocument()
    expect(screen.getByText('value')).toBeInTheDocument()
  })

  it('shows strings quoted with JSON quotes and an empty string as ""', () => {
    renderWithProviders(<JsonTreeNode value={{ status: 'ok', note: '' }} path="x" />)

    const texts = screen.getAllByTitle('text').map((el) => el.textContent)
    expect(texts).toEqual(['"ok"', '""'])
    expect(screen.queryByText('(empty)')).not.toBeInTheDocument()
  })

  it('tells the text "null"/"true"/"42" apart from the real null, boolean and number', () => {
    renderWithProviders(
      <JsonTreeNode value={{ a: 'null', b: null, c: 'true', d: true, e: '42', f: 42 }} path="x" />,
    )

    const texts = screen.getAllByTitle('text').map((el) => el.textContent)
    expect(texts).toEqual(['"null"', '"true"', '"42"'])
    expect(screen.getByTitle('null')).toHaveClass('italic', 'font-semibold')
    expect(screen.getByTitle('true/false')).toHaveClass('font-semibold')
    expect(screen.getByTitle('number')).toHaveClass('font-semibold')
    screen.getAllByTitle('text').forEach((el) => expect(el).not.toHaveClass('font-semibold'))
  })

  it('still highlights a search match inside a text value', () => {
    renderWithProviders(<JsonTreeNode value={{ status: 'okay' }} path="x" filterQuery="ok" />)

    expect(document.querySelector('mark')?.textContent).toBe('ok')
  })

  it('collapses every node when expandTarget=false and expandToken changes', () => {
    const { rerender } = renderWithProviders(
      <JsonTreeNode value={DEEP_VALUE} expandToken={0} expandTarget={true} />,
    )
    expect(screen.getByText((c) => c.includes('deep'))).toBeInTheDocument()

    rerender(<JsonTreeNode value={DEEP_VALUE} expandToken={1} expandTarget={false} />)

    expect(screen.queryByText((_, el) => el?.textContent === '"b":')).not.toBeInTheDocument()
  })

  it('does not re-apply an unchanged expandToken to a node manually re-toggled afterward', async () => {
    const user = userEvent.setup()
    // Root itself starts collapsed — expandToken is already defined at mount time.
    const { rerender } = renderWithProviders(
      <JsonTreeNode value={DEEP_VALUE} expandToken={1} expandTarget={false} />,
    )
    expect(screen.queryByText((_, el) => el?.textContent === '"a":')).not.toBeInTheDocument()

    // Manually re-expand the root via its own toggle — no new expandToken involved
    await user.click(screen.getByRole('button', { name: 'Expand response (1 field)' }))
    expect(screen.getByText((_, el) => el?.textContent === '"a":')).toBeInTheDocument()

    // Re-rendering with the same (unchanged) token/target must not stomp the manual toggle
    rerender(<JsonTreeNode value={DEEP_VALUE} expandToken={1} expandTarget={false} />)
    expect(screen.getByText((_, el) => el?.textContent === '"a":')).toBeInTheDocument()
  })

  it('names each disclosure button after its own node and reports its state', () => {
    renderWithProviders(
      <JsonTreeNode value={{ data: { items: [{ id: 1 }, { id: 2 }] } }} expandToken={0} expandTarget={true} />,
    )
    expect(screen.getByRole('button', { name: 'Collapse response' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Collapse data' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Collapse data.items' })).toBeInTheDocument()
    // List items have no visible label; each arrow is named by the item's path.
    expect(screen.getByRole('button', { name: 'Collapse data.items[0]' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Collapse data.items[1]' })).toBeInTheDocument()
  })

  it('shows list items unnumbered and a folded branch instead of field counts', async () => {
    const user = userEvent.setup()
    renderWithProviders(<JsonTreeNode value={{ tags: ['a'], owner: { id: 1, name: 'x', role: 'y' } }} />)
    expect(screen.getByText('a')).toBeInTheDocument()
    expect(screen.queryByText(/item \d/i)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Collapse owner' }))
    expect(screen.getByText('{…}')).toBeInTheDocument()
    expect(screen.queryByText(/\d+ fields?/)).not.toBeInTheDocument()
  })

  it('renders an open unlabeled list item as a bare bracket with no count', () => {
    renderWithProviders(<JsonTreeNode value={{ items: [{ id: 1, sku: 'A' }] }} expandToken={0} expandTarget={true} />)
    const itemRow = screen.getByRole('button', { name: 'Collapse items[0]' }).parentElement as HTMLElement
    expect(itemRow).toHaveTextContent('{')
    expect(screen.queryByText(/fields/)).not.toBeInTheDocument()
  })

  it('keeps the leaf actions 24px wide and one 19px row tall, so a hovered row never grows', async () => {
    renderWithProviders(
      <JsonTreeNode value={{ id: 42 }} expandToken={0} expandTarget={true} />,
    )
    revealActions('id')
    for (const name of ['Copy value', 'More copy options', 'Use as variable']) {
      const button = screen.getByRole('button', { name })
      // The small chevron that opens the copy menu is narrower; every other action keeps the 24px width.
      expect(button).toHaveClass('w-6', 'h-[19px]')
      expect(button).not.toHaveClass('h-6')
    }
  })

  // ── Per-node copy actions (2026-08-20 UX audit P1-6) ────────────────────────

  it('renders no copy actions on an empty root, where there is no meaningful path', () => {
    renderWithProviders(<JsonTreeNode value={{}} expandToken={0} expandTarget={true} />)
    expect(screen.queryByRole('button', { name: 'Copy JSON path' })).not.toBeInTheDocument()
  })

  it('copies a leaf value and its JSON path built from the response root', async () => {
    renderWithProviders(
      <JsonTreeNode value={{ data: { items: [{ id: 42 }] } }} expandToken={0} expandTarget={true} />,
    )
    revealActions('data.items[0].id')

    fireEvent.click(screen.getByRole('button', { name: 'Copy value' }))
    expect(writeTextMock).toHaveBeenLastCalledWith('42')

    await userEvent.setup().click(screen.getByRole('button', { name: 'More copy options' }))
    restoreClipboardMock()
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Copy JSON path' }))
    await waitFor(() => expect(writeTextMock).toHaveBeenLastCalledWith('data.items[0].id'))
  })

  it('copies "null" for a null leaf value rather than an empty string', async () => {
    renderWithProviders(<JsonTreeNode value={{ nickname: null }} expandToken={0} expandTarget={true} />)
    revealActions('nickname')

    fireEvent.click(screen.getByRole('button', { name: 'Copy value' }))
    expect(writeTextMock).toHaveBeenCalledWith('null')
  })

  it('lets a nested object/array node copy its own path without copying a value', async () => {
    renderWithProviders(<JsonTreeNode value={{ data: { items: [1] } }} expandToken={0} expandTarget={true} />)

    // The "data" object row offers its path, and no value to copy.
    act(() => screen.getByRole('button', { name: 'Collapse data' }).focus())
    expect(screen.getAllByRole('button', { name: 'Copy JSON path' })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Copy value' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Copy JSON path' }))
    expect(writeTextMock).toHaveBeenLastCalledWith('data')
  })

  // ── Row actions mount only for the active row (Expand all on a big response froze the UI) ──

  describe('row actions', () => {
    const TWO = { a: 1, b: 2 }

    it('mounts no action buttons until a row is hovered or focused', () => {
      renderWithProviders(<JsonTreeNode value={TWO} expandToken={0} expandTarget={true} />)
      expect(screen.queryByRole('button', { name: /^Copy / })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Use as variable' })).not.toBeInTheDocument()
    })

    it('shows the actions of the hovered row only, and removes them when the pointer leaves', async () => {
      const user = userEvent.setup()
      renderWithProviders(<JsonTreeNode value={TWO} expandToken={0} expandTarget={true} />)
      const rowA = rowAt('a')
      await user.hover(rowA)
      expect(within(rowA).getByRole('button', { name: 'Copy value' })).toBeInTheDocument()
      expect(screen.getAllByRole('button', { name: 'Copy value' })).toHaveLength(1)
      await user.unhover(rowA)
      expect(screen.queryByRole('button', { name: 'Copy value' })).not.toBeInTheDocument()
    })

    it('reaches a leaf row with the arrow keys; its focus reveals the actions, reachable by Tab', async () => {
      const user = userEvent.setup()
      renderWithProviders(<JsonTreeNode value={TWO} expandToken={0} expandTarget={true} />)
      // the whole tree is one tab stop (the root row); Down moves to row "a"
      await user.tab()
      expect(rowAt('')).toHaveFocus()
      await user.keyboard('{ArrowDown}')
      expect(rowAt('a')).toHaveFocus()
      await user.tab()
      expect(screen.getByRole('button', { name: 'Copy value' })).toHaveFocus()
      await user.tab()
      expect(screen.getByRole('button', { name: 'More copy options' })).toHaveFocus()
      await user.tab()
      expect(screen.getByRole('button', { name: 'Use as variable' })).toHaveFocus()
      // the next Tab leaves the tree: the actions of row "a" go away
      await user.tab()
      expect(document.body).toHaveFocus()
      expect(within(rowAt('a')).queryByRole('button')).not.toBeInTheDocument()
    })

    it('lets a keyboard user reach Copy JSON path on an empty {} or [] row, which has no fold button', async () => {
      const user = userEvent.setup()
      restoreClipboardMock()
      renderWithProviders(<JsonTreeNode value={{ o: {}, l: [] }} expandToken={0} expandTarget={true} />)
      await user.tab() // the root row
      await user.keyboard('{ArrowDown}')
      expect(rowAt('o')).toHaveFocus()
      await user.tab()
      expect(screen.getByRole('button', { name: 'Copy JSON path' })).toHaveFocus()
      fireEvent.click(screen.getByRole('button', { name: 'Copy JSON path' }))
      expect(writeTextMock).toHaveBeenLastCalledWith('o')
      await user.keyboard('{Escape}')
      expect(rowAt('o')).toHaveFocus()
      await user.keyboard('{ArrowDown}')
      expect(rowAt('l')).toHaveFocus()
    })

    it('lets a keyboard user reach Copy JSON path on a matching container while the search has text', async () => {
      const user = userEvent.setup()
      restoreClipboardMock()
      renderWithProviders(<JsonTreeNode value={{ items: { a: 1 }, other: 2 }} filterQuery="items" />)
      await user.tab()
      await user.keyboard('{ArrowDown}')
      expect(rowAt('items')).toHaveFocus()
      await user.tab()
      expect(screen.getByRole('button', { name: 'Copy JSON path' })).toHaveFocus()
      fireEvent.click(screen.getByRole('button', { name: 'Copy JSON path' }))
      expect(writeTextMock).toHaveBeenLastCalledWith('items')
    })

    it('is one tab stop: a single row has tabindex 0, and the fold buttons are not tab stops', () => {
      renderWithProviders(<JsonTreeNode value={{ items: { a: 1 }, b: 2 }} expandToken={0} expandTarget={true} />)
      expect(screen.getByRole('tree')).toBeInTheDocument()
      const stops = screen.getAllByRole('treeitem').filter((row) => row.tabIndex === 0)
      expect(stops).toHaveLength(1)
      expect(screen.queryAllByRole('group')).toHaveLength(0)
      expect(screen.getByRole('button', { name: 'Collapse items' })).toHaveAttribute('tabindex', '-1')
    })
  })

  describe('arrow-key navigation, and the rest of the row actions', () => {
    const NESTED = { items: { a: 1, b: 2 }, c: 3 }
    const TWO = { a: 1, b: 2 }

    async function focusRoot() {
      const user = userEvent.setup()
      renderWithProviders(<JsonTreeNode value={NESTED} expandToken={0} expandTarget={true} />)
      await user.tab()
      return user
    }

    it('moves down and up between the visible rows, and Home / End jump to the ends', async () => {
      const user = await focusRoot()
      await user.keyboard('{ArrowDown}')
      expect(rowAt('items')).toHaveFocus()
      await user.keyboard('{ArrowDown}{ArrowDown}')
      expect(rowAt('items.b')).toHaveFocus()
      await user.keyboard('{ArrowUp}')
      expect(rowAt('items.a')).toHaveFocus()
      await user.keyboard('{End}')
      expect(rowAt('c')).toHaveFocus()
      await user.keyboard('{Home}')
      expect(rowAt('')).toHaveFocus()
    })

    it('folds an open row with Left, unfolds it with Right, and steps in or out when it cannot', async () => {
      const user = await focusRoot()
      await user.keyboard('{ArrowDown}')
      expect(rowAt('items')).toHaveAttribute('aria-expanded', 'true')
      await user.keyboard('{ArrowLeft}')
      expect(rowAt('items')).toHaveAttribute('aria-expanded', 'false')
      expect(document.querySelector('[data-row-id="items.a"]')).toBeNull()
      await user.keyboard('{ArrowRight}')
      expect(rowAt('items')).toHaveAttribute('aria-expanded', 'true')
      await user.keyboard('{ArrowRight}')
      expect(rowAt('items.a')).toHaveFocus()
      await user.keyboard('{ArrowLeft}')
      expect(rowAt('items')).toHaveFocus()
    })

    it('Enter folds a row, and on a leaf moves into its actions', async () => {
      const user = await focusRoot()
      await user.keyboard('{ArrowDown}{Enter}')
      expect(rowAt('items')).toHaveAttribute('aria-expanded', 'false')
      await user.keyboard('{Enter}')
      await user.keyboard('{End}')
      expect(rowAt('c')).toHaveFocus()
      await user.keyboard('{Enter}')
      expect(screen.getByRole('button', { name: 'Copy value' })).toHaveFocus()
    })

    it('keeps the tab stop on the row last focused', async () => {
      const user = await focusRoot()
      await user.keyboard('{ArrowDown}{ArrowDown}')
      expect(rowAt('items.a')).toHaveAttribute('tabindex', '0')
      expect(rowAt('')).toHaveAttribute('tabindex', '-1')
    })

    it('offers one copy icon and a distinct variable icon, not two identical copy pictures', () => {
      renderWithProviders(<JsonTreeNode value={TWO} expandToken={0} expandTarget={true} />)
      revealActions('a')
      expect(screen.getAllByRole('button', { name: /^Copy / })).toHaveLength(1)
      expect(screen.queryByRole('button', { name: 'Copy JSON path' })).not.toBeInTheDocument()
      const copySvg = screen.getByRole('button', { name: 'Copy value' }).querySelector('svg')
      const variableSvg = screen.getByRole('button', { name: 'Use as variable' }).querySelector('svg')
      expect(copySvg?.getAttribute('class')).toContain('lucide-copy')
      expect(variableSvg?.getAttribute('class')).toContain('lucide-variable')
      expect(copySvg).toHaveAttribute('width', '13')
      expect(variableSvg).toHaveAttribute('width', '13')
    })

    it('draws the focus ring of an action button inset, so a row that clips its overflow still shows it', () => {
      renderWithProviders(<JsonTreeNode value={TWO} expandToken={0} expandTarget={true} />)
      revealActions('a')
      for (const name of ['Copy value', 'More copy options', 'Use as variable']) {
        expect(screen.getByRole('button', { name })).toHaveClass('focus-visible:ring-inset')
      }
    })

    it('keeps the actions mounted while the Use as variable popover is open, even after the pointer leaves', async () => {
      const user = userEvent.setup()
      renderWithProviders(<JsonTreeNode value={TWO} expandToken={0} expandTarget={true} />)
      const rowA = rowAt('a')
      revealActions('a')
      await user.click(screen.getByRole('button', { name: 'Use as variable' }))
      expect(screen.getByLabelText('Variable key')).toBeInTheDocument()
      await user.unhover(rowA)
      expect(screen.getByLabelText('Variable key')).toBeInTheDocument()
    })
  })

  // ── Use as variable (2026-08-20 UX audit P1-6 remainder) ────────────────────

  describe('use as variable', () => {
    beforeEach(() => {
      resetUIStore()
      useAuthStore.setState({ token: mockToken, user: mockUser })
    })

    it('saves a leaf value as a global variable, defaulting the key from the path', async () => {
      const user = userEvent.setup()
      renderWithProviders(
        <JsonTreeNode value={{ data: { token: 'abc123' } }} expandToken={0} expandTarget={true} />,
      )

      revealActions('data.token')
      await user.click(screen.getByRole('button', { name: 'Use as variable' }))
      expect(screen.getByLabelText('Variable key')).toHaveValue('token')

      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() =>
        expect(mockGlobalVariables).toEqual([
          expect.objectContaining({ key: 'token', value: 'abc123' }),
        ]),
      )
    })

    it('offers only the Global scope when no project/environment is given', async () => {
      const user = userEvent.setup()
      renderWithProviders(<JsonTreeNode value={{ id: 42 }} expandToken={0} expandTarget={true} />)

      revealActions('id')
      await user.click(screen.getByRole('button', { name: 'Use as variable' }))
      expect(screen.getByLabelText('Variable scope')).toHaveTextContent('Global')
    })
  })

  // ── Search / filterQuery (2026-08-20 UX audit §21/§23 "Response search") ───────

  describe('filterQuery', () => {
    const TREE = { user: { name: 'Alice', email: 'alice@example.com' }, count: 3, active: true }

    it('renders normally when filterQuery is empty', () => {
      renderWithProviders(<JsonTreeNode value={TREE} filterQuery="" />)
      expect(screen.getByText((_, el) => el?.textContent === '"user":')).toBeInTheDocument()
      expect(screen.getByText((_, el) => el?.textContent === '"count":')).toBeInTheDocument()
    })

    it('hides branches with no matching key or value anywhere below them', () => {
      renderWithProviders(<JsonTreeNode value={TREE} filterQuery="alice" />)
      expect(screen.getByText((_, el) => el?.textContent === '"name":')).toBeInTheDocument()
      expect(screen.queryByText((_, el) => el?.textContent === '"count":')).not.toBeInTheDocument()
      expect(screen.queryByText((_, el) => el?.textContent === '"active":')).not.toBeInTheDocument()
    })

    it('force-expands a collapsed container that contains a match', () => {
      const deep = { a: { b: { c: { needle: 'found' } } } }
      renderWithProviders(<JsonTreeNode value={deep} filterQuery="needle" />)
      // "c" is past the default auto-expand depth (2) — without forced expansion it would
      // stay collapsed to its "1 field" summary and the match would be invisible.
      // The full-match key text is split across a <mark> and a plain ":" text node
      // (highlighting), so match on the element's real textContent rather than getByText's
      // default direct-text-child-only comparison — RTL's own recommended pattern for text
      // split across elements.
      expect(screen.getByText((_, el) => el?.textContent === '"needle":')).toBeInTheDocument()
      expect(screen.getByText('found')).toBeInTheDocument()
    })

    it('matches a list item by its value — items have no label to match (WF-03)', () => {
      renderWithProviders(<JsonTreeNode value={{ tags: ['alpha', 'beta'] }} filterQuery="beta" />)
      expect(screen.getByText('beta')).toBeInTheDocument()
      expect(screen.queryByText('alpha')).not.toBeInTheDocument()
    })

    it('does not match every list item on the word "item"', () => {
      renderWithProviders(<JsonTreeNode value={{ tags: ['alpha', 'beta'] }} filterQuery="item" />)
      expect(screen.queryByText('alpha')).not.toBeInTheDocument()
      expect(screen.queryByText('beta')).not.toBeInTheDocument()
    })

    it('matches on key name, not just value', () => {
      renderWithProviders(<JsonTreeNode value={{ token: 'xyz', other: 'abc' }} filterQuery="token" />)
      expect(screen.getByText((_, el) => el?.textContent === '"token":')).toBeInTheDocument()
      expect(screen.queryByText((_, el) => el?.textContent === '"other":')).not.toBeInTheDocument()
    })

    it('shows every field of a container whose own key matched, even ones that do not themselves match', () => {
      renderWithProviders(<JsonTreeNode value={TREE} filterQuery="user" />)
      // Searching "user" matches the "user" container's own key — its unrelated children
      // (name, email) should still all render, not just ones that also contain "user".
      expect(screen.getByText((_, el) => el?.textContent === '"name":')).toBeInTheDocument()
      expect(screen.getByText((_, el) => el?.textContent === '"email":')).toBeInTheDocument()
      expect(screen.queryByText((_, el) => el?.textContent === '"count":')).not.toBeInTheDocument()
    })

    it('highlights the matched substring in a leaf value', () => {
      renderWithProviders(<JsonTreeNode value={{ name: 'Alice' }} filterQuery="lic" />)
      const mark = screen.getByText('lic', { selector: 'mark' })
      expect(mark.tagName).toBe('MARK')
    })

    it('disables manual collapse while a filter is active', () => {
      renderWithProviders(<JsonTreeNode value={TREE} filterQuery="alice" />)
      const toggle = screen
        .getByText((_, el) => el?.textContent === '"user":')
        .closest('div')!.querySelector('button')!
      expect(toggle).toBeDisabled()
    })

    it('renders nothing when the root value has no match at all', () => {
      const { container } = renderWithProviders(<JsonTreeNode value={TREE} filterQuery="nonexistent" />)
      expect(within(container).queryAllByRole('treeitem')).toHaveLength(0)
    })

    it('onlyMatches false keeps siblings and marks matches', () => {
      renderWithProviders(<JsonTreeNode value={TREE} filterQuery="alice" onlyMatches={false} />)
      expect(screen.getByText((_, el) => el?.textContent === '"count":')).toBeInTheDocument()
      expect(screen.getByText((_, el) => el?.textContent === '"active":')).toBeInTheDocument()
      const marks = Array.from(document.querySelectorAll('mark')).map((m) => m.textContent)
      expect(marks).toEqual(['Alice', 'alice'])
    })

    it('onlyMatches false opens only branches with a match', () => {
      const deep = { matchBranch: { needle: 'found' }, otherBranch: { unrelated: 1 } }
      renderWithProviders(<JsonTreeNode value={deep} filterQuery="needle" onlyMatches={false} defaultOpenDepth={1} />)
      // match branch forced open even though it starts collapsed at depth 1
      expect(screen.getByText('found')).toBeInTheDocument()
      const matchToggle = screen
        .getByText((_, el) => el?.textContent === '"matchBranch":')
        .closest('div')!.querySelector('button')!
      expect(matchToggle).toBeDisabled()
      // non-matching branch fold button is not disabled
      const otherToggle = screen
        .getByText((_, el) => el?.textContent === '"otherBranch":')
        .closest('div')!.querySelector('button')!
      expect(otherToggle).not.toBeDisabled()
    })

    it('default still filters (keeps-existing-behaviour)', () => {
      renderWithProviders(<JsonTreeNode value={TREE} filterQuery="alice" />)
      expect(screen.queryByText((_, el) => el?.textContent === '"count":')).not.toBeInTheDocument()
    })
  })

  // ── View in contract (2026-08-20 UX audit §19/§20 "closes the last open edge of
  //    the Run↔Contract loop") ─────────────────────────────────────────────────

  describe('View in contract', () => {
    it('renders the action on a leaf whose key matches a resource field name', async () => {
      const onNavigateToContractField = vi.fn()
      renderWithProviders(
        <JsonTreeNode
          value={{ uptime: 5 }}
          expandToken={0}
          expandTarget={true}
          resourceId="res_1"
          resourceFieldNames={new Set(['uptime'])}
          onNavigateToContractField={onNavigateToContractField}
        />,
      )
      revealActions('uptime')
      expect(screen.getByRole('button', { name: 'View in contract' })).toBeInTheDocument()
    })

    it('calls onNavigateToContractField with the resource id and the leaf key on click', async () => {
      const user = userEvent.setup()
      const onNavigateToContractField = vi.fn()
      renderWithProviders(
        <JsonTreeNode
          value={{ uptime: 5 }}
          expandToken={0}
          expandTarget={true}
          resourceId="res_1"
          resourceFieldNames={new Set(['uptime'])}
          onNavigateToContractField={onNavigateToContractField}
        />,
      )
      revealActions('uptime')
      await user.click(screen.getByRole('button', { name: 'View in contract' }))
      expect(onNavigateToContractField).toHaveBeenCalledWith('res_1', 'uptime')
    })

    it('omits the action when the leaf key is not a known resource field', async () => {
      renderWithProviders(
        <JsonTreeNode
          value={{ uptime: 5 }}
          expandToken={0}
          expandTarget={true}
          resourceId="res_1"
          resourceFieldNames={new Set(['other_field'])}
          onNavigateToContractField={vi.fn()}
        />,
      )
      revealActions('uptime')
      expect(screen.queryByRole('button', { name: 'View in contract' })).not.toBeInTheDocument()
    })

    it('omits the action when no resourceId is given', async () => {
      renderWithProviders(
        <JsonTreeNode
          value={{ uptime: 5 }}
          expandToken={0}
          expandTarget={true}
          resourceFieldNames={new Set(['uptime'])}
          onNavigateToContractField={vi.fn()}
        />,
      )
      revealActions('uptime')
      expect(screen.queryByRole('button', { name: 'View in contract' })).not.toBeInTheDocument()
    })

    it('matches a field on an array-of-objects list response, up to the depth cap', async () => {
      renderWithProviders(
        <JsonTreeNode
          value={[{ uptime: 5 }]}
          expandToken={0}
          expandTarget={true}
          resourceId="res_1"
          resourceFieldNames={new Set(['uptime'])}
          onNavigateToContractField={vi.fn()}
        />,
      )
      revealActions('[0].uptime')
      expect(screen.getByRole('button', { name: 'View in contract' })).toBeInTheDocument()
    })
  })

  // ── Raw JSON rows (U3) ──────────────────────────────────────────────────────

  describe('raw JSON rows', () => {
    it('renders quoted keys and strings, commas, and closing brackets without count words', () => {
      renderWithProviders(
        <JsonTreeNode value={{ name: 'Al', n: 1, tags: ['x'] }} expandToken={0} expandTarget={true} />,
      )
      // the "name": row reads "name":"Al",
      expect(screen.getByText((_, el) => el?.textContent === '"name":"Al",')).toBeInTheDocument()
      // the root closing } row has no comma (target the row div, not the lone } span)
      expect(screen.getByText((_, el) => el?.tagName === 'DIV' && el?.textContent === '}')).toBeInTheDocument()
      // the ] closing row is a sibling of the "tags": row
      const tagsRow = screen.getByText((_, el) => el?.textContent === '"tags":[').closest('div')!
      const closeRow = screen.getByText((_, el) => el?.tagName === 'DIV' && el?.textContent === ']').closest('div')!
      expect(closeRow.parentElement).toBe(tagsRow.parentElement)
    })

    it('renders empty object, empty array and empty string as {} [] "" with no fold arrow', () => {
      renderWithProviders(<JsonTreeNode value={{ o: {}, l: [], s: '' }} expandToken={0} expandTarget={true} />)
      // o and l are not last so they carry a trailing comma; s is last so it does not
      expect(screen.getByText((_, el) => el?.textContent === '{},')).toBeInTheDocument()
      expect(screen.getByText((_, el) => el?.textContent === '[],')).toBeInTheDocument()
      expect(screen.getAllByTitle('text').map((el) => el.textContent)).toEqual(['""'])
      expect(screen.queryByRole('button', { name: 'Expand o' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Collapse o' })).not.toBeInTheDocument()
    })

    it('puts the size of a folded marker in the fold button name, keeping the path', async () => {
      const user = userEvent.setup()
      renderWithProviders(<JsonTreeNode value={{ list: [1, 2, 3], one: { a: 1 }, many: { a: 1, b: 2 } }} />)
      await user.click(screen.getByRole('button', { name: 'Collapse list' }))
      await user.click(screen.getByRole('button', { name: 'Collapse one' }))
      await user.click(screen.getByRole('button', { name: 'Collapse many' }))
      expect(screen.getByRole('button', { name: 'Expand list (3 items)' })).toHaveAttribute('aria-expanded', 'false')
      expect(screen.getByRole('button', { name: 'Expand one (1 field)' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Expand many (2 fields)' })).toBeInTheDocument()
      // An open row's name carries no size.
      await user.click(screen.getByRole('button', { name: 'Expand many (2 fields)' }))
      expect(screen.getByRole('button', { name: 'Collapse many' })).toBeInTheDocument()
    })

    it('tells a folded marker apart only through a hover title, never visible text', async () => {
      const user = userEvent.setup()
      renderWithProviders(<JsonTreeNode value={{ list: [1, 2, 3], one: { a: 1 }, many: { a: 1, b: 2 } }} />)
      await user.click(screen.getByRole('button', { name: 'Collapse list' }))
      await user.click(screen.getByRole('button', { name: 'Collapse one' }))
      await user.click(screen.getByRole('button', { name: 'Collapse many' }))
      expect(screen.getByTitle('3 items')).toHaveTextContent('[…],')
      expect(screen.getByTitle('1 field')).toHaveTextContent('{…},')
      expect(screen.getByTitle('2 fields')).toHaveTextContent('{…}')
      expect(screen.queryByText(/fields|items/)).not.toBeInTheDocument()
    })

    it('shows a folded list as […] when collapsed', async () => {
      const user = userEvent.setup()
      renderWithProviders(<JsonTreeNode value={{ tags: ['x'] }} />)
      await user.click(screen.getByRole('button', { name: 'Collapse tags' }))
      expect(screen.getByText((_, el) => el?.textContent === '[…]')).toBeInTheDocument()
    })
  })

  // ── Indent and guides (U3) ─────────────────────────────────────────────────

  describe('indent and guides', () => {
    it('indents one even step per nesting level with a fixed gutter and a guide line', () => {
      renderWithProviders(<JsonTreeNode value={{ a: { b: { c: 1 } } }} expandToken={0} expandTarget={true} />)
      const row = (textContent: string) =>
        screen.getByText((_, node) => node?.textContent === textContent).parentElement as HTMLElement
      const aRow = row('"a":')
      const bRow = row('"b":')
      const cRow = row('"c":')

      const borderLAbove = (el: HTMLElement) => {
        const out: HTMLElement[] = []
        for (let p = el.parentElement; p; p = p.parentElement) {
          if (p.classList.contains('border-l')) out.push(p)
        }
        return out
      }

      expect(borderLAbove(bRow)).toHaveLength(2)
      expect(borderLAbove(cRow)).toHaveLength(3)
      for (const el of [...borderLAbove(bRow), ...borderLAbove(cRow)]) {
        expect(el).toHaveClass('ml-3', 'pl-1', 'border-l')
      }
      expect(document.querySelector('.pl-8, .pl-12')).toBeNull()

      // a leaf row's first child is the blank gutter span
      expect(cRow.firstElementChild).toHaveAttribute('aria-hidden', 'true')
      expect(cRow.firstElementChild).toHaveClass('w-6', 'h-[19px]')
      // a container row's first child is its fold button
      expect(aRow.firstElementChild?.tagName).toBe('BUTTON')
    })

    it('gives each nesting level its own guide colour, repeating after four', () => {
      renderWithProviders(
        <JsonTreeNode
          value={{ a: { b: { c: { d: { e: { f: 1 } } } } } }}
          expandToken={0}
          expandTarget={true}
        />,
      )
      const row = (textContent: string) =>
        screen.getByText((_, node) => node?.textContent === textContent).parentElement as HTMLElement
      const borderLAbove = (el: HTMLElement) => {
        const out: HTMLElement[] = []
        for (let p = el.parentElement; p; p = p.parentElement) {
          if (p.classList.contains('border-l')) out.push(p)
        }
        return out
      }
      const guideColors = [
        'border-violet-500/60',
        'border-sky-500/60',
        'border-amber-500/60',
        'border-teal-500/60',
      ]
      const guideColor = (el: HTMLElement) => guideColors.find((c) => el.classList.contains(c))

      const guides = borderLAbove(row('"f":')).reverse()
      expect(guides).toHaveLength(6)
      expect(guides.map(guideColor)).toEqual([
        'border-violet-500/60',
        'border-sky-500/60',
        'border-amber-500/60',
        'border-teal-500/60',
        'border-violet-500/60',
        'border-sky-500/60',
      ])
    })

    it('sets key names apart from their punctuation', () => {
      renderWithProviders(
        <JsonTreeNode value={{ name: { child: 1 } }} expandToken={0} expandTarget={true} />,
      )
      const keySpan = (textContent: string) =>
        screen.getByText((_, node) => node?.textContent === textContent)

      for (const text of ['"name":', '"child":']) {
        const span = keySpan(text)
        expect(span).toHaveClass('font-semibold')
        const quotes = span.querySelectorAll('[aria-hidden="true"]')
        expect(quotes).toHaveLength(2)
        quotes.forEach((quote) => expect(quote).toHaveClass('text-muted-foreground'))
        expect(span.textContent).toBe(text)
      }
    })
  })

  // ── Long values (a wrapped value must not centre the key against its own height) ──

  describe('row alignment', () => {
    it('draws every row at 19px, not 24px', () => {
      renderWithProviders(<JsonTreeNode value={{ id: 1, list: [] }} expandToken={0} expandTarget={true} />)
      const leaf = screen.getByText((_, el) => el?.textContent === '"id":').parentElement
      expect(leaf).toHaveClass('min-h-[19px]', '[contain-intrinsic-size:auto_19px]')
      expect(leaf).not.toHaveClass('min-h-6')
      expect(screen.getByRole('button', { name: 'Collapse response' })).toHaveClass('h-[19px]')
    })

    it('top-aligns the gutter, key and value of every row so a wrapping value keeps its key beside its first line', () => {
      renderWithProviders(<JsonTreeNode value={{ data: 'x '.repeat(5000), list: [{ a: 1 }] }} expandToken={0} expandTarget={true} />)
      const rows = [
        screen.getByText((_, el) => el?.textContent === '"data":').parentElement,
        screen.getByRole('button', { name: 'Collapse list' }).parentElement,
        screen.getByRole('button', { name: 'Collapse list[0]' }).parentElement,
      ]
      for (const row of rows) {
        expect(row).toHaveClass('items-start')
        expect(row).not.toHaveClass('items-center')
      }
    })
  })

  // ── defaultOpenDepth (U3) ──────────────────────────────────────────────────

  describe('defaultOpenDepth', () => {
    it('opens every level when defaultOpenDepth is Infinity', () => {
      renderWithProviders(<JsonTreeNode value={DEEP_VALUE} defaultOpenDepth={Infinity} />)
      expect(screen.getByText((_, el) => el?.textContent === '"deep":')).toBeInTheDocument()
      expect(screen.getByText('value')).toBeInTheDocument()
    })

    it('keeps deeper nodes collapsed with the default depth-2 limit', () => {
      renderWithProviders(<JsonTreeNode value={DEEP_VALUE} />)
      expect(screen.queryByText((_, el) => el?.textContent === '"deep":')).not.toBeInTheDocument()
    })

    it('lets Collapse all win over defaultOpenDepth', () => {
      renderWithProviders(<JsonTreeNode value={DEEP_VALUE} defaultOpenDepth={Infinity} expandToken={0} expandTarget={false} />)
      expect(screen.queryByText((_, el) => el?.textContent === '"a":')).not.toBeInTheDocument()
    })
  })
})
