import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, act, waitFor, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useUIStore, resetUIStore } from '@/lib/store'
import { useAuthStore } from '@/lib/authStore'
import { playEffect } from '@/lib/sakuga'
import { resetExecutionStore, useExecutionStore } from '@/stores/executionStore'
import { mockToken, mockUser, setMockGlobalVariables } from '@/test/handlers'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { URLBar } from './URLBar'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()) }))

const API = 'http://localhost:8000/api'
const PROJECT_ID = '01JRTEST000000PROJ0000001'
const TAB_ID = 'url-bar-test-tab'

function seedDraft(url = 'https://api.example.com/test') {
  useUIStore.setState({
    requestDrafts: {
      [TAB_ID]: { method: 'GET', url, headers: [], body: '' },
    },
  })
}

function renderBar(isLoading = false, onSend = vi.fn()) {
  return { onSend, ...renderWithProviders(<URLBar tabId={TAB_ID} onSend={onSend} isLoading={isLoading} />) }
}

describe('URLBar', () => {
  beforeEach(() => {
    resetUIStore()
  })

  // ── Display ────────────────────────────────────────────────────────────────

  it('shows the draft URL in the input', () => {
    seedDraft('https://my-api.io/items')
    renderBar()
    expect(screen.getByRole('combobox', { name: 'Request URL' })).toHaveValue('https://my-api.io/items')
  })

  it('shows an empty input when no draft exists', () => {
    // No draft seeded
    renderBar()
    expect(screen.getByRole('combobox', { name: 'Request URL' })).toHaveValue('')
  })

  // ── Interaction — typing ───────────────────────────────────────────────────

  it('calls setDraftUrl as the user types', async () => {
    const user = userEvent.setup()
    seedDraft('')
    renderBar()

    await user.type(screen.getByRole('combobox', { name: 'Request URL' }), 'https://new.com')

    expect(useUIStore.getState().requestDrafts[TAB_ID].url).toBe('https://new.com')
  })

  it('clears the URL in the store when the input is cleared', async () => {
    const user = userEvent.setup()
    seedDraft('https://old.com')
    renderBar()

    await user.clear(screen.getByRole('combobox', { name: 'Request URL' }))

    expect(useUIStore.getState().requestDrafts[TAB_ID].url).toBe('')
  })

  // ── Send button ────────────────────────────────────────────────────────────

  it('renders a Send button when not loading', () => {
    seedDraft()
    renderBar(false)
    const btn = screen.getByRole('button', { name: 'Send request' })
    expect(btn).toBeEnabled()
    expect(btn).toHaveTextContent('Send')
  })

  it('disables the Send button while isLoading is true', () => {
    seedDraft()
    renderBar(true)
    expect(screen.getByRole('button', { name: 'Sending request' })).toBeDisabled()
  })

  it('shows "Sending…" label on the button while loading', () => {
    seedDraft()
    renderBar(true)
    expect(screen.getByRole('button')).toHaveTextContent('Sending…')
  })

  it('calls onSend when the Send button is clicked', async () => {
    const user = userEvent.setup()
    seedDraft()
    const { onSend } = renderBar(false)

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    expect(onSend).toHaveBeenCalledOnce()
  })

  it('does not call onSend when the button is disabled (loading)', async () => {
    const user = userEvent.setup()
    seedDraft()
    const { onSend } = renderBar(true)

    // disabled button — userEvent skips the click, no call expected
    await user.click(screen.getByRole('button'))
    expect(onSend).not.toHaveBeenCalled()
  })

  // ── Send effect wiring ────────────────────────────────────────────────────

  it('plays the Send effect for the tab it sends (tabId reaches the button)', () => {
    vi.mocked(playEffect).mockClear()
    resetExecutionStore()
    seedDraft()
    renderBar(false)

    act(() => useExecutionStore.getState().setLoading(TAB_ID))
    act(() =>
      useExecutionStore.getState().setSuccess(TAB_ID, {
        status: 200,
        statusText: 'OK',
        headers: {},
        body: '',
        durationMs: 5,
      }),
    )

    expect(vi.mocked(playEffect)).toHaveBeenCalledOnce()
    expect(vi.mocked(playEffect)).toHaveBeenCalledWith(
      screen.getByRole('button', { name: 'Send request' }),
      'send-ok',
    )
  })

  // ── Chip rendering ─────────────────────────────────────────────────────────

  it('renders a red chip when the URL contains an unresolved {{varName}}', async () => {
    seedDraft('{{baseUrl}}/v1/users')
    renderBar()
    expect(screen.getByRole('combobox', { name: 'Request URL' })).toHaveValue('{{baseUrl}}/v1/users')
    const chip = screen.getByText('{{baseUrl}}')
    expect(chip).toHaveClass('text-red-700')
  })

  it('renders a green chip when the URL contains a resolved {{varName}}', async () => {
    seedDraft('{{baseUrl}}/v1/users')
    useAuthStore.setState({ token: mockToken, user: mockUser })
    setMockGlobalVariables([{ key: 'baseUrl', value: 'https://api.example.com' }])
    renderBar()
    await waitFor(() => expect(screen.getByText('{{baseUrl}}')).toHaveClass('text-green-800'))
    expect(document.querySelector('.text-red-700')).not.toBeInTheDocument()
  })

  it('does NOT render chip overlay when the URL has no {{}} tokens', () => {
    seedDraft('https://api.example.com/v1/users')
    renderBar()
    expect(screen.getByRole('combobox', { name: 'Request URL' })).toHaveValue('https://api.example.com/v1/users')
    expect(document.querySelector('.text-red-700')).not.toBeInTheDocument()
    expect(document.querySelector('.text-green-800')).not.toBeInTheDocument()
  })

  it('shows the input normally when the URL is plain (no chip overlay occludes it)', () => {
    seedDraft('/v1/balance')
    renderBar()
    const input = screen.getByRole('combobox', { name: 'Request URL' })
    // Plain URL: input text is NOT hidden — it has no className override applied
    expect(input).not.toHaveClass('text-transparent')
  })

  it('input is in the DOM when chip overlay is active (accessibility)', () => {
    seedDraft('{{token}}/resource')
    renderBar()
    // Even with chips showing, the underlying input must be accessible
    const input = screen.getByRole('combobox', { name: 'Request URL' })
    expect(input).toBeInTheDocument()
    expect(input).toHaveValue('{{token}}/resource')
  })

  // ── Bare `{token}` path-parameter flagging (P0-3) ─────────────────────────────

  it('flags a bare single-brace path parameter with the red unresolved treatment', () => {
    seedDraft('/tasks/{id}')
    renderBar()
    const chip = screen.getByText('{id}')
    expect(chip).toHaveClass('text-red-700')
  })

  it('does not misclassify a {{var}} token as a bare path parameter', () => {
    seedDraft('{{baseUrl}}/v1/users')
    renderBar()
    expect(screen.getByText('{{baseUrl}}')).toBeInTheDocument()
    expect(screen.queryByText('{baseUrl}')).not.toBeInTheDocument()
  })

  it('flags only the bare segment in a URL mixing a resolved {{var}} and a bare {token}', async () => {
    seedDraft('{{baseUrl}}/tasks/{id}')
    useAuthStore.setState({ token: mockToken, user: mockUser })
    setMockGlobalVariables([{ key: 'baseUrl', value: 'https://api.example.com' }])
    renderBar()
    await waitFor(() => expect(screen.getByText('{{baseUrl}}')).toHaveClass('text-green-800'))
    expect(screen.getByText('{id}')).toHaveClass('text-red-700')
  })

  // ── Base URL chip — shows the host the request will hit (2026-10-05 UX audit,
  // UX-endpoint-base-url-hidden); its click opens a popover, never toggles silently ──

  it('renders the resolved host inside the chip, scheme dropped and path kept', () => {
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="https://rx-dev.isupply.tech/isupply-development/api/" />,
    )
    const chip = screen.getByRole('button', { name: 'Base URL: https://rx-dev.isupply.tech/isupply-development/api/' })
    expect(chip).toHaveTextContent('rx-dev.isupply.tech/isupply-development/api')
    expect(chip).not.toHaveTextContent('https://')
    expect(chip).toHaveAttribute('title', 'https://rx-dev.isupply.tech/isupply-development/api/')
  })

  it('lets the chip shrink and truncate its host so the URL field keeps its room', () => {
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="https://a-very-long-host-name.staging.example.com/api/v1/" />,
    )
    // jsdom has no layout, so assert the classes that carry the behavior: the chip yields space
    // (never shrink-0) with its host truncated, and the URL field's wrapper holds a floor.
    const chip = screen.getByRole('button', { name: /^Base URL:/ })
    expect(chip).toHaveClass('shrink', 'min-w-12')
    expect(chip).not.toHaveClass('shrink-0')
    expect(chip.querySelector('span.truncate')).toHaveTextContent('a-very-long-host-name.staging.example.com/api/v1')
    expect(chip).toHaveAttribute('title', 'https://a-very-long-host-name.staging.example.com/api/v1/')
    expect(screen.getByRole('combobox', { name: 'Request URL' }).closest('div.flex-1')).toHaveClass('min-w-20')
  })

  it('changes the visible host when the resolved base URL changes (e.g. Staging → Production)', () => {
    seedDraft('/v1/dashboard')
    const { rerender } = renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="https://api.staging.example.com" />,
    )
    expect(screen.getByRole('button', { name: /^Base URL:/ })).toHaveTextContent('api.staging.example.com')
    rerender(<URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="https://api.example.com" />)
    expect(screen.getByRole('button', { name: /^Base URL:/ })).toHaveTextContent(/^api\.example\.com$/)
  })

  it('shows a base URL with an unresolved variable as written, in the warning style, not as a fake host', () => {
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="{{base_url}}/api" />,
    )
    const chip = screen.getByRole('button', { name: 'Base URL: {{base_url}}/api' })
    expect(chip).toHaveTextContent('{{base_url}}/api')
    expect(chip).toHaveClass('text-amber-800')
    expect(chip).not.toHaveClass('text-amber-700')
  })

  it('does not render the base URL chip when the path is already absolute (http/https)', () => {
    seedDraft('https://other.example.com/x')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="https://rx-dev.isupply.tech/api/" />,
    )
    expect(screen.queryByRole('button', { name: /Base URL/ })).not.toBeInTheDocument()
  })

  it('opens a popover with the full base URL when the chip is clicked', async () => {
    const user = userEvent.setup()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="https://rx-dev.isupply.tech/isupply-development/api/" />,
    )
    await user.click(screen.getByRole('button', { name: /^Base URL:/ }))
    expect(await screen.findByText('https://rx-dev.isupply.tech/isupply-development/api/')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy base URL' })).toBeInTheDocument()
  })

  it('opens the popover from the keyboard too (Enter on the focused chip)', async () => {
    const user = userEvent.setup()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="https://rx-dev.isupply.tech/isupply-development/api/" />,
    )
    screen.getByRole('button', { name: /^Base URL:/ }).focus()
    await user.keyboard('{Enter}')
    expect(await screen.findByText('https://rx-dev.isupply.tech/isupply-development/api/')).toBeInTheDocument()
  })

  // ── Base URL toggle — an explicit control in the chip's popover ──────────────

  it("does not toggle the base URL from the chip's own click", async () => {
    const user = userEvent.setup()
    const onToggleBaseUrl = vi.fn()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar
        tabId={TAB_ID}
        onSend={vi.fn()}
        isLoading={false}
        resolvedBaseUrl="https://rx-dev.isupply.tech/api/"
        onToggleBaseUrl={onToggleBaseUrl}
      />,
    )
    await user.click(screen.getByRole('button', { name: /^Base URL:/ }))
    expect(onToggleBaseUrl).not.toHaveBeenCalled()
  })

  it('calls onToggleBaseUrl from the popover\'s "Turn off for this request" control', async () => {
    const user = userEvent.setup()
    const onToggleBaseUrl = vi.fn()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar
        tabId={TAB_ID}
        onSend={vi.fn()}
        isLoading={false}
        resolvedBaseUrl="https://rx-dev.isupply.tech/api/"
        onToggleBaseUrl={onToggleBaseUrl}
      />,
    )
    await user.click(screen.getByRole('button', { name: /^Base URL:/ }))
    await user.click(await screen.findByRole('button', { name: 'Turn off for this request' }))
    expect(onToggleBaseUrl).toHaveBeenCalledOnce()
  })

  it('shows a struck-through "off" state, turned back on from the popover', async () => {
    const user = userEvent.setup()
    const onToggleBaseUrl = vi.fn()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar
        tabId={TAB_ID}
        onSend={vi.fn()}
        isLoading={false}
        resolvedBaseUrl="https://rx-dev.isupply.tech/api/"
        baseUrlDisabled
        onToggleBaseUrl={onToggleBaseUrl}
      />,
    )
    const chip = screen.getByRole('button', { name: 'Base URL off: rx-dev.isupply.tech/api — not used for this request' })
    expect(within(chip).getByText('rx-dev.isupply.tech/api')).toHaveClass('line-through')

    await user.click(chip)
    expect(onToggleBaseUrl).not.toHaveBeenCalled()
    await user.click(await screen.findByRole('button', { name: 'Turn base URL back on' }))
    expect(onToggleBaseUrl).toHaveBeenCalledOnce()
  })

  it('keeps the Base URL chip visible (in its off state) even over an absolute-looking URL, so it can be turned back on', () => {
    seedDraft('https://other.example.com/x')
    renderWithProviders(
      <URLBar
        tabId={TAB_ID}
        onSend={vi.fn()}
        isLoading={false}
        resolvedBaseUrl="https://rx-dev.isupply.tech/api/"
        baseUrlDisabled
      />,
    )
    expect(screen.getByRole('button', { name: /^Base URL off/ })).toBeInTheDocument()
  })

  it('suppresses the resolved-URL preview while the Base URL toggle is off', async () => {
    const user = userEvent.setup()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar
        tabId={TAB_ID}
        onSend={vi.fn()}
        isLoading={false}
        resolvedBaseUrl="https://rx-dev.isupply.tech/api/"
        baseUrlDisabled
      />,
    )
    await user.click(screen.getByRole('combobox', { name: 'Request URL' }))
    expect(screen.queryByText(/^→ /)).not.toBeInTheDocument()
  })

  it('explains the off state and its auth effect in the popover', async () => {
    const user = userEvent.setup()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar
        tabId={TAB_ID}
        onSend={vi.fn()}
        isLoading={false}
        resolvedBaseUrl="https://rx-dev.isupply.tech/api/"
        baseUrlDisabled
        onToggleBaseUrl={vi.fn()}
      />,
    )
    await user.click(screen.getByRole('button', { name: /^Base URL off/ }))
    expect(await screen.findByText(/no auth is sent either/)).toBeInTheDocument()
  })

  // ── Edit action (popover, next to Copy) — a separate control from the toggle ──

  it('calls onOpenBaseUrlSettings from the Edit action, without toggling the base URL', async () => {
    const user = userEvent.setup()
    const onOpenBaseUrlSettings = vi.fn()
    const onToggleBaseUrl = vi.fn()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar
        tabId={TAB_ID}
        onSend={vi.fn()}
        isLoading={false}
        resolvedBaseUrl="https://rx-dev.isupply.tech/api/"
        onOpenBaseUrlSettings={onOpenBaseUrlSettings}
        onToggleBaseUrl={onToggleBaseUrl}
      />,
    )
    await user.click(screen.getByRole('button', { name: /^Base URL:/ }))
    await user.click(await screen.findByRole('button', { name: 'Edit Base URL' }))
    expect(onOpenBaseUrlSettings).toHaveBeenCalledOnce()
    expect(onToggleBaseUrl).not.toHaveBeenCalled()
  })

  // ── No-base-URL warning state (P0-3: the chip used to just disappear) ────────

  it('shows a "No base URL set" warning chip instead of disappearing when nothing resolved', () => {
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="" baseUrlSource="none" />,
    )
    const chip = screen.getByRole('button', { name: 'No base URL set' })
    expect(chip).toHaveTextContent('No base URL')
    expect(chip).toHaveClass('text-amber-800')
    expect(chip).not.toHaveClass('text-amber-700')
  })

  it('opens the no-base-URL popover as a field and Send as typed, without a sentence', async () => {
    const user = userEvent.setup()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar tabId={TAB_ID} projectId={PROJECT_ID} canEditBaseUrl onSend={vi.fn()} isLoading={false} resolvedBaseUrl="" baseUrlSource="none" onToggleBaseUrl={vi.fn()} />,
    )
    await user.click(screen.getByRole('button', { name: 'No base URL set' }))
    expect(await screen.findByLabelText('Base URL')).toBeInTheDocument()
    expect(screen.queryByText(/No base URL is set/)).not.toBeInTheDocument()
  })

  function captureProjectPatch() {
    const saved: Record<string, unknown>[] = []
    server.use(
      http.patch(`${API}/projects/:id`, async ({ request }) => {
        saved.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json({ data: { id: PROJECT_ID, base_url: saved[saved.length - 1].base_url } })
      }),
    )
    return saved
  }

  it('sets the Base URL from the no-base-URL popover and says it is the same in every environment', async () => {
    const user = userEvent.setup()
    const saved = captureProjectPatch()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar tabId={TAB_ID} projectId={PROJECT_ID} canEditBaseUrl onSend={vi.fn()} isLoading={false} resolvedBaseUrl="" baseUrlSource="none" />,
    )
    await user.click(screen.getByRole('button', { name: 'No base URL set' }))
    expect(await screen.findByRole('button', { name: 'Saved for this project, same in every environment' })).toBeInTheDocument()
    const save = screen.getByRole('button', { name: 'Save' })
    expect(save).toBeDisabled()

    await user.type(screen.getByLabelText('Base URL'), 'https://api.example.com')
    await user.click(save)

    await waitFor(() => expect(saved).toEqual([{ base_url: 'https://api.example.com' }]))
    await waitFor(() => expect(screen.queryByLabelText('Base URL')).not.toBeInTheDocument())
  })

  it('sends as typed from the no-base-URL popover by turning the Base URL off for this request', async () => {
    const user = userEvent.setup()
    const onToggleBaseUrl = vi.fn()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar tabId={TAB_ID} projectId={PROJECT_ID} canEditBaseUrl onSend={vi.fn()} isLoading={false} resolvedBaseUrl="" baseUrlSource="none" onToggleBaseUrl={onToggleBaseUrl} />,
    )
    await user.click(screen.getByRole('button', { name: 'No base URL set' }))
    await user.click(await screen.findByRole('button', { name: 'Send as typed' }))
    expect(onToggleBaseUrl).toHaveBeenCalledOnce()
  })

  it('offers a view-only member only Send as typed, with no field and no Save', async () => {
    const user = userEvent.setup()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar tabId={TAB_ID} projectId={PROJECT_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="" baseUrlSource="none" onToggleBaseUrl={vi.fn()} />,
    )
    await user.click(screen.getByRole('button', { name: 'No base URL set' }))
    expect(await screen.findByRole('button', { name: 'Send as typed' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Base URL')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
  })

  it('offers to use the host of a full https address as the project Base URL when it has none', async () => {
    const user = userEvent.setup()
    const saved = captureProjectPatch()
    seedDraft('https://api.example.com/v1/users?id=1')
    renderWithProviders(
      <URLBar tabId={TAB_ID} projectId={PROJECT_ID} canEditBaseUrl onSend={vi.fn()} isLoading={false} resolvedBaseUrl="" baseUrlSource="none" />,
    )
    await user.click(screen.getByRole('button', { name: 'Use https://api.example.com for this project' }))
    await waitFor(() => expect(saved).toEqual([{ base_url: 'https://api.example.com' }]))
  })

  it('does not offer the host when the project has a Base URL, the member cannot edit, or the address has a variable', () => {
    seedDraft('https://api.example.com/v1')
    const first = renderWithProviders(
      <URLBar tabId={TAB_ID} projectId={PROJECT_ID} canEditBaseUrl onSend={vi.fn()} isLoading={false} resolvedBaseUrl="https://other.example.com" baseUrlSource="project" />,
    )
    expect(screen.queryByRole('button', { name: /for this project/ })).not.toBeInTheDocument()
    first.unmount()

    const second = renderWithProviders(
      <URLBar tabId={TAB_ID} projectId={PROJECT_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="" baseUrlSource="none" />,
    )
    expect(screen.queryByRole('button', { name: /for this project/ })).not.toBeInTheDocument()
    second.unmount()

    seedDraft('https://{{host}}/v1')
    renderWithProviders(
      <URLBar tabId={TAB_ID} projectId={PROJECT_ID} canEditBaseUrl onSend={vi.fn()} isLoading={false} resolvedBaseUrl="" baseUrlSource="none" />,
    )
    expect(screen.queryByRole('button', { name: /for this project/ })).not.toBeInTheDocument()
  })

  it('still does not render a chip at all when the path is absolute, even with no base URL', () => {
    seedDraft('https://other.example.com/x')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="" baseUrlSource="none" />,
    )
    expect(screen.queryByRole('button', { name: /Base URL/ })).not.toBeInTheDocument()
  })

  // ── Source-aware tooltip CTA (P0-1: the "fix it" link used to always say Project
  // Settings even when an environment variable was the one actually winning) ──────

  it("tooltip explains a global variable override is winning, not the project's Base URL field", async () => {
    const user = userEvent.setup()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar
        tabId={TAB_ID}
        onSend={vi.fn()}
        isLoading={false}
        resolvedBaseUrl="https://rx-global.isupply.tech"
        baseUrlSource="global"
      />,
    )
    await user.click(screen.getByRole('button', { name: /^Base URL:/ }))
    expect(await screen.findByText(/overriding the project's Base URL field/)).toBeInTheDocument()
  })

  // ── Scope-accurate CTA (F-B2: a session/global win used to be mislabeled
  // "environment" and always routed to the same place). There is deliberately no
  // "environment"/"project variable" source anymore — a project has exactly one Base
  // URL, `project.base_url`; neither a Project- nor an Environment-scope variable named
  // `baseUrl` is a second, independently overriding value (see `isReservedBaseUrlKey`
  // in `lib/interpolation.ts`) ──────────────────────────────────────────────────

  it('routes the Edit action to the variable panel, and names it "global", when a global variable is the source', async () => {
    const user = userEvent.setup()
    const onOpenBaseUrlVariable = vi.fn()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar
        tabId={TAB_ID}
        onSend={vi.fn()}
        isLoading={false}
        resolvedBaseUrl="https://rx-global.isupply.tech"
        baseUrlSource="global"
        onOpenBaseUrlVariable={onOpenBaseUrlVariable}
      />,
    )
    await user.click(screen.getByRole('button', { name: /^Base URL:/ }))
    expect(await screen.findByText(/global `baseUrl` variable/)).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Edit Base URL' }))
    expect(onOpenBaseUrlVariable).toHaveBeenCalledOnce()
  })

  it('shows no Edit action, and names it a session override, when a session override is the source', async () => {
    const user = userEvent.setup()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar
        tabId={TAB_ID}
        onSend={vi.fn()}
        isLoading={false}
        resolvedBaseUrl="https://rx-local.isupply.tech"
        baseUrlSource="session"
      />,
    )
    await user.click(screen.getByRole('button', { name: /^Base URL:/ }))
    expect(await screen.findByText(/session override/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit Base URL' })).not.toBeInTheDocument()
    // No Edit button, but the tooltip still says where it actually is edited — never
    // silently shows nothing at all, unlike every other source. Matched via textContent
    // (not a plain string) since the `{{baseUrl}}` token renders inside its own <code>
    // child, splitting this line across sibling text nodes.
    expect(
      await screen.findByText(
        (_, el) => el?.textContent === 'Edit it via the {{baseUrl}} chip wherever you set the override.',
      ),
    ).toBeInTheDocument()
  })

  // ── Base/path overlap de-duplication (display only) ──────────────────────────

  it('hides a path segment that duplicates the base URL path when unfocused', () => {
    seedDraft('/isupply-development/api/v1/dashboard')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="https://rx-dev.isupply.tech/isupply-development/api" />,
    )
    // The real input still holds the full (non-deduped) URL — de-dup is display-only.
    const input = screen.getByRole('combobox', { name: 'Request URL' })
    expect(input).toHaveValue('/isupply-development/api/v1/dashboard')
    expect(input).toHaveClass('text-transparent')
    // The overlay renders only the de-duplicated remainder.
    expect(screen.getByText('/v1/dashboard')).toBeInTheDocument()
    expect(screen.queryByText('/isupply-development/api/v1/dashboard')).not.toBeInTheDocument()
  })

  it('shows the raw (non-deduped) URL once the input is focused for editing', async () => {
    const user = userEvent.setup()
    seedDraft('/isupply-development/api/v1/dashboard')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="https://rx-dev.isupply.tech/isupply-development/api" />,
    )
    const input = screen.getByRole('combobox', { name: 'Request URL' })
    await user.click(input)
    expect(input).not.toHaveClass('text-transparent')
    expect(input).toHaveValue('/isupply-development/api/v1/dashboard')
  })

  it('does not de-duplicate when the path has no overlap with the base URL path', () => {
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="https://rx-dev.isupply.tech/isupply-development/api" />,
    )
    const input = screen.getByRole('combobox', { name: 'Request URL' })
    expect(input).not.toHaveClass('text-transparent')
  })

  // ── Resolved-URL preview (base + path combined, overlap-aware) ───────────────

  it('shows the combined, de-duplicated full URL in the preview while focused', async () => {
    const user = userEvent.setup()
    seedDraft('/isupply-development/api/v1/dashboard/?start_date=2025-05-01')
    renderWithProviders(
      <URLBar
        tabId={TAB_ID}
        onSend={vi.fn()}
        isLoading={false}
        resolvedBaseUrl="https://rx-dev.isupply.tech/isupply-development/api/"
      />,
    )
    await user.click(screen.getByRole('combobox', { name: 'Request URL' }))
    expect(
      await screen.findByText('→ https://rx-dev.isupply.tech/isupply-development/api/v1/dashboard/?start_date=2025-05-01'),
    ).toBeInTheDocument()
  })

  it('concatenates base and path in the preview when there is no overlap', async () => {
    const user = userEvent.setup()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="https://rx-dev.isupply.tech/api/" />,
    )
    await user.click(screen.getByRole('combobox', { name: 'Request URL' }))
    expect(await screen.findByText('→ https://rx-dev.isupply.tech/api/v1/dashboard')).toBeInTheDocument()
  })

  it('falls back to naive concatenation in the preview when the base URL is an unresolved variable', async () => {
    const user = userEvent.setup()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="{{baseUrl}}" />,
    )
    await user.click(screen.getByRole('combobox', { name: 'Request URL' }))
    expect(await screen.findByText('→ {{baseUrl}}/v1/dashboard')).toBeInTheDocument()
  })
  it('lets clicks through the preview to the request tabs under it', async () => {
    const user = userEvent.setup()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="{{baseUrl}}" />,
    )
    await user.click(screen.getByRole('combobox', { name: 'Request URL' }))
    expect(await screen.findByText('→ {{baseUrl}}/v1/dashboard')).toHaveClass('pointer-events-none')
  })

  it('does not show a preview line when unfocused', () => {
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="https://rx-dev.isupply.tech/api/" />,
    )
    expect(screen.queryByText(/^→ /)).not.toBeInTheDocument()
  })

  // ── cURL actions menu (merged copy/edit/preview trigger) ──────────────────

  it('renders a single cURL actions trigger instead of separate copy/menu buttons', () => {
    seedDraft()
    renderWithProviders(
      <URLBar
        tabId={TAB_ID}
        onSend={vi.fn()}
        isLoading={false}
        onCopyCurl={vi.fn()}
        onEditCurl={vi.fn()}
        onToggleCurlPreview={vi.fn()}
      />,
    )
    expect(screen.getByRole('button', { name: 'cURL actions menu' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Copy as cURL' })).not.toBeInTheDocument()
  })

  it('copies the cURL command from within the actions menu', async () => {
    const user = userEvent.setup()
    const onCopyCurl = vi.fn()
    seedDraft()
    renderWithProviders(
      <URLBar
        tabId={TAB_ID}
        onSend={vi.fn()}
        isLoading={false}
        onCopyCurl={onCopyCurl}
        onEditCurl={vi.fn()}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'cURL actions menu' }))
    await user.click(await screen.findByText('Copy as cURL'))
    expect(onCopyCurl).toHaveBeenCalledOnce()
  })

  it('edits as cURL from within the actions menu', async () => {
    const user = userEvent.setup()
    const onEditCurl = vi.fn()
    seedDraft()
    renderWithProviders(
      <URLBar
        tabId={TAB_ID}
        onSend={vi.fn()}
        isLoading={false}
        onCopyCurl={vi.fn()}
        onEditCurl={onEditCurl}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'cURL actions menu' }))
    await user.click(await screen.findByText('Edit as cURL'))
    expect(onEditCurl).toHaveBeenCalledOnce()
  })

  it('falls back to a single copy button when no edit/preview handlers are provided', async () => {
    const user = userEvent.setup()
    const onCopyCurl = vi.fn()
    seedDraft()
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} onCopyCurl={onCopyCurl} />,
    )
    const btn = screen.getByRole('button', { name: 'Copy as cURL' })
    await user.click(btn)
    expect(onCopyCurl).toHaveBeenCalledOnce()
  })

  it('imports from cURL from within the actions menu, with no separate bare button beside it', async () => {
    const user = userEvent.setup()
    // An empty address used to add its own `>_` button next to the menu.
    seedDraft('')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} onCopyCurl={vi.fn()} onEditCurl={vi.fn()} />,
    )
    expect(screen.queryByRole('button', { name: 'Import from cURL' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'cURL actions menu' }))
    await user.click(await screen.findByText('Import from cURL'))
    expect(useUIStore.getState().curlImportDialogOpen).toBe(true)
  })

  it('offers Import from cURL in the actions menu only while the address is empty', async () => {
    const user = userEvent.setup()
    seedDraft('https://api.example.com/users')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} onCopyCurl={vi.fn()} onEditCurl={vi.fn()} />,
    )
    await user.click(screen.getByRole('button', { name: 'cURL actions menu' }))
    expect(await screen.findByText('Edit as cURL')).toBeInTheDocument()
    expect(screen.queryByText('Import from cURL')).not.toBeInTheDocument()
  })

  // ── Ctrl/Cmd+L focus (Phase 5.11 Finding 4.2) ──────────────────────────────

  it('focuses the URL input when urlBarFocusTrigger is bumped', () => {
    seedDraft()
    renderBar()
    const input = screen.getByRole('combobox', { name: 'Request URL' })
    expect(input).not.toHaveFocus()

    act(() => {
      useUIStore.getState().triggerUrlBarFocus()
    })

    expect(input).toHaveFocus()
  })

  it('does not steal focus on initial mount (trigger still at 0)', () => {
    seedDraft()
    renderBar()
    expect(screen.getByRole('combobox', { name: 'Request URL' })).not.toHaveFocus()
  })

  it('does not take focus when the bar mounts after Ctrl+L was pressed', () => {
    seedDraft()
    act(() => {
      useUIStore.getState().triggerUrlBarFocus()
    })
    expect(useUIStore.getState().urlBarFocusTrigger).toBe(1)

    renderBar()
    const input = screen.getByRole('combobox', { name: 'Request URL' })
    expect(input).not.toHaveFocus()

    act(() => {
      useUIStore.getState().triggerUrlBarFocus()
    })

    expect(input).toHaveFocus()
  })

  // ── Enter in the address field sends (UX-url-enter-no-send) ────────────────────

  it('calls onSend once when Enter is pressed in the address field', async () => {
    const user = userEvent.setup()
    seedDraft()
    const { onSend } = renderBar(false)

    const input = screen.getByRole('combobox', { name: 'Request URL' })
    await user.click(input)
    await user.keyboard('{Enter}')

    expect(onSend).toHaveBeenCalledOnce()
  })

  it('closes the {{ hint on Enter without sending, and a second Enter sends', async () => {
    const user = userEvent.setup()
    seedDraft('')
    const { onSend } = renderBar(false)

    const input = screen.getByRole('combobox', { name: 'Request URL' })
    await user.click(input)
    // The built-in variables are always listed, so the hint-only popup is a query nothing matches.
    await user.type(input, '{{{{nomatch') // userEvent escaping: {{ → {, so {{{{ → {{
    await waitFor(() => expect(screen.getByText(/No variables defined yet/)).toBeInTheDocument())

    await user.keyboard('{Enter}')

    expect(onSend).not.toHaveBeenCalled()
    expect(input).toHaveValue('{{nomatch')
    await waitFor(() => expect(screen.queryByRole('listbox', { name: 'Variable suggestions' })).not.toBeInTheDocument())

    await user.keyboard('{Enter}')

    expect(onSend).toHaveBeenCalledOnce()
  })

  it('does not call onSend when Ctrl+Enter is pressed in the field (window handler sends)', async () => {
    const user = userEvent.setup()
    seedDraft()
    const { onSend } = renderBar(false)

    const input = screen.getByRole('combobox', { name: 'Request URL' })
    await user.click(input)
    await user.keyboard('{Control>}{Enter}{/Control}')

    expect(onSend).not.toHaveBeenCalled()
  })

  it('does not call onSend when Shift+Enter is pressed in the field', async () => {
    const user = userEvent.setup()
    seedDraft()
    const { onSend } = renderBar(false)

    const input = screen.getByRole('combobox', { name: 'Request URL' })
    await user.click(input)
    await user.keyboard('{Shift>}{Enter}{/Shift}')

    expect(onSend).not.toHaveBeenCalled()
  })

  it('does not call onSend when Alt+Enter is pressed in the field', async () => {
    const user = userEvent.setup()
    seedDraft()
    const { onSend } = renderBar(false)

    const input = screen.getByRole('combobox', { name: 'Request URL' })
    await user.click(input)
    await user.keyboard('{Alt>}{Enter}{/Alt}')

    expect(onSend).not.toHaveBeenCalled()
  })

  it('does not call onSend when Meta+Enter is pressed in the field', async () => {
    const user = userEvent.setup()
    seedDraft()
    const { onSend } = renderBar(false)

    const input = screen.getByRole('combobox', { name: 'Request URL' })
    await user.click(input)
    await user.keyboard('{Meta>}{Enter}{/Meta}')

    expect(onSend).not.toHaveBeenCalled()
  })

  it('does not call onSend when Enter is pressed during Safari IME composition (keyCode 229)', async () => {
    const user = userEvent.setup()
    seedDraft()
    const { onSend } = renderBar(false)

    const input = screen.getByRole('combobox', { name: 'Request URL' })
    await user.click(input)

    // Simulate Safari IME: Enter with keyCode 229 (composition)
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 229, nativeEvent: { isComposing: false, keyCode: 229 } })

    expect(onSend).not.toHaveBeenCalled()
  })

  it('does not call onSend when Enter is held down (e.repeat)', async () => {
    const user = userEvent.setup()
    seedDraft()
    const { onSend } = renderBar(false)

    const input = screen.getByRole('combobox', { name: 'Request URL' })
    await user.click(input)

    // Simulate held Enter: repeat event
    fireEvent.keyDown(input, { key: 'Enter', repeat: true })

    expect(onSend).not.toHaveBeenCalled()
  })

  it('does not call onSend when Enter is pressed while isLoading is true', async () => {
    const user = userEvent.setup()
    seedDraft()
    const { onSend } = renderBar(true)

    const input = screen.getByRole('combobox', { name: 'Request URL' })
    await user.click(input)
    await user.keyboard('{Enter}')

    expect(onSend).not.toHaveBeenCalled()
  })

  it('picks a variable suggestion with Enter when the {{ list is open, and does not send; sends after Escape closes the list', async () => {
    const user = userEvent.setup()
    seedDraft('')
    useAuthStore.setState({ token: mockToken, user: mockUser })
    setMockGlobalVariables([{ key: 'baseUrl', value: 'https://api.example.com' }])
    const { onSend } = renderBar(false)

    const input = screen.getByRole('combobox', { name: 'Request URL' })
    await user.click(input)
    await user.type(input, '{{{{') // userEvent escaping: {{ → {, so {{{{ → {{
    await waitFor(() => expect(screen.getByRole('listbox', { name: 'Variable suggestions' })).toBeInTheDocument())

    // Enter picks the first suggestion (baseUrl)
    await user.keyboard('{Enter}')
    expect(input).toHaveValue('{{baseUrl}}')
    expect(onSend).not.toHaveBeenCalled()

    // Close the list with Escape
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('listbox', { name: 'Variable suggestions' })).not.toBeInTheDocument())

    // Now Enter sends
    await user.keyboard('{Enter}')
    expect(onSend).toHaveBeenCalledOnce()
  })
})
