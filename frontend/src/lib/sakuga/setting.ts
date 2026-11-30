/**
 * The per-browser "anime effects" preferences, stored like the theme: the level, the sound
 * switch, the sound volume and the Tune choices. Every read and write sits in try/catch, so a
 * browser that refuses storage keeps the setting for this page load only.
 */

export const ANIME_EFFECTS_KEY = 'animeEffects'
export const ANIME_SOUND_KEY = 'animeSound'
export const ANIME_VOLUME_KEY = 'animeSoundVolume'
export const ANIME_TUNE_KEY = 'animeTune'

export const ANIME_LEVELS = ['off', 'subtle', 'bold', 'crazy', 'anime'] as const
export type AnimeLevel = (typeof ANIME_LEVELS)[number]

/** What each level is called in the account menu, Search everywhere and the Profile page. */
export const ANIME_LEVEL_LABELS: Record<AnimeLevel, string> = {
  off: 'Off',
  subtle: 'Subtle',
  bold: 'Bold',
  crazy: 'Go crazy',
  anime: 'Anime opening',
}

/** The level after `level` in picker order, wrapping from Anime opening back to Off. */
export function nextAnimeLevel(level: AnimeLevel): AnimeLevel {
  return ANIME_LEVELS[(ANIME_LEVELS.indexOf(level) + 1) % ANIME_LEVELS.length]
}

export const DEFAULT_ANIME_VOLUME = 25

/** The user's Tune it choices; anything missing means the effect's or sound's catalogue default. */
export interface AnimeTune {
  /** Per effect id: ticked or not, and strength 0–1.5 (1 = 100 %). */
  effects: Record<string, { on?: boolean; strength?: number }>
  /** Per effect id: sound on or off. */
  sounds: Record<string, boolean>
  stepCombo: boolean
  greenStreak: boolean
}

export const DEFAULT_ANIME_TUNE: AnimeTune = {
  effects: {},
  sounds: {},
  stepCombo: true,
  greenStreak: true,
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // A browser that refuses storage keeps the setting for this page load only.
  }
}

/** `'on'` (the old switch) reads as `subtle`; anything unreadable reads as `off`. */
export function readAnimeLevel(): AnimeLevel {
  const raw = read(ANIME_EFFECTS_KEY)
  if (raw === 'on') return 'subtle'
  return (ANIME_LEVELS as readonly string[]).includes(raw ?? '') ? (raw as AnimeLevel) : 'off'
}

export function writeAnimeLevel(level: AnimeLevel): void {
  write(ANIME_EFFECTS_KEY, level)
}

export function readAnimeSound(): boolean {
  return read(ANIME_SOUND_KEY) === 'on'
}

export function writeAnimeSound(on: boolean): void {
  write(ANIME_SOUND_KEY, on ? 'on' : 'off')
}

export function readAnimeVolume(): number {
  const raw = read(ANIME_VOLUME_KEY)
  const value = raw === null || raw.trim() === '' ? NaN : Number(raw)
  return Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : DEFAULT_ANIME_VOLUME
}

export function writeAnimeVolume(volume: number): void {
  write(ANIME_VOLUME_KEY, String(Math.min(100, Math.max(0, Math.round(volume)))))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Keeps only well-formed entries, so a hand-edited or old value never breaks the engine. */
export function parseAnimeTune(raw: unknown): AnimeTune {
  const tune: AnimeTune = { effects: {}, sounds: {}, stepCombo: true, greenStreak: true }
  if (!isRecord(raw)) return tune
  if (isRecord(raw.effects)) {
    for (const [id, entry] of Object.entries(raw.effects)) {
      if (!isRecord(entry)) continue
      const next: { on?: boolean; strength?: number } = {}
      if (typeof entry.on === 'boolean') next.on = entry.on
      if (typeof entry.strength === 'number' && Number.isFinite(entry.strength)) {
        next.strength = Math.min(1.5, Math.max(0, entry.strength))
      }
      tune.effects[id] = next
    }
  }
  if (isRecord(raw.sounds)) {
    for (const [id, on] of Object.entries(raw.sounds)) if (typeof on === 'boolean') tune.sounds[id] = on
  }
  if (typeof raw.stepCombo === 'boolean') tune.stepCombo = raw.stepCombo
  if (typeof raw.greenStreak === 'boolean') tune.greenStreak = raw.greenStreak
  return tune
}

export function readAnimeTune(): AnimeTune {
  const raw = read(ANIME_TUNE_KEY)
  if (raw === null) return parseAnimeTune(null)
  try {
    return parseAnimeTune(JSON.parse(raw))
  } catch {
    return parseAnimeTune(null)
  }
}

export function writeAnimeTune(tune: AnimeTune): void {
  write(ANIME_TUNE_KEY, JSON.stringify(tune))
}
