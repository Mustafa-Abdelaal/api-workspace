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

/** The settled hover text of the Anime effects group (docs/plans/SAKUGA-FX-a3b.md, On-screen text). */
const ANIME_TOOLTIP = 'Sakuga-style hit effects on Send, Save and Workflow runs. Off by default.'
const REDUCED_MOTION_TOOLTIP = 'Unavailable: your device is set to reduce motion.'

/** What the account menu played, apart from its own open and close sweep (`menu-toggle`). */
function playedBesidesMenu() {
  return vi.mocked(playEffect).mock.calls.filter((call) => call[1] !== 'menu-toggle').map((call) => call.slice(0, 2))
}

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

  it('lists the five levels and a Sound switch under Toggle theme, with Off picked', async () => {
    const user = userEvent.setup()
    renderTopBar()
    const menu = await openAccountMenu(user)

    const radios = screen.getAllByRole('menuitemradio')
    expect(radios.map((r) => r.textContent)).toEqual(['Off', 'Subtle', 'Bold', 'Go crazy', 'Anime opening'])
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false', 'false', 'false'])
    const subtle = screen.getByRole('menuitemradio', { name: 'Subtle' })
    expect(subtle).toHaveAccessibleDescription(ANIME_TOOLTIP)
    expect(subtle.closest('[title]')).toHaveAttribute('title', ANIME_TOOLTIP)
    expect(screen.getByRole('menuitemcheckbox', { name: /anime sound/i })).toHaveAttribute('aria-checked', 'false')

    // The radio group follows Toggle theme in the menu's item order.
    const itemRoles = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"]'))
    const themeItem = screen.getByRole('menuitem', { name: 'Toggle theme' })
    expect(itemRoles.indexOf(radios[0])).toBe(itemRoles.indexOf(themeItem) + 1)
  })

  it.each([
    ['Subtle', 'subtle'],
    ['Bold', 'bold'],
    ['Go crazy', 'crazy'],
    ['Anime opening', 'anime'],
  ])('picking %s stores it', async (label, level) => {
    const user = userEvent.setup()
    renderTopBar()
    await openAccountMenu(user)

    await user.click(screen.getByRole('menuitemradio', { name: label }))

    expect(useUIStore.getState().animeLevel).toBe(level)
    expect(localStorage.getItem('animeEffects')).toBe(level)
    expect(stopEffects).not.toHaveBeenCalled()
  })

  it('picking Off stops effects', async () => {
    useUIStore.setState({ animeLevel: 'bold' })
    const user = userEvent.setup()
    renderTopBar()
    await openAccountMenu(user)
    expect(screen.getByRole('menuitemradio', { name: 'Bold' })).toHaveAttribute('aria-checked', 'true')

    await user.click(screen.getByRole('menuitemradio', { name: 'Off' }))

    expect(useUIStore.getState().animeLevel).toBe('off')
    expect(stopEffects).toHaveBeenCalledTimes(1)
  })

  it('the Sound switch stores its choice and keeps the menu open', async () => {
    const user = userEvent.setup()
    renderTopBar()
    await openAccountMenu(user)
    const sound = screen.getByRole('menuitemcheckbox', { name: /anime sound/i })

    await user.click(sound)

    expect(useUIStore.getState().animeSound).toBe(true)
    expect(localStorage.getItem('animeSound')).toBe('on')
    expect(sound).toHaveAttribute('aria-checked', 'true')
  })

  it('asks for the power-up effect each time the level changes to a non-Off level', async () => {
    const user = userEvent.setup()
    renderTopBar()
    await openAccountMenu(user)

    await user.click(screen.getByRole('menuitemradio', { name: 'Bold' }))
    const trigger = screen.getByRole('button', { name: 'Account menu' })
    expect(playedBesidesMenu()).toEqual([[trigger, 'fx-power-up']])

    await openAccountMenu(user)
    await user.click(screen.getByRole('menuitemradio', { name: 'Go crazy' }))
    expect(playedBesidesMenu()).toEqual([[trigger, 'fx-power-up'], [trigger, 'fx-power-up']])
  })

  it('disables the level picker under reduced motion, says why, and keeps the Sound switch working', async () => {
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

    const bold = screen.getByRole('menuitemradio', { name: 'Bold' })
    expect(bold).toHaveAttribute('data-disabled')
    expect(bold.closest('[title]')).toHaveAttribute('title', REDUCED_MOTION_TOOLTIP)
    expect(bold).toHaveAccessibleDescription(REDUCED_MOTION_TOOLTIP)
    fireEvent.click(bold)
    expect(useUIStore.getState().animeLevel).toBe('off')

    const sound = screen.getByRole('menuitemcheckbox', { name: /anime sound/i })
    expect(sound).not.toHaveAttribute('data-disabled')
    await user.click(sound)
    expect(useUIStore.getState().animeSound).toBe(true)
  })

  it('plays the theme effect at the account-menu trigger when the theme is toggled', async () => {
    const user = userEvent.setup()
    renderTopBar()
    await openAccountMenu(user)

    await user.click(screen.getByRole('menuitem', { name: 'Toggle theme' }))

    const trigger = screen.getByRole('button', { name: 'Account menu' })
    expect(playedBesidesMenu()).toEqual([[trigger, 'theme']])
  })
})
