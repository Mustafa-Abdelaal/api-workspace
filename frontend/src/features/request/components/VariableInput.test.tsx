import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { resetUIStore, useUIStore } from '@/lib/store'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockVariableOverrides, setMockVariableOverrides } from '@/test/handlers'
import { VariableInput } from './VariableInput'
import { VariableOverrideProjectContext } from './variableOverrideProject'
import { BASE_URL_VARIABLE_HINT } from './variableChips'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'

const SUGGESTIONS: VariableSuggestion[] = [
  { key: 'baseUrl',  value: 'https://api.example.com', scope: 'env' },
  { key: 'token',    value: 'Bearer abc',               scope: 'project' },
  { key: 'apiKey',   value: 'secret-key',               scope: 'global' },
  { key: 'override', value: 'session-val',              scope: 'session' },
]

const SWITCHED: VariableSuggestion[] = [
  { key: 'pin',      value: '482913',    scope: 'global', secret: true },
  { key: 'authorId', value: 'author-77', scope: 'global', secret: false },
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
  baseUrlHint,
}: {
  baseUrlHint?: boolean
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
      baseUrlHint={baseUrlHint}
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
    expect(screen.getByRole('combobox', { name: 'Test input' })).toHaveValue('https://example.com')
  })

  it('renders placeholder when value is empty', () => {
    renderInput('')
    expect(screen.getByPlaceholderText('Enter URL')).toBeInTheDocument()
  })

  // ── Autocomplete trigger ───────────────────────────────────────────────────

  it('shows autocomplete dropdown when user types {{', async () => {
    const user = userEvent.setup()
    renderInput('')
    const input = screen.getByRole('combobox', { name: 'Test input' })

    await user.type(input, '{{{{') // userEvent escaping: {{ → {, so {{{{ → {{

    expect(screen.getByRole('listbox', { name: 'Variable suggestions' })).toBeInTheDocument()
  })

  it('follows the Secret switch over the name in the suggestions (VAR-SECRET-FLAG)', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ControlledInput suggestions={SWITCHED} />)
    await user.type(screen.getByRole('combobox', { name: 'Test input' }), '{{{{')

    expect(screen.getByRole('option', { name: /pin/ })).toHaveTextContent('pin••••••••')
    expect(screen.queryByText('482913')).not.toBeInTheDocument()
    expect(screen.getByText('author-77')).toBeInTheDocument()
  })

  it('masks the value of a secret-like variable in the suggestions (UX-variable-chip-secret-shown)', async () => {
    const user = userEvent.setup()
    renderInput('')
    await user.type(screen.getByRole('combobox', { name: 'Test input' }), '{{{{')

    expect(screen.getByRole('option', { name: /apiKey/ })).toHaveTextContent('apiKey••••••••')
    expect(screen.queryByText('secret-key')).not.toBeInTheDocument()
    expect(screen.getByText('https://api.example.com')).toBeInTheDocument()
  })

  it('filters suggestions to match typed query after {{', async () => {
    const user = userEvent.setup()
    renderInput('')
    const input = screen.getByRole('combobox', { name: 'Test input' })

    await user.type(input, '{{{{base') // types {{base

    expect(screen.getByRole('listbox')).toBeInTheDocument()
    expect(screen.getByText('baseUrl')).toBeInTheDocument()
    expect(screen.queryByText('token')).not.toBeInTheDocument()
  })

  it('does not show dropdown when no {{ trigger is present', async () => {
    const user = userEvent.setup()
    renderInput('')
    const input = screen.getByRole('combobox', { name: 'Test input' })

    await user.type(input, 'https://example.com')

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('closes dropdown when Escape is pressed', async () => {
    const user = userEvent.setup()
    renderInput('')
    const input = screen.getByRole('combobox', { name: 'Test input' })

    await user.type(input, '{{{{')
    expect(screen.getByRole('listbox')).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  // ── Keyboard navigation ────────────────────────────────────────────────────

  it('moves highlight down on ArrowDown', async () => {
    const user = userEvent.setup()
    renderInput('')
    const input = screen.getByRole('combobox', { name: 'Test input' })

    await user.type(input, '{{{{')
    await user.keyboard('{ArrowDown}')

    const options = screen.getAllByRole('option')
    expect(options[1]).toHaveAttribute('aria-selected', 'true')
  })

  it('moves highlight up on ArrowUp', async () => {
    const user = userEvent.setup()
    renderInput('')
    const input = screen.getByRole('combobox', { name: 'Test input' })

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
    const input = screen.getByRole('combobox', { name: 'Test input' })

    await user.type(input, '{{{{')
    await user.keyboard('{ArrowUp}')

    const options = screen.getAllByRole('option')
    expect(options[0]).toHaveAttribute('aria-selected', 'true')
  })

  it('is a combobox that points at its listbox and the highlighted option (A11Y-06)', async () => {
    const user = userEvent.setup()
    renderInput('')
    const input = screen.getByRole('combobox', { name: 'Test input' })
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(input).not.toHaveAttribute('aria-controls')
    expect(input).not.toHaveAttribute('aria-activedescendant')

    await user.type(input, '{{{{')
    const listbox = screen.getByRole('listbox', { name: 'Variable suggestions' })
    expect(input).toHaveAttribute('aria-expanded', 'true')
    expect(input).toHaveAttribute('aria-controls', listbox.id)
    const options = screen.getAllByRole('option')
    expect(input).toHaveAttribute('aria-activedescendant', options[0].id)

    await user.keyboard('{ArrowDown}')
    expect(input).toHaveAttribute('aria-activedescendant', options[1].id)
    expect(screen.getByRole('group', { name: 'Session' })).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(input).not.toHaveAttribute('aria-activedescendant')
  })

  // ── Variable insertion ─────────────────────────────────────────────────────

  it('inserts {{varName}} on Enter and closes dropdown', async () => {
    const user = userEvent.setup()
    const onChangeSpy = vi.fn()
    renderInput('', onChangeSpy)
    const input = screen.getByRole('combobox', { name: 'Test input' })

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
    const input = screen.getByRole('combobox', { name: 'Test input' })

    await user.type(input, '{{{{base') // open dropdown filtered to baseUrl
    await user.keyboard('{Enter}')

    // Only one match: baseUrl
    expect(onChangeSpy).toHaveBeenLastCalledWith('{{baseUrl}}')
  })

  // ── Group headers ──────────────────────────────────────────────────────────

  it('renders scope group headers in the dropdown', async () => {
    const user = userEvent.setup()
    renderInput('')
    const input = screen.getByRole('combobox', { name: 'Test input' })

    await user.type(input, '{{{{')

    expect(screen.getByText('Session')).toBeInTheDocument()
    expect(screen.getByText('Environment')).toBeInTheDocument()
    expect(screen.getByText('Project')).toBeInTheDocument()
    expect(screen.getByText('Global')).toBeInTheDocument()
  })

  it('shows only matching scope headers when query filters results', async () => {
    const user = userEvent.setup()
    renderInput('')
    const input = screen.getByRole('combobox', { name: 'Test input' })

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
    const input = screen.getByRole('combobox', { name: 'Test input' })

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
    const input = screen.getByRole('combobox', { name: 'Test input' })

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
    const input = screen.getByRole('combobox', { name: 'Test input' })

    await user.type(input, 'x{Enter}')

    expect(onKeyDown).toHaveBeenCalled()
    expect(onKeyDown.mock.calls.at(-1)?.[0]).toMatchObject({ key: 'Enter' })
  })

  it('does not forward Enter to onKeyDown when it is consumed to select a suggestion', async () => {
    const onKeyDown = vi.fn()
    const user = userEvent.setup()
    renderWithProviders(<ControlledInput onKeyDown={onKeyDown} />)
    const input = screen.getByRole('combobox', { name: 'Test input' })

    await user.type(input, '{{{{base')
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    onKeyDown.mockClear()

    await user.keyboard('{Enter}')

    expect(onKeyDown).not.toHaveBeenCalled()
    expect(input).toHaveValue('{{baseUrl}}')
  })

  it('closes the empty-variables hint on Enter without forwarding it', async () => {
    const onKeyDown = vi.fn()
    const user = userEvent.setup()
    renderWithProviders(<ControlledInput suggestions={[]} onKeyDown={onKeyDown} />)
    const input = screen.getByRole('combobox', { name: 'Test input' })

    await user.type(input, '{{{{')
    expect(screen.getByText(/No variables defined yet/)).toBeInTheDocument()
    onKeyDown.mockClear()

    await user.keyboard('{Enter}')

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(onKeyDown).not.toHaveBeenCalled()
    expect(input).toHaveValue('{{')

    await user.keyboard('{Enter}')

    expect(onKeyDown).toHaveBeenCalledOnce()
    expect(onKeyDown.mock.calls[0][0]).toMatchObject({ key: 'Enter' })
  })

  it('closes the no-match hint on Enter without forwarding it', async () => {
    const onKeyDown = vi.fn()
    const user = userEvent.setup()
    renderWithProviders(<ControlledInput onKeyDown={onKeyDown} />)
    const input = screen.getByRole('combobox', { name: 'Test input' })

    await user.type(input, '{{{{zzzz')
    expect(screen.getByText(/No variables match "zzzz"/)).toBeInTheDocument()
    onKeyDown.mockClear()

    await user.keyboard('{Enter}')

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(onKeyDown).not.toHaveBeenCalled()
    expect(input).toHaveValue('{{zzzz')

    await user.keyboard('{Enter}')

    expect(onKeyDown).toHaveBeenCalledOnce()
    expect(onKeyDown.mock.calls[0][0]).toMatchObject({ key: 'Enter' })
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
      expect(screen.getByRole('combobox', { name: 'Test input' })).toHaveValue('{{baseUrl}}/users')
    })

    it('keeps chip formatting live while focused, not just after blur', async () => {
      const user = userEvent.setup()
      renderWithProviders(<ControlledInput initialValue="{{baseUrl}}/users" chips />)
      expect(screen.getByText('{{baseUrl}}')).toBeInTheDocument()

      await user.click(screen.getByRole('combobox', { name: 'Test input' }))
      expect(screen.getByText('{{baseUrl}}')).toBeInTheDocument()
    })

    it('shows the resolved value in a hover tooltip for a known variable', async () => {
      const user = userEvent.setup()
      renderWithProviders(<ControlledInput initialValue="{{baseUrl}}" chips />)
      await user.hover(screen.getByText('{{baseUrl}}'))
      expect(await screen.findByText('baseUrl = https://api.example.com')).toBeInTheDocument()
    })

    it('still says where to add a variable when the built-ins are the only suggestions', async () => {
      const user = userEvent.setup()
      const builtin: VariableSuggestion[] = [{ key: '$guid', value: 'random UUID', scope: 'builtin', secret: false }]
      renderWithProviders(<ControlledInput suggestions={builtin} />)
      await user.type(screen.getByRole('combobox'), '{{{{')
      expect(screen.getByText(/No variables defined yet/)).toBeInTheDocument()
      expect(screen.getByRole('group', { name: 'Built-in' })).toBeInTheDocument()
      expect(screen.getByRole('option', { name: /\$guid/ })).toBeInTheDocument()
    })

    it('shows a built-in chip green with its hint and no value field of its own', async () => {
      const user = userEvent.setup()
      const builtin: VariableSuggestion[] = [{ key: '$guid', value: 'random UUID', scope: 'builtin', secret: false }]
      renderWithProviders(<ControlledInput initialValue="{{$guid}}" suggestions={builtin} chips />)
      const chip = screen.getByText('{{$guid}}')
      expect(chip.className).toContain('text-green-800')
      expect(chip.className).not.toContain('amber')
      await user.hover(chip)
      expect(await screen.findByText('$guid = random UUID')).toBeInTheDocument()
      expect(screen.queryByPlaceholderText('Session override…')).not.toBeInTheDocument()
      expect(screen.queryByLabelText(/Your value for \$guid/)).not.toBeInTheDocument()
      expect(screen.queryByLabelText(/Session override for \$guid/)).not.toBeInTheDocument()
    })

    it('keeps a built-in chip green even when an empty variable of the same name exists', () => {
      const shadow: VariableSuggestion[] = [{ key: '$timestamp', value: '', scope: 'project' }]
      renderWithProviders(<ControlledInput initialValue="{{$timestamp}}" suggestions={shadow} chips />)
      expect(screen.getByText('{{$timestamp}}').className).toContain('text-green-800')
    })

    it('masks a value in the hover tooltip from its Secret switch, not its name (VAR-SECRET-FLAG)', async () => {
      const user = userEvent.setup()
      renderWithProviders(<ControlledInput initialValue="{{pin}} {{authorId}}" suggestions={SWITCHED} chips />)
      await user.hover(screen.getByText('{{pin}}'))
      expect(await screen.findByText('pin = ••••••')).toBeInTheDocument()
      expect(screen.queryByText('pin = 482913')).not.toBeInTheDocument()
    })

    it('shows a value switched to not secret in the hover tooltip although its name looks like a credential (VAR-SECRET-FLAG)', async () => {
      const user = userEvent.setup()
      renderWithProviders(<ControlledInput initialValue="{{authorId}}" suggestions={SWITCHED} chips />)
      await user.hover(screen.getByText('{{authorId}}'))
      expect(await screen.findByText('authorId = author-77')).toBeInTheDocument()
    })

    it('masks a secret-like value in the hover tooltip until the user reveals it (UX-variable-chip-secret-shown)', async () => {
      const user = userEvent.setup()
      renderWithProviders(<ControlledInput initialValue="{{apiKey}}" chips />)
      await user.hover(screen.getByText('{{apiKey}}'))

      expect(await screen.findByText('apiKey = ••••••••••')).toBeInTheDocument()
      expect(screen.queryByText('apiKey = secret-key')).not.toBeInTheDocument()
      expect(screen.getByLabelText('Session override for apiKey')).toHaveAttribute('type', 'password')

      await user.click(screen.getByRole('button', { name: 'Show the value of apiKey' }))
      expect(screen.getByText('apiKey = secret-key')).toBeInTheDocument()
      expect(screen.getByLabelText('Session override for apiKey')).toHaveAttribute('type', 'text')

      await user.click(screen.getByRole('button', { name: 'Hide the value of apiKey' }))
      expect(screen.getByText('apiKey = ••••••••••')).toBeInTheDocument()
    })

    it('masks the value again once the popover closes', async () => {
      const user = userEvent.setup()
      renderWithProviders(<ControlledInput initialValue="{{apiKey}}" chips />)
      const chip = screen.getByText('{{apiKey}}')
      await user.hover(chip)
      await user.click(await screen.findByRole('button', { name: 'Show the value of apiKey' }))
      expect(screen.getByText('apiKey = secret-key')).toBeInTheDocument()

      await user.unhover(chip)
      await waitFor(() => expect(screen.queryByText('apiKey = secret-key')).not.toBeInTheDocument())
      await user.hover(chip)
      expect(await screen.findByText('apiKey = ••••••••••')).toBeInTheDocument()
    })

    it('closes when keyboard focus leaves the reveal button', async () => {
      const user = userEvent.setup()
      renderWithProviders(
        <>
          <ControlledInput initialValue="{{apiKey}}" chips />
          <button type="button">Elsewhere</button>
        </>,
      )
      await user.hover(screen.getByText('{{apiKey}}'))
      const eye = await screen.findByRole('button', { name: 'Show the value of apiKey' })
      eye.focus()
      await user.keyboard('{Enter}')
      expect(screen.getByText('apiKey = secret-key')).toBeInTheDocument()

      screen.getByRole('button', { name: 'Elsewhere' }).focus()
      await waitFor(() => expect(screen.queryByText('apiKey = secret-key')).not.toBeInTheDocument())
    })

    it('offers no reveal toggle for a variable whose name is not secret-like', async () => {
      const user = userEvent.setup()
      renderWithProviders(<ControlledInput initialValue="{{baseUrl}}" chips />)
      await user.hover(screen.getByText('{{baseUrl}}'))
      await screen.findByText('baseUrl = https://api.example.com')
      expect(screen.queryByRole('button', { name: /value of baseUrl/ })).not.toBeInTheDocument()
      expect(screen.getByLabelText('Session override for baseUrl')).toHaveAttribute('type', 'text')
    })

    it('marks an unresolvable variable in red and, with no project, offers a session override input', async () => {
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

    it('marks a defined but empty variable in amber and says where it has no value (UX-variable-empty-resolves-green)', async () => {
      const user = userEvent.setup()
      renderWithProviders(
        <ControlledInput
          initialValue="/api/{{apiVersion}}/{{baseUrl}}"
          chips
          suggestions={[...SUGGESTIONS, { key: 'apiVersion', value: '', scope: 'project' }]}
        />,
      )
      const empty = screen.getByText('{{apiVersion}}')
      expect(empty).toHaveClass('text-amber-800')
      expect(screen.getByText('{{baseUrl}}')).toHaveClass('text-green-800')
      await user.hover(empty)
      expect(await screen.findByText("apiVersion has no value in the project's variables")).toBeInTheDocument()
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
      expect(pending).toHaveClass('text-green-800')
      await user.hover(pending)
      expect(await screen.findByText('authToken is set by an earlier step of this workflow')).toBeInTheDocument()
      expect(screen.queryByLabelText('Session override for authToken')).not.toBeInTheDocument()
      await user.unhover(pending)

      await user.hover(screen.getByText('{{orderId}}'))
      expect(await screen.findByText('orderId = o-1')).toBeInTheDocument()
    })

    it('turns a workflow-local chip amber until the step that sets it has produced a value (UX-workflow-dryrun-chain)', async () => {
      const user = userEvent.setup()
      renderWithProviders(
        <ControlledInput
          initialValue="{{authToken}}/{{orderId}}"
          chips
          suggestions={[
            { key: 'authToken', value: '', scope: 'workflow', pendingStep: 2 },
            { key: 'orderId', value: 'o-1', scope: 'workflow' },
          ]}
        />,
      )
      const pending = screen.getByText('{{authToken}}')
      expect(pending).toHaveClass('text-amber-800')
      expect(screen.getByText('{{orderId}}')).toHaveClass('text-green-800')
      await user.hover(pending)
      expect(await screen.findByText('Set by step 2 — no value yet')).toBeInTheDocument()
    })

    it('keeps the real input text hidden even when a caller className sets a text color', () => {
      // HeadersEditor.tsx passed `text-foreground` alongside `chips` — tailwind-merge let
      // it win over the chip overlay's `text-transparent`, doubling up the raw value in
      // white behind the colored chip span (2026-08-31 bug report).
      renderWithProviders(
        <ControlledInput initialValue="{{baseUrl}}/users" chips className="text-foreground" />,
      )
      expect(screen.getByRole('combobox', { name: 'Test input' })).toHaveClass('text-transparent')
    })

    it('explains an unresolved baseUrl chip in a request URL, but not in other fields', async () => {
      const user = userEvent.setup()
      useUIStore.setState({ activeEnvironmentId: 'env-1' })
      const { unmount: unmount1 } = renderWithProviders(<ControlledInput initialValue="{{baseUrl}}/users" chips baseUrlHint suggestions={[]} />)
      await user.hover(screen.getByText('{{baseUrl}}'))
      expect(await screen.findByText(BASE_URL_VARIABLE_HINT)).toBeInTheDocument()
      unmount1()

      // The Project Settings Base URL field (no hint flag): `{{baseUrl}}` is a supported template there.
      const { unmount: unmountField } = renderWithProviders(<ControlledInput initialValue="https://{{baseUrl}}/api" chips suggestions={[]} />)
      const userField = userEvent.setup()
      await userField.hover(screen.getByText('{{baseUrl}}'))
      expect(await screen.findByText('baseUrl is not defined in the active environment')).toBeInTheDocument()
      expect(screen.queryByText(BASE_URL_VARIABLE_HINT)).not.toBeInTheDocument()
      unmountField()

      // A different unresolved key keeps its original "not defined" wording.
      const { unmount } = renderWithProviders(<ControlledInput initialValue="{{other}}/users" chips baseUrlHint suggestions={[]} />)
      const user2 = userEvent.setup()
      await user2.hover(screen.getByText('{{other}}'))
      expect(await screen.findByText('other is not defined in the active environment')).toBeInTheDocument()
      unmount()
    })
  })

  // ── VAR-01: the hover field saves the user's persisted override ─────────────
  describe('personal override shortcut', () => {
    const API = 'http://localhost:8000/api'

    beforeEach(() => {
      useAuthStore.setState({ token: 'valid-token', user: mockUser })
      server.use(
        http.get(`${API}/projects/proj-1/environments`, () =>
          HttpResponse.json({
            data: [{ id: 'env-1', project_id: 'proj-1', name: 'Staging', is_active: true, created_at: '', updated_at: '' }],
          }),
        ),
      )
      useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })
    })

    async function openOverrideField(varKey: string) {
      const user = userEvent.setup()
      renderWithProviders(<ControlledInput initialValue={`{{${varKey}}}`} chips />)
      await user.hover(screen.getByText(`{{${varKey}}}`))
      await screen.findByRole('button', { name: 'Staging' })
      return user
    }

    it('saves an override for the active environment by default', async () => {
      const user = await openOverrideField('password')
      expect(screen.getByRole('button', { name: 'Staging' })).toHaveAttribute('aria-pressed', 'true')

      await user.type(screen.getByLabelText('Your value for password in Staging'), 'staging-pass{Enter}')

      await waitFor(() =>
        expect(mockVariableOverrides.map(({ key, value, environment_id }) => ({ key, value, environment_id }))).toEqual([
          { key: 'password', value: 'staging-pass', environment_id: 'env-1' },
        ]),
      )
      expect(useUIStore.getState().sessionOverrides).toEqual({})
    })

    it('reveals a half-typed secret without saving it, even before the variable has a value', async () => {
      const user = await openOverrideField('password')
      const field = screen.getByLabelText('Your value for password in Staging')
      expect(field).toHaveAttribute('type', 'password')

      await user.type(field, 'half')
      await user.click(screen.getByRole('button', { name: 'Show the value of password' }))

      expect(field).toHaveAttribute('type', 'text')
      expect(field).toHaveFocus()
      expect(field).toHaveValue('half')
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(mockVariableOverrides).toEqual([])
    })

    it('saves an all-environments override when the user picks All environments', async () => {
      const user = await openOverrideField('password')

      await user.click(screen.getByRole('button', { name: 'All environments' }))
      await user.type(screen.getByLabelText('Your value for password in all environments'), 'my-pass{Enter}')

      await waitFor(() =>
        expect(mockVariableOverrides.map(({ key, value, environment_id }) => ({ key, value, environment_id }))).toEqual([
          { key: 'password', value: 'my-pass', environment_id: null },
        ]),
      )
    })

    it("saves to the surrounding surface's project, not the sidebar's selection", async () => {
      useUIStore.setState({ selectedProjectId: 'proj-other' })
      const user = userEvent.setup()
      renderWithProviders(
        <VariableOverrideProjectContext.Provider value="proj-1">
          <ControlledInput initialValue="{{password}}" chips />
        </VariableOverrideProjectContext.Provider>,
      )
      await user.hover(screen.getByText('{{password}}'))
      await user.type(await screen.findByLabelText('Your value for password in Staging'), 'mine{Enter}')

      await waitFor(() =>
        expect(mockVariableOverrides.map(({ project_id, environment_id }) => ({ project_id, environment_id }))).toEqual([
          { project_id: 'proj-1', environment_id: 'env-1' },
        ]),
      )
    })

    it('saves when focus leaves the popover', async () => {
      const user = await openOverrideField('password')
      await user.type(screen.getByLabelText('Your value for password in Staging'), 'typed-then-left')
      // Focus moves to another field (jsdom's hasFocus() is false while only <body> is focused).
      await user.click(screen.getByRole('combobox', { name: 'Test input' }))

      await waitFor(() =>
        expect(mockVariableOverrides.map(({ value, environment_id }) => ({ value, environment_id }))).toEqual([
          { value: 'typed-then-left', environment_id: 'env-1' },
        ]),
      )
    })

    it('Escape cancels without saving', async () => {
      const user = await openOverrideField('password')
      await user.type(screen.getByLabelText('Your value for password in Staging'), 'never-saved{Escape}')

      expect(screen.queryByLabelText('Your value for password in Staging')).not.toBeInTheDocument()
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(mockVariableOverrides).toEqual([])
    })

    it('emptying the field deletes that override', async () => {
      setMockVariableOverrides('proj-1', [{ key: 'password', value: 'staging-pass', environment_id: 'env-1' }])
      const user = await openOverrideField('password')
      await user.clear(await screen.findByDisplayValue('staging-pass'))
      await user.keyboard('{Enter}')

      await waitFor(() => expect(mockVariableOverrides).toEqual([]))
    })

    it('switching the target drops an unsaved edit instead of applying it to the other row', async () => {
      setMockVariableOverrides('proj-1', [
        { key: 'password', value: 'everywhere-pass' },
        { key: 'password', value: 'staging-pass', environment_id: 'env-1' },
      ])
      const user = await openOverrideField('password')
      await user.clear(await screen.findByDisplayValue('staging-pass'))
      await user.click(screen.getByRole('button', { name: 'All environments' }))

      expect(screen.getByLabelText('Your value for password in all environments')).toHaveValue('everywhere-pass')
      // Focus moves to another field (jsdom's hasFocus() is false while only <body> is focused).
      await user.click(screen.getByRole('combobox', { name: 'Test input' }))
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(mockVariableOverrides.map(({ value }) => value)).toEqual(['everywhere-pass', 'staging-pass'])
    })

    it("shows and removes the saved override for the chosen environment", async () => {
      setMockVariableOverrides('proj-1', [
        { key: 'password', value: 'everywhere-pass' },
        { key: 'password', value: 'staging-pass', environment_id: 'env-1' },
      ])
      const user = await openOverrideField('password')

      const field = await screen.findByDisplayValue('staging-pass')
      expect(field).toHaveAccessibleName('Your value for password in Staging')
      await user.click(screen.getByRole('button', { name: 'Remove your value for password in Staging' }))

      await waitFor(() =>
        expect(mockVariableOverrides.map(({ value, environment_id }) => ({ value, environment_id }))).toEqual([
          { value: 'everywhere-pass', environment_id: null },
        ]),
      )
    })
  })
})
