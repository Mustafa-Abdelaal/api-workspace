import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { resetUIStore, useUIStore } from '@/lib/store'
import { VariableInput } from './VariableInput'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'

const SUGGESTIONS: VariableSuggestion[] = [
  { key: 'baseUrl',  value: 'https://api.example.com', scope: 'env' },
  { key: 'token',    value: 'Bearer abc',               scope: 'project' },
  { key: 'apiKey',   value: 'secret-key',               scope: 'global' },
  { key: 'override', value: 'session-val',              scope: 'session' },
]

// Stateful wrapper — required because VariableInput is a controlled component.
// Tests that pass vi.fn() as onChange would never update the value prop, preventing
// autocomplete state from advancing correctly.
function ControlledInput({
  initialValue = '',
  suggestions = SUGGESTIONS,
  onChangeSpy = vi.fn(),
  onKeyDown,
  chips,
  className,
}: {
  initialValue?: string
  suggestions?: VariableSuggestion[]
  onChangeSpy?: (v: string) => void
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void
  chips?: boolean
  className?: string
}) {
  const [value, setValue] = useState(initialValue)
  return (
    <VariableInput
      value={value}
      onChange={(v) => { setValue(v); onChangeSpy(v) }}
      suggestions={suggestions}
      onKeyDown={onKeyDown}
      placeholder="Enter URL"
      aria-label="Test input"
      chips={chips}
      className={className}
    />
  )
}

function renderInput(initialValue = '', onChangeSpy = vi.fn()) {
  return {
    onChangeSpy,
    ...renderWithProviders(<ControlledInput initialValue={initialValue} onChangeSpy={onChangeSpy} />),
  }
}

