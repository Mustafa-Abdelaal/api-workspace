import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { renderWithProviders } from '@/test/renderWithProviders'
import { server } from '@/test/server'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore, type WorkspaceTab } from '@/lib/store'
import { PREVIEW_TABS_KEY } from '@/lib/tabsPreviewSetting'
import { mockProjects, mockUser } from '@/test/handlers'
import { TopBar } from './TopBar'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

const API = 'http://localhost:8000/api'

/** The settled hover text of the Preview tabs row (docs/plans/UX-tabs-preview-setting.md, On-screen text). */
const PREVIEW_TABS_TOOLTIP = 'A single sidebar click opens a preview tab the next click replaces. Off: every click keeps its tab.'

function ep(id: string): WorkspaceTab {
  return { type: 'endpoint', id, endpointId: id, projectId: mockProjects[0].id }
}

function renderTopBar() {
  return renderWithProviders(<TopBar />)
}

async function openAccountMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Account menu' }))
  return screen.findByRole('menu')
}

describe('TopBar Preview tabs', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'test-token', user: mockUser })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('lists Preview tabs ticked right after Anime effects', async () => {
    const user = userEvent.setup()
    renderTopBar()
    const menu = await openAccountMenu(user)

    const item = screen.getByRole('menuitemcheckbox', { name: /preview tabs/i })
    expect(item).toHaveAttribute('aria-checked', 'true')
    expect(item).toHaveAttribute('title', PREVIEW_TABS_TOOLTIP)

    // Right after the Anime effects block (its last item is the Sound switch): neighbours in the menu's item order.
    const itemRoles = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemcheckbox"]'))
    const animeItem = screen.getByRole('menuitemcheckbox', { name: /anime sound/i })
    expect(itemRoles.indexOf(item)).toBe(itemRoles.indexOf(animeItem) + 1)
  })

  it('turns it off and on again, storing the choice in this browser', async () => {
    const user = userEvent.setup()
    renderTopBar()
    await openAccountMenu(user)
    const item = screen.getByRole('menuitemcheckbox', { name: /preview tabs/i })

    await user.click(item)
    expect(useUIStore.getState().previewTabs).toBe(false)
    expect(localStorage.getItem(PREVIEW_TABS_KEY)).toBe('off')
    expect(item).toHaveAttribute('aria-checked', 'false')

    await user.click(item)
    expect(useUIStore.getState().previewTabs).toBe(true)
    expect(localStorage.getItem(PREVIEW_TABS_KEY)).toBe('on')
    expect(item).toHaveAttribute('aria-checked', 'true')
  })

  it('leaves an open preview tab open and not italic when switched off', async () => {
    server.use(
      http.get(`${API}/projects/${mockProjects[0].id}/default-headers`, () => HttpResponse.json({ data: [] })),
    )
    useUIStore.getState().openPreviewTab(ep('a'))
    expect(useUIStore.getState().openTabs[0].preview).toBe(true)

    const user = userEvent.setup()
    renderTopBar()
    await openAccountMenu(user)
    await user.click(screen.getByRole('menuitemcheckbox', { name: /preview tabs/i }))

    const tabs = useUIStore.getState().openTabs
    expect(tabs.map((t) => t.id)).toEqual(['a'])
    expect(tabs[0].preview).toBe(false)
  })
})
