import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { resetUIStore } from '@/lib/store'
import { useAuthStore } from '@/lib/authStore'
import { mockToken, mockUser, mockGlobalVariables } from '@/test/handlers'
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
    await user.click(screen.getByRole('button', { name: 'Expand response' }))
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

  it('keeps the leaf actions at the standard 24px hit target', () => {
    renderWithProviders(
      <JsonTreeNode value={{ id: 42 }} expandToken={0} expandTarget={true} />,
    )
    for (const name of ['Copy value', 'Copy JSON path', 'Use as variable']) {
      const button = screen.getByRole('button', { name })
      expect(button).toHaveClass('w-6', 'h-6')
      expect(button).not.toHaveClass('w-4')
    }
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
      useAuthStore.setState({ token: mockToken, user: mockUser })
    })

    it('saves a leaf value as a global variable, defaulting the key from the path', async () => {
      const user = userEvent.setup()
      renderWithProviders(
        <JsonTreeNode value={{ data: { token: 'abc123' } }} expandToken={0} expandTarget={true} />,
      )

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
      expect(container).toBeEmptyDOMElement()
    })
  })

  // ── View in contract (2026-08-20 UX audit §19/§20 "closes the last open edge of
  //    the Run↔Contract loop") ─────────────────────────────────────────────────

  describe('View in contract', () => {
    it('renders the action on a leaf whose key matches a resource field name', () => {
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
      await user.click(screen.getByRole('button', { name: 'View in contract' }))
      expect(onNavigateToContractField).toHaveBeenCalledWith('res_1', 'uptime')
    })

    it('omits the action when the leaf key is not a known resource field', () => {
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
      expect(screen.queryByRole('button', { name: 'View in contract' })).not.toBeInTheDocument()
    })

    it('omits the action when no resourceId is given', () => {
      renderWithProviders(
        <JsonTreeNode
          value={{ uptime: 5 }}
          expandToken={0}
          expandTarget={true}
          resourceFieldNames={new Set(['uptime'])}
          onNavigateToContractField={vi.fn()}
        />,
      )
      expect(screen.queryByRole('button', { name: 'View in contract' })).not.toBeInTheDocument()
    })

    it('matches a field on an array-of-objects list response, up to the depth cap', () => {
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
        expect(el).toHaveClass('ml-3', 'pl-1', 'border-l', 'border-border')
      }
      expect(document.querySelector('.pl-8, .pl-12')).toBeNull()

      // a leaf row's first child is the blank gutter span
      expect(cRow.firstElementChild).toHaveAttribute('aria-hidden', 'true')
      expect(cRow.firstElementChild).toHaveClass('w-6', 'h-6')
      // a container row's first child is its fold button
      expect(aRow.firstElementChild?.tagName).toBe('BUTTON')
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