describe('VariableInput', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetUIStore()
  })

  // ── Rendering ──────────────────────────────────────────────────────────────

  it('renders an input with the given value', () => {
    renderInput('https://example.com')
    expect(screen.getByRole('textbox', { name: 'Test input' })).toHaveValue('https://example.com')
  })

  it('renders placeholder when value is empty', () => {
    renderInput('')
    expect(screen.getByPlaceholderText('Enter URL')).toBeInTheDocument()
  })

  // ── Autocomplete trigger ───────────────────────────────────────────────────

  it('shows autocomplete dropdown when user types {{', async () => {
    const user = userEvent.setup()
    renderInput('')
    const input = screen.getByRole('textbox', { name: 'Test input' })

    await user.type(input, '{{{{') // userEvent escaping: {{ → {, so {{{{ → {{

    expect(screen.getByRole('listbox', { name: 'Variable suggestions' })).toBeInTheDocument()
  })

  it('filters suggestions to match typed query after {{', async () => {
    const user = userEvent.setup()
    renderInput('')
    const input = screen.getByRole('textbox', { name: 'Test input' })

    await user.type(input, '{{{{base') // types {{base

    expect(screen.getByRole('listbox')).toBeInTheDocument()
    expect(screen.getByText('baseUrl')).toBeInTheDocument()
    expect(screen.queryByText('token')).not.toBeInTheDocument()
  })

  it('does not show dropdown when no {{ trigger is present', async () => {
    const user = userEvent.setup()
    renderInput('')
    const input = screen.getByRole('textbox', { name: 'Test input' })

    await user.type(input, 'https://example.com')

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('closes dropdown when Escape is pressed', async () => {
    const user = userEvent.setup()
    renderInput('')
    const input = screen.getByRole('textbox', { name: 'Test input' })

    await user.type(input, '{{{{')
    expect(screen.getByRole('listbox')).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  // ── Keyboard navigation ────────────────────────────────────────────────────

  it('moves highlight down on ArrowDown', async () => {
    const user = userEvent.setup()
    renderInput('')
    const input = screen.getByRole('textbox', { name: 'Test input' })

    await user.type(input, '{{{{')
    await user.keyboard('{ArrowDown}')

    const options = screen.getAllByRole('option')
    expect(options[1]).toHaveAttribute('aria-selected', 'true')
  })

  it('moves highlight up on ArrowUp', async () => {
    const user = userEvent.setup()
    renderInput('')
    const input = screen.getByRole('textbox', { name: 'Test input' })

    await user.type(input, '{{{{')
    await user.keyboard('{ArrowDown}')
    await user.keyboard('{ArrowDown}')
    await user.keyboard('{ArrowUp}')

    const options = screen.getAllByRole('option')
    expect(options[1]).toHaveAttribute('aria-selected', 'true')
  })

  it('does not go above index 0 on ArrowUp when already at first item', async () => {
    const user = userEvent.setup()
    renderInput('')
    const input = screen.getByRole('textbox', { name: 'Test input' })

    await user.type(input, '{{{{')
    await user.keyboard('{ArrowUp}')

    const options = screen.getAllByRole('option')
    expect(options[0]).toHaveAttribute('aria-selected', 'true')
  })

  // ── Variable insertion ─────────────────────────────────────────────────────

  it('inserts {{varName}} on Enter and closes dropdown', async () => {
    const user = userEvent.setup()
    const onChangeSpy = vi.fn()
    renderInput('', onChangeSpy)
    const input = screen.getByRole('textbox', { name: 'Test input' })

    await user.type(input, '{{{{')
    await user.keyboard('{Enter}')

    // First visible option is 'override' (session scope, first in SCOPE_ORDER)
    expect(onChangeSpy).toHaveBeenLastCalledWith(expect.stringMatching(/\{\{[a-zA-Z]+}}/))
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('inserts the highlighted variable — moves to second item first', async () => {
    const user = userEvent.setup()
    const onChangeSpy = vi.fn()
    renderInput('', onChangeSpy)
    const input = screen.getByRole('textbox', { name: 'Test input' })

    await user.type(input, '{{{{base') // open dropdown filtered to baseUrl
    await user.keyboard('{Enter}')

    // Only one match: baseUrl
    expect(onChangeSpy).toHaveBeenLastCalledWith('{{baseUrl}}')
  })

  // ── Group headers ──────────────────────────────────────────────────────────

  it('renders scope group headers in the dropdown', async () => {
    const user = userEvent.setup()
    renderInput('')
    const input = screen.getByRole('textbox', { name: 'Test input' })

    await user.type(input, '{{{{')

    expect(screen.getByText('Session')).toBeInTheDocument()
    expect(screen.getByText('Environment')).toBeInTheDocument()
    expect(screen.getByText('Project')).toBeInTheDocument()
    expect(screen.getByText('Global')).toBeInTheDocument()
  })

  it('shows only matching scope headers when query filters results', async () => {
    const user = userEvent.setup()
    renderInput('')
    const input = screen.getByRole('textbox', { name: 'Test input' })

    await user.type(input, '{{{{api') // only 'apiKey' matches (global scope)

    expect(screen.queryByText('Environment')).not.toBeInTheDocument()
    expect(screen.queryByText('Project')).not.toBeInTheDocument()
    expect(screen.getByText('Global')).toBeInTheDocument()
  })

  // ── Empty suggestions ──────────────────────────────────────────────────────

  it('shows an empty-state hint instead of a blank dropdown when suggestions array is empty', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <ControlledInput suggestions={[]} />,
    )
    const input = screen.getByRole('textbox', { name: 'Test input' })

    await user.type(input, '{{{{')

    expect(screen.getByRole('listbox')).toBeInTheDocument()
    expect(screen.queryByRole('option')).not.toBeInTheDocument()
    expect(screen.getByText(/No variables defined yet/)).toBeInTheDocument()
  })

  // ── Dropdown closes on outside click ──────────────────────────────────────

  it('closes dropdown when clicking outside the input', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <div>
        <ControlledInput />
        <button>Outside</button>
      </div>,
    )
    const input = screen.getByRole('textbox', { name: 'Test input' })

    await user.type(input, '{{{{')
    expect(screen.getByRole('listbox')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Outside' }))
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  // ── onKeyDown passthrough ──────────────────────────────────────────────────

  it('forwards onKeyDown when the autocomplete dropdown is not open', async () => {
    const onKeyDown = vi.fn()
    const user = userEvent.setup()
    renderWithProviders(<ControlledInput onKeyDown={onKeyDown} />)
    const input = screen.getByRole('textbox', { name: 'Test input' })

    await user.type(input, 'x{Enter}')

    expect(onKeyDown).toHaveBeenCalled()
    expect(onKeyDown.mock.calls.at(-1)?.[0]).toMatchObject({ key: 'Enter' })
  })

  it('does not forward Enter to onKeyDown when it is consumed to select a suggestion', async () => {
    const onKeyDown = vi.fn()
    const user = userEvent.setup()
    renderWithProviders(<ControlledInput onKeyDown={onKeyDown} />)
    const input = screen.getByRole('textbox', { name: 'Test input' })

    await user.type(input, '{{{{base')
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    onKeyDown.mockClear()

    await user.keyboard('{Enter}')

    expect(onKeyDown).not.toHaveBeenCalled()
    expect(input).toHaveValue('{{baseUrl}}')
  })

  // ── Chip mode (opt-in) ───────────────────────────────────────────────────────

  describe('chips mode', () => {
    it('does not render chip spans by default (chips prop omitted)', () => {
      renderWithProviders(<ControlledInput initialValue="{{baseUrl}}/users" />)
      expect(screen.queryByText('{{baseUrl}}')).not.toBeInTheDocument()
    })

    it('renders a chip for each {{var}} token while unfocused when chips is enabled', () => {
      renderWithProviders(<ControlledInput initialValue="{{baseUrl}}/users" chips />)
      expect(screen.getByText('{{baseUrl}}')).toBeInTheDocument()
      // The underlying input keeps the real value even though it's visually hidden.
      expect(screen.getByRole('textbox', { name: 'Test input' })).toHaveValue('{{baseUrl}}/users')
    })

    it('keeps chip formatting live while focused, not just after blur', async () => {
      const user = userEvent.setup()
      renderWithProviders(<ControlledInput initialValue="{{baseUrl}}/users" chips />)
      expect(screen.getByText('{{baseUrl}}')).toBeInTheDocument()

      await user.click(screen.getByRole('textbox', { name: 'Test input' }))
      expect(screen.getByText('{{baseUrl}}')).toBeInTheDocument()
    })

    it('shows the resolved value in a hover tooltip for a known variable', async () => {
      const user = userEvent.setup()
      renderWithProviders(<ControlledInput initialValue="{{baseUrl}}" chips />)
      await user.hover(screen.getByText('{{baseUrl}}'))
      expect(await screen.findByText('baseUrl = https://api.example.com')).toBeInTheDocument()
    })

    it('marks an unresolvable variable in red and offers a session override input', async () => {
      const user = userEvent.setup()
      renderWithProviders(<ControlledInput initialValue="{{missingVar}}" chips />)
      const chip = screen.getByText('{{missingVar}}')
      await user.hover(chip)
      const overrideInput = await screen.findByLabelText('Session override for missingVar')
      expect(overrideInput).toBeInTheDocument()

      await user.type(overrideInput, 'local-value')
      await user.hover(chip)
      expect(await screen.findByText('missingVar = local-value')).toBeInTheDocument()
    })

    it('shows a workflow-local variable as resolved, with its value or where it comes from, and no session override (WF-06)', async () => {
      const user = userEvent.setup()
      useUIStore.setState({ sessionOverrides: { orderId: 'session-val' } })
      renderWithProviders(
        <ControlledInput
          initialValue="{{authToken}}/{{orderId}}"
          chips
          suggestions={[
            { key: 'authToken', value: '', scope: 'workflow' },
            { key: 'orderId', value: 'o-1', scope: 'workflow' },
          ]}
        />,
      )
      const pending = screen.getByText('{{authToken}}')
      expect(pending).toHaveClass('text-emerald-600')
      await user.hover(pending)
      expect(await screen.findByText('authToken is set by an earlier step of this workflow')).toBeInTheDocument()
      expect(screen.queryByLabelText('Session override for authToken')).not.toBeInTheDocument()
      await user.unhover(pending)

      await user.hover(screen.getByText('{{orderId}}'))
      expect(await screen.findByText('orderId = o-1')).toBeInTheDocument()
    })

    it('keeps the real input text hidden even when a caller className sets a text color', () => {
      // HeadersEditor.tsx passed `text-foreground` alongside `chips` — tailwind-merge let
      // it win over the chip overlay's `text-transparent`, doubling up the raw value in
      // white behind the colored chip span (2026-08-31 bug report).
      renderWithProviders(
        <ControlledInput initialValue="{{baseUrl}}/users" chips className="text-foreground" />,
      )
      expect(screen.getByRole('textbox', { name: 'Test input' })).toHaveClass('text-transparent')
    })
  })
})
