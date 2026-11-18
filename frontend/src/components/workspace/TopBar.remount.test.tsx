import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockUser } from '@/test/handlers'
import { TopBar } from './TopBar'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

function renderTopBar() {
  return renderWithProviders(<TopBar />)
}

describe('TopBar remount', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'test-token', user: mockUser })
  })

  it('does not reopen the Keyboard shortcuts dialog on remount after a previous bump', async () => {
    const first = renderTopBar()
    act(() => {
      useUIStore.getState().triggerShortcutsDialog()
    })
    expect(await screen.findByText('Keyboard Shortcuts')).toBeInTheDocument()
    first.unmount()

    renderTopBar()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.queryByText('Keyboard Shortcuts')).not.toBeInTheDocument()
  })

  it('does not reopen Search everywhere on remount after a previous bump', async () => {
    const first = renderTopBar()
    act(() => {
      useUIStore.getState().triggerCommandPalette()
    })
    expect(await screen.findByRole('textbox', { name: /search everywhere/i })).toBeInTheDocument()
    first.unmount()

    renderTopBar()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.queryByRole('textbox', { name: /search everywhere/i })).not.toBeInTheDocument()
  })

  it('opens Search everywhere again when it is bumped after a remount', async () => {
    const first = renderTopBar()
    act(() => {
      useUIStore.getState().triggerCommandPalette()
    })
    expect(await screen.findByRole('textbox', { name: /search everywhere/i })).toBeInTheDocument()
    first.unmount()

    renderTopBar()
    act(() => {
      useUIStore.getState().triggerCommandPalette()
    })
    expect(await screen.findByRole('textbox', { name: /search everywhere/i })).toBeInTheDocument()
  })
})