import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createRef } from 'react'
import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockUser } from '@/test/handlers'
import { WHATS_NEW, WHATS_NEW_SEEN_KEY } from '@/lib/whatsNew'
import { AccountMenu } from './AccountMenu'
import { playEffect, stopEffects } from '@/lib/sakuga'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(), stopEffects: vi.fn() }))

function renderMenu(overrides: Partial<React.ComponentProps<typeof AccountMenu>> = {}, route = '/') {
  const props = { triggerRef: createRef<HTMLButtonElement>(), onOpenShortcuts: vi.fn(), onLogout: vi.fn(), isLoggingOut: false, ...overrides }
  const { queryClient } = renderWithProviders(<AccountMenu {...props} />, {
    routerProps: { initialEntries: [route] },
  })
  return { ...props, queryClient }
}

async function openMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Account menu' }))
  return screen.findByRole('menu')
}

describe('AccountMenu', () => {
  beforeEach(() => {
    resetUIStore()
    localStorage.removeItem(WHATS_NEW_SEEN_KEY)
    vi.mocked(playEffect).mockClear()
    useAuthStore.setState({ token: 'test-token', user: mockUser })
  })

  it('renders nothing without a signed-in user', () => {
    useAuthStore.setState({ token: null, user: null })
    renderMenu()
    expect(screen.queryByRole('button', { name: 'Account menu' })).not.toBeInTheDocument()
  })

  it('shows the email on the trigger and lists every item', async () => {
    const user = userEvent.setup()
    renderMenu()
    expect(screen.getByRole('button', { name: 'Account menu' })).toHaveAttribute('title', mockUser.email)
    await openMenu(user)

    expect(screen.getAllByText(mockUser.email).length).toBeGreaterThan(0)
    expect(screen.getByRole('menuitem', { name: 'Profile' })).toHaveAttribute('href', '/profile')
    expect(screen.getByRole('menuitem', { name: 'Refresh all data' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Toggle theme' })).toBeInTheDocument()
    expect(screen.getByText('Anime effects')).toBeInTheDocument()
    expect(screen.getByRole('menuitemradio', { name: 'Subtle' })).toBeInTheDocument()
    expect(screen.getByRole('menuitemcheckbox', { name: 'Anime sound' })).toBeInTheDocument()
    expect(screen.getByRole('menuitemcheckbox', { name: 'Preview tabs' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Coming from Postman' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Keyboard shortcuts' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Log out' })).toBeInTheDocument()
  })

  it('dots the avatar and the What\'s new item while the list has not been opened', async () => {
    const user = userEvent.setup()
    renderMenu()
    expect(screen.getByTestId('whats-new-dot')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Account menu' })).toHaveAccessibleDescription('unread')

    await openMenu(user)
    // The dot is decorative; the item's name carries the same fact for screen readers.
    expect(screen.getByRole('menuitem', { name: /What's new.*unread/ })).toBeInTheDocument()
    expect(screen.getByTestId('whats-new-item-dot')).toBeInTheDocument()
  })

  it('shows no dot once the newest entry has been seen in this browser', async () => {
    localStorage.setItem(WHATS_NEW_SEEN_KEY, WHATS_NEW[0].id)
    const user = userEvent.setup()
    renderMenu()
    expect(screen.queryByTestId('whats-new-dot')).not.toBeInTheDocument()

    await openMenu(user)
    // With nothing unseen the item has no sr-only "(unread)", so its name is exactly the label.
    expect(screen.getByRole('menuitem', { name: "What's new" })).toBeInTheDocument()
    expect(screen.queryByTestId('whats-new-item-dot')).not.toBeInTheDocument()
  })

  it('opening What\'s new shows the list, records the newest id and clears the dots', async () => {
    const user = userEvent.setup()
    renderMenu()
    await openMenu(user)
    await user.click(screen.getByRole('menuitem', { name: /What's new/ }))

    expect(await screen.findByRole('dialog', { name: "What's new" })).toBeInTheDocument()
    expect(localStorage.getItem(WHATS_NEW_SEEN_KEY)).toBe(WHATS_NEW[0].id)
    expect(screen.queryByTestId('whats-new-dot')).not.toBeInTheDocument()

    // The item's dot is gone for this session, not only while the menu is unmounted.
    await user.click(screen.getByRole('button', { name: /close/i }))
    await openMenu(user)
    expect(screen.queryByTestId('whats-new-item-dot')).not.toBeInTheDocument()
  })

  it('marks the Profile item as the current page only on /profile', async () => {
    const user = userEvent.setup()
    renderMenu({}, '/profile')
    await openMenu(user)
    expect(screen.getByRole('menuitem', { name: 'Profile' })).toHaveAttribute('aria-current', 'page')
  })

  it('does not mark the Profile item as current on other pages', async () => {
    const user = userEvent.setup()
    renderMenu({}, '/admin/users')
    await openMenu(user)
    expect(screen.getByRole('menuitem', { name: 'Profile' })).not.toHaveAttribute('aria-current')
  })

  it('Log out calls onLogout', async () => {
    const user = userEvent.setup()
    const { onLogout } = renderMenu()
    await openMenu(user)
    await user.click(screen.getByRole('menuitem', { name: 'Log out' }))
    expect(onLogout).toHaveBeenCalledTimes(1)
  })

  it('Keyboard shortcuts calls onOpenShortcuts', async () => {
    const user = userEvent.setup()
    const { onOpenShortcuts } = renderMenu()
    await openMenu(user)
    await user.click(screen.getByRole('menuitem', { name: 'Keyboard shortcuts' }))
    expect(onOpenShortcuts).toHaveBeenCalledTimes(1)
  })

  it('Toggle theme flips the theme in the UI store', async () => {
    const user = userEvent.setup()
    renderMenu()
    const before = useUIStore.getState().theme
    await openMenu(user)
    await user.click(screen.getByRole('menuitem', { name: 'Toggle theme' }))
    expect(useUIStore.getState().theme).not.toBe(before)
    useUIStore.setState({ theme: before })
  })

  it('Refresh all data invalidates every query', async () => {
    const user = userEvent.setup()
    const { queryClient } = renderMenu()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    await openMenu(user)
    await user.click(screen.getByRole('menuitem', { name: 'Refresh all data' }))
    expect(invalidate).toHaveBeenCalledTimes(1)
  })

  it('shows "Logging out…" and disables the trigger while logging out', () => {
    renderMenu({ isLoggingOut: true })
    expect(screen.getByRole('button', { name: 'Logging out…' })).toBeDisabled()
  })

  it('plays the theme effect at the account button when the theme changes, not on mount', () => {
    useUIStore.setState({ theme: 'light' })
    renderMenu()
    expect(playEffect).not.toHaveBeenCalled()

    act(() => useUIStore.getState().toggleTheme())

    expect(playEffect).toHaveBeenCalledOnce()
    expect(playEffect).toHaveBeenCalledWith(screen.getByRole('button', { name: 'Account menu' }), 'theme')
  })

  it('asks for the power-up effect at the account button when the level leaves Off', async () => {
    const user = userEvent.setup()
    renderMenu()
    expect(playEffect).not.toHaveBeenCalled()

    await openMenu(user)
    await user.click(screen.getByRole('menuitemradio', { name: 'Subtle' }))

    expect(useUIStore.getState().animeLevel).toBe('subtle')
    expect(playEffect).toHaveBeenCalledWith(screen.getByRole('button', { name: 'Account menu' }), 'fx-power-up')
  })

  it('picking Off stops effects and the stored level is kept', async () => {
    useUIStore.setState({ animeLevel: 'subtle' })
    const user = userEvent.setup()
    renderMenu()
    await openMenu(user)
    await user.click(screen.getByRole('menuitemradio', { name: 'Off' }))
    expect(useUIStore.getState().animeLevel).toBe('off')
    expect(stopEffects).toHaveBeenCalledTimes(1)
  })

  it('disables the level picker under reduced motion and says why', async () => {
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
    renderMenu()
    await openMenu(user)
    const level = screen.getByRole('menuitemradio', { name: 'Subtle' })
    expect(level).toHaveAttribute('aria-disabled', 'true')
    expect(level).toHaveAccessibleDescription('Unavailable: your device is set to reduce motion.')
    vi.unstubAllGlobals()
  })
})
