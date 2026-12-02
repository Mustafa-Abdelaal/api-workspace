import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import { toast } from 'sonner'
import App from './App'
import { useAuthStore } from '@/lib/authStore'
import { playEffect } from '@/lib/sakuga'
import { resetUIStore, useUIStore } from '@/lib/store'
import { mockUser } from '@/test/handlers'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(), stopEffects: vi.fn() }))

function renderApp() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>,
  )
}

describe('App toaster theme', () => {
  beforeEach(() => resetUIStore())

  it('follows the app theme, not the OS setting', async () => {
    useUIStore.setState({ theme: 'light' })
    renderApp()
    act(() => { toast('Saved') })
    await screen.findByText('Saved')
    const toaster = () => document.querySelector('[data-sonner-toaster]')
    expect(toaster()).toHaveAttribute('data-sonner-theme', 'light')

    act(() => useUIStore.setState({ theme: 'dark' }))
    expect(toaster()).toHaveAttribute('data-sonner-theme', 'dark')
  })
})

describe('App toast effect wiring', () => {
  beforeEach(() => {
    resetUIStore()
    vi.mocked(playEffect).mockClear()
  })

  afterEach(() => {
    act(() => {
      toast.dismiss()
      useUIStore.setState({ animeLevel: 'off' })
      useAuthStore.setState({ token: null, user: null })
    })
    vi.mocked(playEffect).mockClear()
    window.history.pushState({}, '', '/')
  })

  it('plays the toast effect through the watcher mounted by App', async () => {
    window.history.pushState({}, '', '/workspace')
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ animeLevel: 'subtle' })
    renderApp()

    act(() => {
      toast('Landing')
    })
    await screen.findByText('Landing')
    // The workspace behind the toast plays its own effects (its empty state), so only the toast calls count.
    const toastCalls = () => vi.mocked(playEffect).mock.calls.filter((call) => call[1] === 'toast')
    await waitFor(() => expect(toastCalls()).toHaveLength(1))

    const li = document.querySelector('[data-sonner-toast]')
    expect(li).toHaveTextContent('Landing')
    expect(playEffect).toHaveBeenCalledWith(li, 'toast')
  })
})
