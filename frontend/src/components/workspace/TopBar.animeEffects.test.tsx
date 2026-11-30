import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockUser } from '@/test/handlers'
import { stopEffects, playEffect } from '@/lib/sakuga'
import { TopBar } from './TopBar'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(), stopEffects: vi.fn() }))

/** The settled hover text of the Anime effects row (docs/plans/SAKUGA-FX-a3b.md, On-screen text). */
const ANIME_TOOLTIP = 'Sakuga-style hit effects on Send, Save and Workflow runs. Off by default.'
const REDUCED_MOTION_TOOLTIP = 'Unavailable: your device is set to reduce motion.'

function renderTopBar() {
  return renderWithProviders(<TopBar />)
}

async function openAccountMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Account menu' }))
  return screen.findByRole('menu')
}

describe('TopBar Anime effects', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'test-token', user: mockUser })
    vi.mocked(stopEffects).mockClear()
    vi.mocked(playEffect).mockClear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('lists Anime effects off under Toggle theme', async () => {
    const user = userEvent.setup()
    renderTopBar()
    const menu = await openAccountMenu(user)

    const item = screen.getByRole('menuitemcheckbox', { name: /anime effects/i })
    expect(item).toHaveAttribute('aria-checked', 'false')
    expect(item).toHaveTextContent('Beta')
    // The dropdown gives a disabled item `pointer-events-none`, so the hover text sits on the wrapper.
    expect(item.parentElement).toHaveAttribute('title', ANIME_TOOLTIP)
    expect(item).toHaveAccessibleDescription(ANIME_TOOLTIP)

    // Right after Toggle theme: the two items are neighbours in the menu's item order.
    const itemRoles = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemcheckbox"]'))
    const themeItem = screen.getByRole('menuitem', { name: 'Toggle theme' })
    expect(itemRoles.indexOf(item)).toBe(itemRoles.indexOf(themeItem) + 1)
  })

  it('turns it on and off, and off stops effects', async () => {
    const user = userEvent.setup()
    renderTopBar()
    await openAccountMenu(user)
    const item = screen.getByRole('menuitemcheckbox', { name: /anime effects/i })

    await user.click(item)
    expect(useUIStore.getState().animeLevel).toBe('subtle')
    expect(localStorage.getItem('animeEffects')).toBe('subtle')
    expect(item).toHaveAttribute('aria-checked', 'true')
    expect(stopEffects).not.toHaveBeenCalled()

    await user.click(item)
    expect(useUIStore.getState().animeLevel).toBe('off')
    expect(item).toHaveAttribute('aria-checked', 'false')
    expect(stopEffects).toHaveBeenCalledTimes(1)
  })

  it('is disabled under reduced motion and says why', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({
        matches: true,
        media: '',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
      }),
    )
    const user = userEvent.setup()
    renderTopBar()
    await openAccountMenu(user)

    const item = screen.getByRole('menuitemcheckbox', { name: /anime effects/i })
    expect(item).toHaveAttribute('data-disabled')
    expect(item.parentElement).toHaveAttribute('title', REDUCED_MOTION_TOOLTIP)
    expect(item).toHaveAccessibleDescription(REDUCED_MOTION_TOOLTIP)

    fireEvent.click(item)
    expect(useUIStore.getState().animeLevel).toBe('off')
  })

  it('plays the theme effect at the account-menu trigger when the theme is toggled', async () => {
    const user = userEvent.setup()
    renderTopBar()
    await openAccountMenu(user)

    await user.click(screen.getByRole('menuitem', { name: 'Toggle theme' }))

    const trigger = screen.getByRole('button', { name: 'Account menu' })
    expect(playEffect).toHaveBeenCalledOnce()
    expect(playEffect).toHaveBeenCalledWith(trigger, 'theme')
  })
})
