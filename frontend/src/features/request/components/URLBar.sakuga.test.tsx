import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse, delay } from 'msw'
import { server } from '@/test/server'
import { useAuthStore } from '@/lib/authStore'
import { mockToken } from '@/test/handlers'
import { renderWithProviders } from '@/test/renderWithProviders'
import { resetUIStore, useUIStore } from '@/lib/store'
import { playEffect } from '@/lib/sakuga'
import { useVariableScopesLoading } from '@/hooks/useVariableScopes'
import { URLBar } from './URLBar'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

const TAB_ID = 'scratchpad'
const API = 'http://localhost:8000/api'

function calls(kind: string) {
  return vi.mocked(playEffect).mock.calls.filter((call) => call[1] === kind)
}

function seed(url: string, sessionOverrides: Record<string, string> = {}) {
  useUIStore.setState({
    openTabs: [{ type: 'scratchpad', id: TAB_ID, endpointId: '', projectId: '' }],
    activeTabId: TAB_ID,
    requestDrafts: { [TAB_ID]: { method: 'GET', url, headers: [], body: '' } },
    sessionOverrides,
  })
}

/** Shows whether the variable queries behind the bar are still loading, so a test can wait for the real precondition. */
function LoadingProbe({ projectId }: { projectId: string | null }) {
  return <output data-testid="variables-loading">{String(useVariableScopesLoading(projectId))}</output>
}

const variablesLoaded = () => waitFor(() => expect(screen.getByTestId('variables-loading')).toHaveTextContent('false'))

function renderBar(props: Partial<React.ComponentProps<typeof URLBar>> = {}) {
  return renderWithProviders(
    <>
      <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} {...props} />
      <LoadingProbe projectId={null} />
    </>,
  )
}

const field = () => screen.getByRole('combobox', { name: 'Request URL' })
/** The box round the field and its chip overlay, which shakes and takes the effect while the field has no caret. */
const fieldWrapper = () => field().parentElement?.parentElement

