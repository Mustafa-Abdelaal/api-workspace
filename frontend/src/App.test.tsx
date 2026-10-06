import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import { toast } from 'sonner'
import App from './App'
import { resetUIStore, useUIStore } from '@/lib/store'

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
