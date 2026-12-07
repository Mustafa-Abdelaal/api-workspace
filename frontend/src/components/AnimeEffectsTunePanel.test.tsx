import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { AnimeEffectsTunePanel } from './AnimeEffectsTunePanel'
import { playEffect } from '@/lib/sakuga'
import { play } from '@/lib/sakuga/sound'
import { resetUIStore, useUIStore } from '@/lib/store'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(), stopEffects: vi.fn() }))
vi.mock('sonner', () => ({ toast: { success: vi.fn() } }))

vi.mock('@/lib/sakuga/sound', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/sakuga/sound')>()),
  play: vi.fn(() => true),
  unlockSound: vi.fn(),
}))

// Plan section 3: 65 effects (7 constant, 35 often, 23 rare) minus the parked sync conflict (rare, with a sound);
// every effect has a sound except two "often" ones.
const EFFECT_COUNTS = { Constant: 7, Often: 35, Rare: 22 }
const SOUND_COUNTS = { Constant: 7, Often: 33, Rare: 22 }

describe('AnimeEffectsTunePanel', () => {
  beforeEach(() => {
    resetUIStore()
    vi.mocked(play).mockClear()
    vi.mocked(playEffect).mockClear()
    vi.mocked(toast.success).mockClear()
    document.documentElement.classList.remove('dark')
  })

  afterEach(() => {
    document.documentElement.classList.remove('dark')
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('lists every effect and sound in frequency groups with the planned counts, without the parked sync conflict', () => {
    render(<AnimeEffectsTunePanel />)
    const effects = screen.getByRole('region', { name: 'Effects' })
    const sounds = screen.getByRole('region', { name: 'Sounds' })

    expect(within(effects).getAllByRole('slider')).toHaveLength(64)
    expect(within(sounds).getAllByRole('button', { name: /^Play .* sound$/ })).toHaveLength(62)
    expect(screen.queryByText('Sync conflict')).not.toBeInTheDocument()
    for (const [label, n] of Object.entries(EFFECT_COUNTS)) expect(within(effects).getByText(`${label} (${n})`)).toBeInTheDocument()
    for (const [label, n] of Object.entries(SOUND_COUNTS)) expect(within(sounds).getByText(`${label} (${n})`)).toBeInTheDocument()
  })

  it('every strength slider is the shared themed one', () => {
    render(<AnimeEffectsTunePanel />)
    const effects = within(screen.getByRole('region', { name: 'Effects' }))

    const sliders = effects.getAllByRole('slider')
    expect(sliders).toHaveLength(64)
    for (const slider of sliders) expect(slider.closest('[data-slot="slider"]')).not.toBeNull()
  })

  it('starts at the catalogue defaults', () => {
    render(<AnimeEffectsTunePanel />)

    const effects = within(screen.getByRole('region', { name: 'Effects' }))
    expect(effects.getByRole('checkbox', { name: 'Request succeeded' })).toBeChecked()
    expect(effects.getByRole('checkbox', { name: 'Key typed' })).not.toBeChecked()
    expect(screen.getByRole('slider', { name: 'Request succeeded strength' })).toHaveValue('100')
    expect(screen.getByRole('checkbox', { name: 'Step combo' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Green streak' })).toBeChecked()
  })

  it('unticking an effect stores false, and ticking one that is off by default stores true', async () => {
    const user = userEvent.setup()
    render(<AnimeEffectsTunePanel />)
    const effects = within(screen.getByRole('region', { name: 'Effects' }))

    await user.click(effects.getByRole('checkbox', { name: 'Request succeeded' }))
    await user.click(effects.getByRole('checkbox', { name: 'Key typed' }))

    expect(useUIStore.getState().animeTune.effects['send-ok']).toEqual({ on: false })
    expect(useUIStore.getState().animeTune.effects['type-key']).toEqual({ on: true })
    expect(JSON.parse(localStorage.getItem('animeTune') ?? '{}').effects['send-ok']).toEqual({ on: false })
    expect(effects.getByRole('slider', { name: 'Request succeeded strength' })).toBeDisabled()
  })

  it('clicking an effect name toggles it', async () => {
    const user = userEvent.setup()
    render(<AnimeEffectsTunePanel />)

    await user.click(within(screen.getByRole('region', { name: 'Effects' })).getByText('Request succeeded'))

    expect(useUIStore.getState().animeTune.effects['send-ok']).toEqual({ on: false })
  })

  it('the strength slider stores a fraction, and 100 % is the stored default again', () => {
    render(<AnimeEffectsTunePanel />)
    const slider = screen.getByRole('slider', { name: 'Request succeeded strength' })

    fireEvent.change(slider, { target: { value: '0' } })
    expect(useUIStore.getState().animeTune.effects['send-ok']).toEqual({ strength: 0 })
    expect(slider).toHaveAttribute('aria-valuetext', '0 percent')

    fireEvent.change(slider, { target: { value: '150' } })
    expect(useUIStore.getState().animeTune.effects['send-ok']).toEqual({ strength: 1.5 })

    fireEvent.change(slider, { target: { value: '100' } })
    expect(useUIStore.getState().animeTune.effects['send-ok']).toBeUndefined()
  })

  it('a sound checkbox stores its choice', async () => {
    const user = userEvent.setup()
    render(<AnimeEffectsTunePanel />)
    const sounds = within(screen.getByRole('region', { name: 'Sounds' }))

    await user.click(sounds.getByRole('checkbox', { name: 'Workflow passed sound' }))
    await user.click(sounds.getByRole('checkbox', { name: 'Request succeeded sound' }))

    expect(useUIStore.getState().animeTune.sounds).toEqual({ 'run-pass': false, 'send-ok': true })
  })

  it('Play auditions that sound even while Sound is off and the sound is unticked', async () => {
    const user = userEvent.setup()
    render(<AnimeEffectsTunePanel />)

    await user.click(screen.getByRole('button', { name: 'Play Request succeeded sound' }))
    await user.click(screen.getByRole('button', { name: 'Play Response arrived sound' }))

    expect(useUIStore.getState().animeSound).toBe(false)
    expect(play).toHaveBeenNthCalledWith(1, 'send-ok', 'wanderer', expect.any(Number), undefined)
    expect(play).toHaveBeenNthCalledWith(2, 'response-slam', 'wanderer', expect.any(Number), { status: 200 })
  })

  it('Play sounds the Duelist version in the dark theme', async () => {
    document.documentElement.classList.add('dark')
    const user = userEvent.setup()
    render(<AnimeEffectsTunePanel />)

    await user.click(screen.getByRole('button', { name: 'Play Request succeeded sound' }))

    expect(play).toHaveBeenCalledWith('send-ok', 'duelist', expect.any(Number), undefined)
  })

  it('All on, All off and Defaults set every sound at once', async () => {
    const user = userEvent.setup()
    render(<AnimeEffectsTunePanel />)

    await user.click(screen.getByRole('button', { name: 'All on' }))
    expect(Object.keys(useUIStore.getState().animeTune.sounds)).toHaveLength(62)
    expect(Object.values(useUIStore.getState().animeTune.sounds).every(Boolean)).toBe(true)

    await user.click(screen.getByRole('button', { name: 'All off' }))
    expect(Object.values(useUIStore.getState().animeTune.sounds).some(Boolean)).toBe(false)

    await user.click(screen.getByRole('button', { name: 'Defaults' }))
    expect(useUIStore.getState().animeTune.sounds).toEqual({})
  })

  it('the step combo and green streak switches store their choice', async () => {
    const user = userEvent.setup()
    render(<AnimeEffectsTunePanel />)

    await user.click(screen.getByRole('checkbox', { name: 'Step combo' }))
    await user.click(screen.getByText('Green streak'))

    expect(useUIStore.getState().animeTune).toMatchObject({ stepCombo: false, greenStreak: false })
  })

  it('Reset puts every choice back to its default', async () => {
    const user = userEvent.setup()
    render(<AnimeEffectsTunePanel />)
    await user.click(screen.getByRole('checkbox', { name: 'Step combo' }))
    await user.click(within(screen.getByRole('region', { name: 'Effects' })).getByRole('checkbox', { name: 'Request succeeded' }))
    fireEvent.change(screen.getByRole('slider', { name: 'Saved strength' }), { target: { value: '50' } })
    await user.click(screen.getByRole('button', { name: 'All on' }))

    await user.click(screen.getByRole('button', { name: 'Reset' }))

    expect(useUIStore.getState().animeTune).toEqual({ effects: {}, sounds: {}, stepCombo: true, greenStreak: true })
    expect(screen.getByRole('checkbox', { name: 'Step combo' })).toBeChecked()
    expect(screen.getByRole('slider', { name: 'Saved strength' })).toHaveValue('100')
  })

  it('Export settings downloads postboy-sakuga-settings.json with the demo shape', async () => {
    const user = userEvent.setup()
    let blob: Blob | undefined
    const createObjectURL = vi.fn((b: Blob) => {
      blob = b
      return 'blob:tune'
    })
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL: vi.fn() })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    useUIStore.getState().setAnimeLevel('bold')
    render(<AnimeEffectsTunePanel />)
    await user.click(screen.getByRole('checkbox', { name: 'Step combo' }))
    fireEvent.change(screen.getByRole('slider', { name: 'Saved strength' }), { target: { value: '50' } })

    await user.click(screen.getByRole('button', { name: 'Export settings' }))

    expect(click).toHaveBeenCalledTimes(1)
    expect(click.mock.contexts[0]).toHaveProperty('download', 'postboy-sakuga-settings.json')
    const exported = JSON.parse(await blob!.text())
    expect(exported).toMatchObject({ app: 'postboy-sakuga', version: 2, level: 'bold', stepCombo: false, greenStreak: true })
    expect(Object.keys(exported.effects)).toHaveLength(64)
    expect(exported.effects.save).toEqual({ group: 'current', frequency: 'often', enabled: true, strength: 0.5 })
    expect(Object.keys(exported.sound.sounds)).toHaveLength(62)
    expect(exported.sound.sounds['run-pass']).toEqual({ on: true, recipe: 'impact' })
    expect(exported.sound).toMatchObject({ enabled: false, volume: 0.25 })
  })

  it('names the level an effect needs while the user is below it, and drops the marker once they reach it', () => {
    useUIStore.getState().setAnimeLevel('subtle')
    render(<AnimeEffectsTunePanel />)
    const typing = within(screen.getByTestId('effect-row-type-key'))

    expect(typing.getByText(/^Bold\+/)).toHaveAttribute('title', "Plays from Bold up; you're on Subtle.")
    expect(within(screen.getByTestId('effect-row-send-ok')).queryByText(/\+/)).not.toBeInTheDocument()

    act(() => useUIStore.getState().setAnimeLevel('bold'))

    expect(typing.queryByText(/^Bold\+/)).not.toBeInTheDocument()
  })

  it('shows Sound off beside the Sounds heading until Sound is on', () => {
    render(<AnimeEffectsTunePanel />)
    const sounds = within(screen.getByRole('region', { name: 'Sounds' }))

    expect(sounds.getByText(/^Sound off/)).toHaveAttribute('title', 'Your picks are kept; turn Sound on above to hear them.')

    act(() => useUIStore.getState().setAnimeSound(true))

    expect(sounds.queryByText(/^Sound off/)).not.toBeInTheDocument()
  })

  it('Preview plays that effect on its button, forced, at the current level', async () => {
    const user = userEvent.setup()
    useUIStore.getState().setAnimeLevel('crazy')
    render(<AnimeEffectsTunePanel />)

    await user.click(screen.getByRole('button', { name: 'Preview Request succeeded' }))

    expect(playEffect).toHaveBeenCalledWith(
      screen.getByRole('button', { name: 'Preview Request succeeded' }),
      'send-ok',
      { force: true, level: 'crazy' },
    )
  })

  it('Preview uses the effect\'s own minimum level when the user is below it or Off', async () => {
    const user = userEvent.setup()
    render(<AnimeEffectsTunePanel />)

    await user.click(screen.getByRole('button', { name: 'Preview Key typed' }))
    await user.click(screen.getByRole('button', { name: 'Preview Request succeeded' }))

    expect(playEffect).toHaveBeenNthCalledWith(1, expect.anything(), 'type-key', { force: true, level: 'bold' })
    expect(playEffect).toHaveBeenNthCalledWith(2, expect.anything(), 'send-ok', { force: true, level: 'subtle' })
  })

  it('Preview is disabled when the device is set to reduce motion', () => {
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
    render(<AnimeEffectsTunePanel />)

    expect(screen.getByRole('button', { name: 'Preview Request succeeded' })).toBeDisabled()
    // Sound is independent of motion.
    expect(screen.getByRole('button', { name: 'Play Request succeeded sound' })).toBeEnabled()
  })

  it('Filter narrows both lists by name and updates the group counts', async () => {
    const user = userEvent.setup()
    render(<AnimeEffectsTunePanel />)

    await user.type(screen.getByRole('searchbox', { name: 'Filter by name' }), 'workflow')

    const effects = within(screen.getByRole('region', { name: 'Effects' }))
    expect(effects.getByRole('checkbox', { name: 'Workflow passed' })).toBeInTheDocument()
    expect(effects.queryByRole('checkbox', { name: 'Request succeeded' })).not.toBeInTheDocument()
    expect(effects.queryByText(/^Constant/)).not.toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Sounds' })).getByRole('checkbox', { name: 'Workflow passed sound' })).toBeInTheDocument()
  })

  it('while a filter is typed, All on, All off and Defaults act on the shown sounds only', async () => {
    const user = userEvent.setup()
    render(<AnimeEffectsTunePanel />)
    await user.type(screen.getByRole('searchbox', { name: 'Filter by name' }), 'workflow')
    const shown = ['run-charge', 'run-pass', 'run-fail', 'run-start', 'step-reorder', 'run-stop']

    await user.click(screen.getByRole('button', { name: 'All off' }))

    const sounds = useUIStore.getState().animeTune.sounds
    expect(Object.values(sounds).some(Boolean)).toBe(false)
    expect(Object.keys(sounds).sort()).toEqual([...shown].sort())
    expect(Object.keys(sounds).every((id) => shown.includes(id))).toBe(true)

    await user.click(screen.getByRole('button', { name: 'All on' }))
    expect(Object.values(useUIStore.getState().animeTune.sounds).every(Boolean)).toBe(true)
    expect(useUIStore.getState().animeTune.sounds['send-ok']).toBeUndefined()

    await user.click(screen.getByRole('button', { name: 'Defaults' }))
    expect(useUIStore.getState().animeTune.sounds).toEqual({})
  })

  it('a filter that matches nothing shows No matches instead of empty lists', async () => {
    const user = userEvent.setup()
    render(<AnimeEffectsTunePanel />)

    await user.type(screen.getByRole('searchbox', { name: 'Filter by name' }), 'zzzz')

    expect(screen.getByText('No matches')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Sounds' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Effects' })).not.toBeInTheDocument()
  })

  it('Reset shows an Undo toast that brings the choices back', async () => {
    const user = userEvent.setup()
    render(<AnimeEffectsTunePanel />)
    await user.click(screen.getByRole('checkbox', { name: 'Step combo' }))

    await user.click(screen.getByRole('button', { name: 'Reset' }))

    expect(useUIStore.getState().animeTune.stepCombo).toBe(true)
    expect(toast.success).toHaveBeenCalledTimes(1)
    const options = vi.mocked(toast.success).mock.calls[0][1] as { action: { label: string; onClick: (e: unknown) => void } }
    expect(options.action.label).toBe('Undo')

    act(() => options.action.onClick({ currentTarget: document.body }))

    expect(useUIStore.getState().animeTune.stepCombo).toBe(false)
  })

  it('sound checkboxes are named apart from the effect checkboxes', () => {
    render(<AnimeEffectsTunePanel />)

    expect(screen.getAllByRole('checkbox', { name: 'Request succeeded' })).toHaveLength(1)
    expect(screen.getAllByRole('checkbox', { name: 'Request succeeded sound' })).toHaveLength(1)
  })
})
