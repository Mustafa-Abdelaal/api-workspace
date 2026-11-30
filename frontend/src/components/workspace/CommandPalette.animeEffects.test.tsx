import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockUser } from '@/test/handlers'
import { stopEffects } from '@/lib/sakuga'
import { CommandPalette } from './CommandPalette'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(), stopEffects: vi.fn() }))

const REDUCED_MOTION_QUERY = {
  matches: true,
  media: '',
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  addListener: vi.fn(),
  removeListener: vi.fn(),
}

function renderPalette() {
  useAuthStore.setState({ token: 'valid-token', user: mockUser })
  const onOpenChange = vi.fn()
  const rendered = renderWithProviders(<CommandPalette open onOpenChange={onOpenChange} />)
  return { onOpenChange, ...rendered }
}

async function typeAnime(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'anime')
}

describe('CommandPalette Anime effects', () => {
  beforeEach(() => {
    resetUIStore()
    vi.mocked(stopEffects).mockClear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('Toggle anime effects turns the setting on and closes', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = renderPalette()
    await typeAnime(user)

    await user.click(await screen.findByRole('button', { name: /toggle anime effects/i }))

    expect(useUIStore.getState().animeLevel).toBe('subtle')
    expect(localStorage.getItem('animeEffects')).toBe('subtle')
    expect(stopEffects).not.toHaveBeenCalled()
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('turning it off stops effects', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ animeLevel: 'subtle' })
    renderPalette()
    await typeAnime(user)

    const row = await screen.findByRole('button', { name: /toggle anime effects/i })
    // The palette has no tick, so the row says in words whether the setting is on.
    expect(row).toHaveTextContent('On')

    await user.click(row)
    expect(useUIStore.getState().animeLevel).toBe('off')
    expect(stopEffects).toHaveBeenCalledTimes(1)
  })

  it('is listed only without reduced motion', async () => {
    const user = userEvent.setup()
    const first = renderPalette()
    await typeAnime(user)
    expect(await screen.findByRole('button', { name: /toggle anime effects/i })).toBeInTheDocument()
    first.unmount()

    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue(REDUCED_MOTION_QUERY))
    renderPalette()
    await typeAnime(user)
    expect(screen.queryByRole('button', { name: /toggle anime effects/i })).not.toBeInTheDocument()
  })
})
