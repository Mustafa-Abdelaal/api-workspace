import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, within, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockUser } from '@/test/handlers'
import { TopBar } from './TopBar'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

function renderTopBar() {
  return renderWithProviders(<TopBar />)
}

async function openAccountMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Account menu' }))
  return screen.findByRole('menu')
}

describe('TopBar account menu — Coming from Postman', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'test-token', user: mockUser })
  })

  it('lists Coming from Postman in the help items after Keyboard shortcuts and What\'s new', async () => {
    const user = userEvent.setup()
    renderTopBar()
    const menu = await openAccountMenu(user)

    const item = screen.getByRole('menuitem', { name: 'Coming from Postman' })
    expect(item).toBeInTheDocument()

    // The help items sit together in the menu's item order: Keyboard shortcuts, What's new, then this one.
    const itemRoles = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]'))
    const shortcutsItem = screen.getByRole('menuitem', { name: 'Keyboard shortcuts' })
    const whatsNewItem = screen.getByRole('menuitem', { name: /What's new/ })
    expect(itemRoles.indexOf(whatsNewItem)).toBe(itemRoles.indexOf(shortcutsItem) + 1)
    expect(itemRoles.indexOf(item)).toBe(itemRoles.indexOf(whatsNewItem) + 1)
  })

  it('opens the word map dialog from the account menu', async () => {
    const user = userEvent.setup()
    renderTopBar()
    await openAccountMenu(user)

    await user.click(screen.getByRole('menuitem', { name: 'Coming from Postman' }))

    const dialog = await screen.findByRole('dialog', { name: 'Coming from Postman' })
    expect(within(dialog).getByRole('columnheader', { name: 'In Postboy' })).toBeInTheDocument()
    expect(within(dialog).getByText('Collection Runner')).toBeInTheDocument()
  })
})

describe('TopBar — Coming from Postman via Search everywhere trigger', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'test-token', user: mockUser })
  })

  it('opens the word map when postmanWordsDialogTrigger is bumped externally', async () => {
    renderTopBar()
    expect(screen.queryByRole('dialog', { name: 'Coming from Postman' })).not.toBeInTheDocument()

    act(() => {
      useUIStore.getState().triggerPostmanWordsDialog()
    })

    const dialog = await screen.findByRole('dialog', { name: 'Coming from Postman' })
    expect(within(dialog).getByRole('columnheader', { name: 'In Postboy' })).toBeInTheDocument()
  })

  it('does not reopen the word map on a remount for an old bump', () => {
    act(() => {
      useUIStore.getState().triggerPostmanWordsDialog()
    })

    renderTopBar()

    expect(screen.queryByRole('dialog', { name: 'Coming from Postman' })).not.toBeInTheDocument()
  })
})