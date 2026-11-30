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

  it('Anime effects: next level steps Off, Subtle, Bold, Go crazy, Anime opening and back to Off', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = renderPalette()
    const seen: string[] = [useUIStore.getState().animeLevel]
    for (let i = 0; i < 5; i++) {
      await typeAnime(user)
      await user.click(await screen.findByRole('button', { name: /anime effects: next level/i }))
      seen.push(useUIStore.getState().animeLevel)
      await user.clear(screen.getByRole('textbox', { name: /search everywhere/i }))
    }

    expect(seen).toEqual(['off', 'subtle', 'bold', 'crazy', 'anime', 'off'])
    expect(localStorage.getItem('animeEffects')).toBe('off')
    expect(onOpenChange).toHaveBeenCalledWith(false)
    // Only the step back to Off stops effects.
    expect(stopEffects).toHaveBeenCalledTimes(1)
  })

  it('the next-level row says which level is on now', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ animeLevel: 'crazy' })
    renderPalette()
    await typeAnime(user)

    expect(await screen.findByRole('button', { name: /anime effects: next level/i })).toHaveTextContent('Go crazy')
  })

  it('Toggle anime sound flips the Sound switch and closes', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = renderPalette()
    await typeAnime(user)
    const row = await screen.findByRole('button', { name: /toggle anime sound/i })
    expect(row).toHaveTextContent('Off')

    await user.click(row)

    expect(useUIStore.getState().animeSound).toBe(true)
    expect(localStorage.getItem('animeSound')).toBe('on')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('under reduced motion the level command is left out and the sound command stays', async () => {
    const user = userEvent.setup()
    const first = renderPalette()
    await typeAnime(user)
    expect(await screen.findByRole('button', { name: /anime effects: next level/i })).toBeInTheDocument()
    first.unmount()

    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue(REDUCED_MOTION_QUERY))
    renderPalette()
    await typeAnime(user)
    expect(await screen.findByRole('button', { name: /toggle anime sound/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /anime effects: next level/i })).not.toBeInTheDocument()
  })
})
