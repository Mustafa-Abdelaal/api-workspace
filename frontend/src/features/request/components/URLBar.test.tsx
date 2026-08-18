import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useUIStore, resetUIStore } from '@/lib/store'
import { URLBar } from './URLBar'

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
    expect(screen.getByRole('textbox', { name: 'Request URL' })).toHaveValue('https://my-api.io/items')
  })

  it('shows an empty input when no draft exists', () => {
    // No draft seeded
    renderBar()
    expect(screen.getByRole('textbox', { name: 'Request URL' })).toHaveValue('')
  })

  // ── Interaction — typing ───────────────────────────────────────────────────

  it('calls setDraftUrl as the user types', async () => {
    const user = userEvent.setup()
    seedDraft('')
    renderBar()

    await user.type(screen.getByRole('textbox', { name: 'Request URL' }), 'https://new.com')

    expect(useUIStore.getState().requestDrafts[TAB_ID].url).toBe('https://new.com')
  })

  it('clears the URL in the store when the input is cleared', async () => {
    const user = userEvent.setup()
    seedDraft('https://old.com')
    renderBar()

    await user.clear(screen.getByRole('textbox', { name: 'Request URL' }))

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

  // ── Chip rendering ─────────────────────────────────────────────────────────

  it('renders a red chip when the URL contains an unresolved {{varName}}', async () => {
    seedDraft('{{baseUrl}}/v1/users')
    renderBar()
    expect(screen.getByRole('textbox', { name: 'Request URL' })).toHaveValue('{{baseUrl}}/v1/users')
    const chip = screen.getByText('{{baseUrl}}')
    expect(chip).toHaveClass('text-red-700')
  })

  it('renders a green chip when the URL contains a resolved {{varName}}', async () => {
    seedDraft('{{baseUrl}}/v1/users')
    useUIStore.setState({ globalVariables: [{ id: 'g1', key: 'baseUrl', value: 'https://api.example.com' }] })
    renderBar()
    const chip = screen.getByText('{{baseUrl}}')
    expect(chip).toHaveClass('text-emerald-600')
    expect(document.querySelector('.text-red-700')).not.toBeInTheDocument()
  })

  it('does NOT render chip overlay when the URL has no {{}} tokens', () => {
    seedDraft('https://api.example.com/v1/users')
    renderBar()
    expect(screen.getByRole('textbox', { name: 'Request URL' })).toHaveValue('https://api.example.com/v1/users')
    expect(document.querySelector('.text-red-700')).not.toBeInTheDocument()
    expect(document.querySelector('.text-emerald-600')).not.toBeInTheDocument()
  })

  it('shows the input normally when the URL is plain (no chip overlay occludes it)', () => {
    seedDraft('/v1/balance')
    renderBar()
    const input = screen.getByRole('textbox', { name: 'Request URL' })
    // Plain URL: input text is NOT hidden — it has no className override applied
    expect(input).not.toHaveClass('text-transparent')
  })

  it('input is in the DOM when chip overlay is active (accessibility)', () => {
    seedDraft('{{token}}/resource')
    renderBar()
    // Even with chips showing, the underlying input must be accessible
    const input = screen.getByRole('textbox', { name: 'Request URL' })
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

  it('flags only the bare segment in a URL mixing a resolved {{var}} and a bare {token}', () => {
    seedDraft('{{baseUrl}}/tasks/{id}')
    useUIStore.setState({ globalVariables: [{ id: 'g1', key: 'baseUrl', value: 'https://api.example.com' }] })
    renderBar()
    expect(screen.getByText('{{baseUrl}}')).toHaveClass('text-emerald-600')
    expect(screen.getByText('{id}')).toHaveClass('text-red-700')
  })

  // ── Base URL chip ──────────────────────────────────────────────────────────

  it('renders a compact host+path chip for a resolved base URL, not the full pill (Phase 6.2 P2-2)', () => {
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="https://rx-dev.isupply.tech/isupply-development/api/" />,
    )
    const chip = screen.getByRole('button', { name: /Base URL:/ })
    expect(chip).toHaveTextContent('rx-dev.isupply.tech/isupply-development/api')
    // Still not the full pill — protocol is dropped, and a genuinely long value
    // is left to the wrapping span's CSS `truncate` rather than a manual slice.
    expect(chip).not.toHaveTextContent('https://')
  })

  it('preserves a non-default port in the base URL chip label (Phase 6.2 P2-2 regression)', () => {
    seedDraft('/api/tasks')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="https://localhost:8010/api/" />,
    )
    const chip = screen.getByRole('button', { name: /Base URL:/ })
    expect(chip).toHaveTextContent('localhost:8010/api')
  })

  it('leaves a genuinely long base URL to CSS truncation instead of hand-slicing it in JS (Phase 6.2 P2-2)', () => {
    seedDraft('/dashboard')
    const longBaseUrl = 'https://api.taskflow.dev/v1/internal/services/gateway/routing'
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl={longBaseUrl} />,
    )
    const chip = screen.getByRole('button', { name: /Base URL:/ })
    // The label span carries the full host+path text and a bounded `truncate`
    // class — the ellipsis is a rendered CSS effect, not a shorter string.
    expect(chip).toHaveTextContent('api.taskflow.dev/v1/internal/services/gateway/routing')
    const label = chip.querySelector('span')
    expect(label).toHaveClass('truncate', 'max-w-[280px]')
  })

  it('shows the {{baseUrl}} token as the chip label when the base URL is an unresolved variable', () => {
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="{{baseUrl}}" />,
    )
    expect(screen.getByRole('button', { name: /Base URL:/ })).toHaveTextContent('{{baseUrl}}')
  })

  it('does not render the base URL chip when the path is already absolute (http/https)', () => {
    seedDraft('https://other.example.com/x')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="https://rx-dev.isupply.tech/api/" />,
    )
    expect(screen.queryByRole('button', { name: /Base URL:/ })).not.toBeInTheDocument()
  })

  it('reveals the full base URL in a tooltip on hover', async () => {
    const user = userEvent.setup()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="https://rx-dev.isupply.tech/isupply-development/api/" />,
    )
    await user.hover(screen.getByRole('button', { name: /Base URL:/ }))
    expect(await screen.findByText('https://rx-dev.isupply.tech/isupply-development/api/')).toBeInTheDocument()
  })

  it('calls onOpenBaseUrlSettings when the base URL chip is clicked', async () => {
    const user = userEvent.setup()
    const onOpenBaseUrlSettings = vi.fn()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar
        tabId={TAB_ID}
        onSend={vi.fn()}
        isLoading={false}
        resolvedBaseUrl="https://rx-dev.isupply.tech/api/"
        onOpenBaseUrlSettings={onOpenBaseUrlSettings}
      />,
    )
    await user.click(screen.getByRole('button', { name: /Base URL:/ }))
    expect(onOpenBaseUrlSettings).toHaveBeenCalledOnce()
  })

  // ── No-base-URL warning state (P0-3: the chip used to just disappear) ────────

  it('shows a "No base URL set" warning chip instead of disappearing when nothing resolved', () => {
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="" baseUrlSource="none" />,
    )
    const chip = screen.getByRole('button', { name: 'Base URL: not set' })
    expect(chip).toHaveTextContent('No base URL set')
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

  it('routes the chip click to the environment variable, not Project Settings, when an env override is the source', async () => {
    const user = userEvent.setup()
    const onOpenBaseUrlSettings = vi.fn()
    const onOpenBaseUrlVariable = vi.fn()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar
        tabId={TAB_ID}
        onSend={vi.fn()}
        isLoading={false}
        resolvedBaseUrl="https://rx-stg.isupply.tech"
        baseUrlSource="environment"
        onOpenBaseUrlSettings={onOpenBaseUrlSettings}
        onOpenBaseUrlVariable={onOpenBaseUrlVariable}
      />,
    )
    await user.click(screen.getByRole('button', { name: /Base URL:/ }))
    expect(onOpenBaseUrlVariable).toHaveBeenCalledOnce()
    expect(onOpenBaseUrlSettings).not.toHaveBeenCalled()
  })

  it("tooltip explains an environment override is winning, not the project's Base URL field", async () => {
    const user = userEvent.setup()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar
        tabId={TAB_ID}
        onSend={vi.fn()}
        isLoading={false}
        resolvedBaseUrl="https://rx-stg.isupply.tech"
        baseUrlSource="environment"
      />,
    )
    await user.hover(screen.getByRole('button', { name: /Base URL:/ }))
    expect(await screen.findByText(/overriding the project's Base URL field/)).toBeInTheDocument()
  })

  // ── Scope-accurate CTA (F-B2: a session/project-variable/global win used to be
  // mislabeled "environment" and always routed to the same place) ─────────────────

  it('routes the chip click to the variable panel, and names "project-wide", when a project variable is the source', async () => {
    const user = userEvent.setup()
    const onOpenBaseUrlSettings = vi.fn()
    const onOpenBaseUrlVariable = vi.fn()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar
        tabId={TAB_ID}
        onSend={vi.fn()}
        isLoading={false}
        resolvedBaseUrl="https://rx-proj.isupply.tech"
        baseUrlSource="project-variable"
        onOpenBaseUrlSettings={onOpenBaseUrlSettings}
        onOpenBaseUrlVariable={onOpenBaseUrlVariable}
      />,
    )
    await user.hover(screen.getByRole('button', { name: /Base URL:/ }))
    expect(await screen.findByText(/project-wide `baseUrl` variable/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Base URL:/ }))
    expect(onOpenBaseUrlVariable).toHaveBeenCalledOnce()
    expect(onOpenBaseUrlSettings).not.toHaveBeenCalled()
  })

  it('routes the chip click to the variable panel, and names "global", when a global variable is the source', async () => {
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
    await user.hover(screen.getByRole('button', { name: /Base URL:/ }))
    expect(await screen.findByText(/global `baseUrl` variable/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Base URL:/ }))
    expect(onOpenBaseUrlVariable).toHaveBeenCalledOnce()
  })

  it('does not route the chip click anywhere, and names it a session override, when a session override is the source', async () => {
    const user = userEvent.setup()
    const onOpenBaseUrlSettings = vi.fn()
    const onOpenBaseUrlVariable = vi.fn()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar
        tabId={TAB_ID}
        onSend={vi.fn()}
        isLoading={false}
        resolvedBaseUrl="https://rx-local.isupply.tech"
        baseUrlSource="session"
        onOpenBaseUrlSettings={onOpenBaseUrlSettings}
        onOpenBaseUrlVariable={onOpenBaseUrlVariable}
      />,
    )
    await user.hover(screen.getByRole('button', { name: /Base URL:/ }))
    expect(await screen.findByText(/session override/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Base URL:/ }))
    expect(onOpenBaseUrlVariable).not.toHaveBeenCalled()
    expect(onOpenBaseUrlSettings).not.toHaveBeenCalled()
  })

  // ── Base/path overlap de-duplication (display only) ──────────────────────────

  it('hides a path segment that duplicates the base URL path when unfocused', () => {
    seedDraft('/isupply-development/api/v1/dashboard')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="https://rx-dev.isupply.tech/isupply-development/api" />,
    )
    // The real input still holds the full (non-deduped) URL — de-dup is display-only.
    const input = screen.getByRole('textbox', { name: 'Request URL' })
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
    const input = screen.getByRole('textbox', { name: 'Request URL' })
    await user.click(input)
    expect(input).not.toHaveClass('text-transparent')
    expect(input).toHaveValue('/isupply-development/api/v1/dashboard')
  })

  it('does not de-duplicate when the path has no overlap with the base URL path', () => {
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="https://rx-dev.isupply.tech/isupply-development/api" />,
    )
    const input = screen.getByRole('textbox', { name: 'Request URL' })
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
    await user.click(screen.getByRole('textbox', { name: 'Request URL' }))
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
    await user.click(screen.getByRole('textbox', { name: 'Request URL' }))
    expect(await screen.findByText('→ https://rx-dev.isupply.tech/api/v1/dashboard')).toBeInTheDocument()
  })

  it('falls back to naive concatenation in the preview when the base URL is an unresolved variable', async () => {
    const user = userEvent.setup()
    seedDraft('/v1/dashboard')
    renderWithProviders(
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} resolvedBaseUrl="{{baseUrl}}" />,
    )
    await user.click(screen.getByRole('textbox', { name: 'Request URL' }))
    expect(await screen.findByText('→ {{baseUrl}}/v1/dashboard')).toBeInTheDocument()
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

  // ── Ctrl/Cmd+L focus (Phase 5.11 Finding 4.2) ──────────────────────────────

  it('focuses the URL input when urlBarFocusTrigger is bumped', () => {
    seedDraft()
    renderBar()
    const input = screen.getByRole('textbox', { name: 'Request URL' })
    expect(input).not.toHaveFocus()

    act(() => {
      useUIStore.getState().triggerUrlBarFocus()
    })

    expect(input).toHaveFocus()
  })

  it('does not steal focus on initial mount (trigger still at 0)', () => {
    seedDraft()
    renderBar()
    expect(screen.getByRole('textbox', { name: 'Request URL' })).not.toHaveFocus()
  })
})
