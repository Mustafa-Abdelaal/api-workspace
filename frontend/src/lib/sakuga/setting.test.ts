import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_ANIME_TUNE,
  readAnimeLevel,
  readAnimeSound,
  readAnimeTune,
  readAnimeVolume,
  writeAnimeLevel,
  writeAnimeSound,
  writeAnimeTune,
  writeAnimeVolume,
} from './setting'

describe('sakuga settings', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it.each([
    ['on', 'subtle'],
    ['off', 'off'],
    ['subtle', 'subtle'],
    ['bold', 'bold'],
    ['crazy', 'crazy'],
    ['anime', 'anime'],
    ['garbage', 'off'],
    ['', 'off'],
    ['ON', 'off'],
  ])('reads the old value %j as %s', (stored, level) => {
    localStorage.setItem('animeEffects', stored)

    expect(readAnimeLevel()).toBe(level)
  })

  it('is off, silent, at volume 25 and on catalogue defaults when nothing is stored', () => {
    expect(readAnimeLevel()).toBe('off')
    expect(readAnimeSound()).toBe(false)
    expect(readAnimeVolume()).toBe(25)
    expect(readAnimeTune()).toEqual(DEFAULT_ANIME_TUNE)
  })

  it('reads off, silent and default when storage throws, and writing never throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied')
    })

    expect(readAnimeLevel()).toBe('off')
    expect(readAnimeSound()).toBe(false)
    expect(readAnimeVolume()).toBe(25)
    expect(readAnimeTune()).toEqual(DEFAULT_ANIME_TUNE)
    expect(() => {
      writeAnimeLevel('bold')
      writeAnimeSound(true)
      writeAnimeVolume(40)
      writeAnimeTune(DEFAULT_ANIME_TUNE)
    }).not.toThrow()
  })

  it('round-trips the level, sound, volume and Tune JSON', () => {
    const tune = {
      effects: { 'send-ok': { on: false, strength: 0.5 }, 'tab-switch': { strength: 1.5 } },
      sounds: { 'tree-hover': false, 'send-ok': true },
      stepCombo: false,
      greenStreak: true,
    }

    writeAnimeLevel('crazy')
    writeAnimeSound(true)
    writeAnimeVolume(70)
    writeAnimeTune(tune)

    expect(localStorage.getItem('animeEffects')).toBe('crazy')
    expect(localStorage.getItem('animeSound')).toBe('on')
    expect(localStorage.getItem('animeSoundVolume')).toBe('70')
    expect(readAnimeLevel()).toBe('crazy')
    expect(readAnimeSound()).toBe(true)
    expect(readAnimeVolume()).toBe(70)
    expect(readAnimeTune()).toEqual(tune)
  })

  it('clamps the volume to 0–100 and reads a bad volume as the default', () => {
    writeAnimeVolume(250)
    expect(readAnimeVolume()).toBe(100)
    writeAnimeVolume(-5)
    expect(readAnimeVolume()).toBe(0)
    localStorage.setItem('animeSoundVolume', 'loud')
    expect(readAnimeVolume()).toBe(25)
    localStorage.setItem('animeSoundVolume', '')
    expect(readAnimeVolume()).toBe(25)
  })

  it('reads broken or hand-edited Tune JSON as the defaults, keeping only well-formed entries', () => {
    localStorage.setItem('animeTune', '{not json')
    expect(readAnimeTune()).toEqual(DEFAULT_ANIME_TUNE)

    localStorage.setItem('animeTune', '[1,2]')
    expect(readAnimeTune()).toEqual(DEFAULT_ANIME_TUNE)

    localStorage.setItem(
      'animeTune',
      JSON.stringify({
        effects: { a: { on: 'yes', strength: 9 }, b: 5, c: { strength: -2 } },
        sounds: { a: true, b: 'loud' },
        stepCombo: 'no',
      }),
    )
    expect(readAnimeTune()).toEqual({
      effects: { a: { strength: 1.5 }, c: { strength: 0 } },
      sounds: { a: true },
      stepCombo: true,
      greenStreak: true,
    })
  })
})
