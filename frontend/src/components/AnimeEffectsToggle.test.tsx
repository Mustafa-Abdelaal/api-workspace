import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AnimeEffectsToggle } from './AnimeEffectsToggle'
import { playEffect, stopEffects } from '@/lib/sakuga'
import { resetUIStore, useUIStore } from '@/lib/store'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(), stopEffects: vi.fn() }))

const ANIME_TOOLTIP = 'Anime effects (Beta): Sakuga-style hit effects on Send, Save and Workflow runs. Off by default.'
const REDUCED_MOTION_TOOLTIP = 'Unavailable: your device is set to reduce motion.'

describe('AnimeEffectsToggle', () => {
  beforeEach(() => {
    resetUIStore()
    vi.mocked(stopEffects).mockClear()
    vi.mocked(playEffect).mockClear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('is off by default and turns on', async () => {
    const user = userEvent.setup()
    render(<AnimeEffectsToggle />)
    const button = screen.getByRole('button', { name: 'Anime effects' })

    expect(button).toHaveAttribute('aria-pressed', 'false')
    expect(button.parentElement).toHaveAttribute('title', ANIME_TOOLTIP)
    expect(button).toHaveAccessibleDescription(ANIME_TOOLTIP)

    await user.click(button)
    expect(useUIStore.getState().animeLevel).toBe('subtle')
    expect(localStorage.getItem('animeEffects')).toBe('subtle')
    expect(button).toHaveAttribute('aria-pressed', 'true')
    expect(stopEffects).not.toHaveBeenCalled()
  })

  it('turning it off stops effects', async () => {
    useUIStore.setState({ animeLevel: 'subtle' })
    const user = userEvent.setup()
    render(<AnimeEffectsToggle />)
    const button = screen.getByRole('button', { name: 'Anime effects' })
    expect(button).toHaveAttribute('aria-pressed', 'true')

    await user.click(button)
    expect(useUIStore.getState().animeLevel).toBe('off')
    expect(stopEffects).toHaveBeenCalledTimes(1)
  })

  it('is disabled under reduced motion and says why', () => {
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
    // The stored flag is kept: reduced motion only shows the switch unpressed and disabled.
    useUIStore.setState({ animeLevel: 'subtle' })
    render(<AnimeEffectsToggle />)
    const button = screen.getByRole('button', { name: 'Anime effects' })

    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-pressed', 'false')
    expect(button.parentElement).toHaveAttribute('title', REDUCED_MOTION_TOOLTIP)
    expect(button).toHaveAccessibleDescription(REDUCED_MOTION_TOOLTIP)

    fireEvent.click(button)
    expect(useUIStore.getState().animeLevel).toBe('subtle')
    expect(stopEffects).not.toHaveBeenCalled()
  })

  it('turns back on at the last level used, not always Subtle', async () => {
    const user = userEvent.setup()
    render(<AnimeEffectsToggle />)
    const button = screen.getByRole('button', { name: 'Anime effects' })
    act(() => useUIStore.getState().setAnimeLevel('crazy'))

    await user.click(button)
    expect(useUIStore.getState().animeLevel).toBe('off')
    await user.click(button)
    expect(useUIStore.getState().animeLevel).toBe('crazy')
    expect(localStorage.getItem('animeEffects')).toBe('crazy')
  })

  it('asks for the power-up effect at the button when the level leaves Off', async () => {
    const user = userEvent.setup()
    render(<AnimeEffectsToggle />)
    expect(playEffect).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Anime effects' }))

    expect(playEffect).toHaveBeenCalledOnce()
    expect(playEffect).toHaveBeenCalledWith(screen.getByRole('button', { name: 'Anime effects' }), 'fx-power-up')
  })

  it('plays the theme effect when the theme changes, not on mount', () => {
    useUIStore.setState({ theme: 'light' })
    render(<AnimeEffectsToggle />)
    expect(playEffect).not.toHaveBeenCalled()

    act(() => useUIStore.getState().toggleTheme())

    expect(playEffect).toHaveBeenCalledOnce()
    expect(playEffect).toHaveBeenCalledWith(screen.getByRole('button', { name: 'Anime effects' }), 'theme')
  })
})