describe('URLBar anime effects', () => {
  beforeEach(() => {
    resetUIStore()
    useUIStore.setState({ animeLevel: 'bold' })
    vi.mocked(playEffect).mockClear()
  })

  it('var-missing plays once when a typed {{name}} has no value, at the caret, and shakes the field', async () => {
    seed('')
    const user = userEvent.setup()
    renderBar()
    await user.type(field(), 'https://x.io/{{{{gone}}')
    expect(calls('var-missing')).toHaveLength(1)
    expect(calls('var-resolve')).toHaveLength(0)
    const [target, , options] = calls('var-missing')[0]
    expect(target).toMatchObject({ x: expect.any(Number), y: expect.any(Number) })
    expect(target).not.toBeInstanceOf(Element)
    expect(options?.shake).toBe(fieldWrapper())
  })

  it('var-missing stays quiet while the name stays unresolved: more typing after it, and edits inside it', async () => {
    seed('')
    const user = userEvent.setup()
    renderBar()
    await user.type(field(), '{{{{gone}}')
    expect(calls('var-missing')).toHaveLength(1)
    await user.type(field(), '/more/path?x=1')
    // Editing inside the braces swaps one unresolved name for another: not a new variable.
    await user.type(field(), '{ArrowLeft>8/}{Backspace}z')
    expect(calls('var-missing')).toHaveLength(1)
  })

  it('var-resolve plays for a typed {{name}} that has a value, and var-missing does not', async () => {
    seed('', { token: 'abc' })
    const user = userEvent.setup()
    renderBar()
    await user.type(field(), '{{{{token}}')
    expect(calls('var-resolve')).toHaveLength(1)
    expect(calls('var-missing')).toHaveLength(0)
  })

  it('plays for a name that arrives again later, but not for one deleted', async () => {
    seed('', { token: 'abc' })
    const user = userEvent.setup()
    renderBar()
    await user.type(field(), '{{{{token}}')
    await user.clear(field())
    expect(calls('var-resolve')).toHaveLength(1)
    await user.type(field(), '{{{{token}}')
    expect(calls('var-resolve')).toHaveLength(2)
  })

  it('does not play for a URL that arrives without typing (a restored draft, a new tab)', () => {
    seed('https://x.io/{{gone}}/{{token}}', { token: 'abc' })
    renderBar()
    expect(calls('var-missing')).toHaveLength(0)
    expect(calls('var-resolve')).toHaveLength(0)
    act(() => useUIStore.getState().setDraftUrl(TAB_ID, 'https://x.io/{{other}}/{{token}}/{{more}}'))
    expect(calls('var-missing')).toHaveLength(0)
  })

  it('var-missing plays for a variable an override just stopped covering, on the field itself while it is not focused', async () => {
    seed('https://x.io/{{token}}', { token: 'abc' })
    renderBar()
    // The personal variable lists load first; nothing counts until they have.
    await variablesLoaded()
    expect(calls('var-missing')).toHaveLength(0)
    act(() => useUIStore.setState({ sessionOverrides: {} }))
    expect(calls('var-missing')).toHaveLength(1)
    expect(calls('var-missing')[0][0]).toBe(fieldWrapper())
  })

  it('plays no variable effect below Bold', async () => {
    useUIStore.setState({ animeLevel: 'subtle' })
    seed('')
    const user = userEvent.setup()
    renderBar()
    await user.type(field(), '{{{{gone}}')
    expect(calls('var-missing')).toHaveLength(0)
  })

  it('type-enter plays once for the Enter that sends', async () => {
    seed('https://x.io/a')
    const onSend = vi.fn()
    const user = userEvent.setup()
    renderBar({ onSend })
    await user.click(field())
    await user.keyboard('{Enter}')
    expect(onSend).toHaveBeenCalledTimes(1)
    expect(calls('type-enter')).toHaveLength(1)
  })

  it('type-enter is silent while a request is running, because the URL bar ignores that Enter', async () => {
    seed('https://x.io/a')
    const onSend = vi.fn()
    const user = userEvent.setup()
    renderBar({ onSend, isLoading: true })
    await user.click(field())
    await user.keyboard('{Enter}')
    expect(onSend).not.toHaveBeenCalled()
    expect(calls('type-enter')).toHaveLength(0)
  })

  it('type-enter is silent for the Enter that ends an IME composition (keyCode 229)', async () => {
    seed('https://x.io/a')
    const user = userEvent.setup()
    renderBar()
    await user.click(field())
    fireEvent.keyDown(field(), { key: 'Enter', keyCode: 229 })
    expect(calls('type-enter')).toHaveLength(0)
  })

  it('plays no variable effect in a History tab, which the unresolved-variables check does not cover', async () => {
    useUIStore.setState({
      openTabs: [{ type: 'history', id: TAB_ID, endpointId: 'ep-1', projectId: 'proj-1', historyEntryId: 'entry-1' }],
      activeTabId: TAB_ID,
      requestDrafts: { [TAB_ID]: { method: 'GET', url: '', headers: [], body: '' } },
    })
    const user = userEvent.setup()
    renderBar()
    await user.type(field(), 'https://x.io/{{{{nope}}')
    expect(calls('var-missing')).toHaveLength(0)
    expect(calls('var-resolve')).toHaveLength(0)
  })

  it('var-missing waits for the new environment to load: switching to an environment not seen yet never warns', async () => {
    useAuthStore.setState({ token: mockToken, user: null })
    const environment = (id: string) => ({ id, project_id: 'proj-1', name: id, is_active: true, is_local: false, expires_at: null, created_at: '', updated_at: '' })
    let firstAnswered = false
    let slowAnswered = false
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () => HttpResponse.json({ data: [environment('env-1'), environment('env-2')] })),
      http.get(`${API}/environments/env-1/variables`, () => {
        firstAnswered = true
        return HttpResponse.json({ data: [{ id: 'v1', environment_id: 'env-1', key: 'token', value: 'abc', created_at: '', updated_at: '' }] })
      }),
      http.get(`${API}/environments/env-2/variables`, async () => {
        await delay(150)
        slowAnswered = true
        return HttpResponse.json({ data: [{ id: 'v2', environment_id: 'env-2', key: 'token', value: 'xyz', created_at: '', updated_at: '' }] })
      }),
    )
    useUIStore.setState({
      openTabs: [{ type: 'endpoint', id: 'tab-1', endpointId: 'ep-1', projectId: 'proj-1' }],
      activeTabId: 'tab-1',
      requestDrafts: { 'tab-1': { method: 'GET', url: 'https://x.io/{{token}}', headers: [], body: '' } },
      activeEnvironmentId: 'env-1',
    })
    renderWithProviders(
      <>
        <URLBar tabId="tab-1" projectId="proj-1" onSend={vi.fn()} isLoading={false} />
        <LoadingProbe projectId="proj-1" />
      </>,
    )
    // env-1 has answered and everything has loaded, so the name resolves against it.
    await waitFor(() => expect(firstAnswered).toBe(true))
    await variablesLoaded()
    act(() => useUIStore.setState({ activeEnvironmentId: 'env-2' }))
    // The switch is loading (the probe says so) until env-2's delayed answer arrives and settles.
    await waitFor(() => expect(screen.getByTestId('variables-loading')).toHaveTextContent('true'))
    await waitFor(() => expect(slowAnswered).toBe(true))
    await variablesLoaded()
    expect(calls('var-missing')).toHaveLength(0)
  })

  it('copy-pop plays on the Copy base URL button after a successful copy', async () => {
    seed('/path')
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true })
    const user = userEvent.setup()
    renderBar({ resolvedBaseUrl: 'https://api.example.com', baseUrlSource: 'project' })
    await user.click(screen.getByRole('button', { name: /^Base URL:/ }))
    const copy = await screen.findByRole('button', { name: 'Copy base URL' })
    await user.click(copy)
    expect(calls('copy-pop')).toHaveLength(1)
    expect(calls('copy-pop')[0][0]).toBe(copy)
  })

  it('hands the cURL menu button to the copy callbacks, so the copy effect plays on it', async () => {
    seed('/path')
    const onCopyCurl = vi.fn()
    const onCopySnippet = vi.fn()
    const user = userEvent.setup()
    renderBar({ onCopyCurl, onCopySnippet, onToggleCurlPreview: vi.fn() })
    const menu = screen.getByRole('button', { name: 'cURL actions menu' })
    await user.click(menu)
    fireEvent.click(await screen.findByRole('menuitem', { name: /Copy as cURL/ }))
    expect(onCopyCurl).toHaveBeenCalledWith(menu)
    await user.click(menu)
    fireEvent.click(await screen.findByRole('menuitem', { name: /Copy as fetch/ }))
    expect(onCopySnippet).toHaveBeenCalledWith('fetch', menu)
  })
})
