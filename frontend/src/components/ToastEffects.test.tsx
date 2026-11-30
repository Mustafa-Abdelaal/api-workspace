import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Toaster, toast } from 'sonner'
import { ToastEffects } from './ToastEffects'
import { playEffect } from '@/lib/sakuga'
import { useUIStore } from '@/lib/store'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(), stopEffects: vi.fn() }))

function renderEffects(path = '/workspace') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Toaster />
      <ToastEffects />
    </MemoryRouter>,
  )
}

describe('ToastEffects', () => {
  beforeEach(() => {
    useUIStore.setState({ animeLevel: 'off' })
    vi.mocked(playEffect).mockClear()
  })

  afterEach(() => {
    act(() => {
      toast.dismiss()
      useUIStore.setState({ animeLevel: 'off' })
    })
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.mocked(playEffect).mockClear()
  })

  it('a new success toast plays the toast effect once on its own element', async () => {
    useUIStore.setState({ animeLevel: 'subtle' })
    renderEffects()

    act(() => {
      toast.success('Saved')
    })
    await screen.findByText('Saved')
    await waitFor(() => expect(playEffect).toHaveBeenCalledTimes(1))

    const li = document.querySelector('[data-sonner-toast]')
    expect(li).toHaveAttribute('data-type', 'success')
    expect(playEffect).toHaveBeenCalledWith(li, 'toast')
  })

  it('a new error toast plays once', async () => {
    useUIStore.setState({ animeLevel: 'subtle' })
    renderEffects()

    act(() => {
      toast.error('Failed')
    })
    await screen.findByText('Failed')
    await waitFor(() => expect(playEffect).toHaveBeenCalledTimes(1))

    const li = document.querySelector('[data-sonner-toast]')
    expect(li).toHaveAttribute('data-type', 'error')
    expect(playEffect).toHaveBeenCalledWith(li, 'toast')
  })

  it('two toasts play two effects, one each', async () => {
    useUIStore.setState({ animeLevel: 'subtle' })
    renderEffects()

    act(() => {
      toast('First')
      toast('Second')
    })
    await screen.findByText('First')
    await screen.findByText('Second')
    await waitFor(() => expect(playEffect).toHaveBeenCalledTimes(2))

    const elements = vi.mocked(playEffect).mock.calls.map(([el]) => el)
    expect(elements[0]).not.toBe(elements[1])
    expect(elements.every((el) => (el as Element | null)?.hasAttribute('data-sonner-toast'))).toBe(true)
    expect(document.querySelectorAll('[data-sonner-toast]')).toHaveLength(2)
  })

  it('a loading toast plays nothing', async () => {
    useUIStore.setState({ animeLevel: 'subtle' })
    renderEffects()

    act(() => {
      toast.loading('Working')
    })
    await screen.findByText('Working')
    await act(async () => {})
    expect(playEffect).not.toHaveBeenCalled()

    // The watcher is live: a following non-loading toast still plays.
    act(() => {
      toast.success('Done')
    })
    await waitFor(() => expect(playEffect).toHaveBeenCalledTimes(1))
    expect(document.querySelector('[data-sonner-toast][data-type="loading"]')).toBeInTheDocument()
  })

  it('a toast that was already there when the switch turns on plays nothing', async () => {
    renderEffects()
    act(() => {
      toast('Old')
    })
    await screen.findByText('Old')

    act(() => useUIStore.setState({ animeLevel: 'subtle' }))
    await act(async () => {})
    expect(playEffect).not.toHaveBeenCalled()

    act(() => {
      toast('New')
    })
    await screen.findByText('New')
    await waitFor(() => expect(playEffect).toHaveBeenCalledTimes(1))
    const newToast = [...document.querySelectorAll('[data-sonner-toast]')].find((el) =>
      el.textContent?.includes('New'),
    )
    expect(newToast).toBeInTheDocument()
    expect(playEffect).toHaveBeenCalledWith(newToast, 'toast')
  })

  it('with the switch off no observer is created and nothing plays', async () => {
    // Keep a working observer for RTL's own findBy*/waitFor polling; only count constructions.
    const OriginalObserver = window.MutationObserver
    const constructed: unknown[] = []
    class CountingObserver extends OriginalObserver {
      constructor(callback: MutationCallback) {
        super(callback)
        constructed.push(this)
      }
    }
    vi.stubGlobal('MutationObserver', CountingObserver)
    renderEffects()
    // Mounting with the switch off must not create the watcher at all.
    expect(constructed).toHaveLength(0)

    act(() => {
      toast('Hi')
    })
    await screen.findByText('Hi')
    await act(async () => {})

    expect(playEffect).not.toHaveBeenCalled()
  })

  it('switching the switch off disconnects the observer', async () => {
    useUIStore.setState({ animeLevel: 'subtle' })
    renderEffects()

    act(() => {
      toast('Before')
    })
    await waitFor(() => expect(playEffect).toHaveBeenCalledTimes(1))

    act(() => useUIStore.setState({ animeLevel: 'off' }))
    await act(async () => {})
    act(() => {
      toast('Late')
    })
    await screen.findByText('Late')
    await act(async () => {})

    expect(document.querySelectorAll('[data-sonner-toast]')).toHaveLength(2)
    expect(playEffect).toHaveBeenCalledTimes(1)
    expect(vi.mocked(playEffect).mock.calls[0][0]).toHaveTextContent('Before')
  })

  it.each(['/login', '/register'])('the sign-in route %s plays nothing', async (path) => {
    useUIStore.setState({ animeLevel: 'subtle' })
    renderEffects(path)

    act(() => {
      toast.success('Hi')
    })
    await screen.findByText('Hi')
    await act(async () => {})

    expect(playEffect).not.toHaveBeenCalled()
  })
})
