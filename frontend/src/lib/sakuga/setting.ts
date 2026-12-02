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

/** One Tune it row's change; `strength` is 0–1.5 (1 = the level as played). */
export interface EffectTunePatch {
  on?: boolean
  strength?: number
}

/** `tune` with one effect's choice changed. A strength of 100 % is the default, so it is not stored. */
export function withEffectTune(tune: AnimeTune, id: string, patch: EffectTunePatch): AnimeTune {
  const next = { ...tune.effects[id], ...patch }
  if (next.strength !== undefined) {
    const strength = Math.min(1.5, Math.max(0, Math.round(next.strength * 20) / 20))
    if (strength === 1) delete next.strength
    else next.strength = strength
  }
  const effects = { ...tune.effects }
  if (next.on === undefined && next.strength === undefined) delete effects[id]
  else effects[id] = next
  return { ...tune, effects }
}

/** `tune` with one sound ticked or unticked. */
export function withSoundTune(tune: AnimeTune, id: string, on: boolean): AnimeTune {
  return { ...tune, sounds: { ...tune.sounds, [id]: on } }
}

/** `tune` with every listed sound ticked (or unticked); `null` puts the listed ones back to their defaults. Sounds not listed keep their choice. */
export function withAllSounds(tune: AnimeTune, ids: readonly string[], on: boolean | null): AnimeTune {
  const sounds = { ...tune.sounds }
  for (const id of ids) {
    if (on === null) delete sounds[id]
    else sounds[id] = on
  }
  return { ...tune, sounds }
}

export interface SakugaExportEffect {
  id: string
  /** `current` for the nine shipped effects, `new` for the rest. */
  group: 'current' | 'new'
  frequency: string
  effectDefault: boolean
}

export interface SakugaExportSound {
  id: string
  recipe: string
  soundDefault: boolean
}

export interface SakugaExportInput {
  level: AnimeLevel
  soundOn: boolean
  /** 0–100. */
  volume: number
  tune: AnimeTune
  effects: readonly SakugaExportEffect[]
  sounds: readonly SakugaExportSound[]
}

export const SAKUGA_SETTINGS_FILE = 'postboy-sakuga-settings.json'

/** The "Export settings" file: the demo's `settingsJson()` shape, so the owner can share it as a spec. */
export function buildSakugaSettings(input: SakugaExportInput) {
  const effects: Record<string, { group: string; frequency: string; enabled: boolean; strength: number }> = {}
  for (const effect of input.effects) {
    const tuned = input.tune.effects[effect.id]
    effects[effect.id] = {
      group: effect.group,
      frequency: effect.frequency,
      enabled: tuned?.on ?? effect.effectDefault,
      strength: tuned?.strength ?? 1,
    }
  }
  const sounds: Record<string, { on: boolean; recipe: string }> = {}
  for (const sound of input.sounds) {
    sounds[sound.id] = { on: input.tune.sounds[sound.id] ?? sound.soundDefault, recipe: sound.recipe }
  }
  return {
    version: 2,
    app: 'postboy-sakuga',
    level: input.level,
    stepCombo: input.tune.stepCombo,
    greenStreak: input.tune.greenStreak,
    sound: {
      enabled: input.soundOn,
      volume: input.volume / 100,
      retrigger: 'choke per effect: a new start fades the old voice out in 6 ms and starts at once',
      sounds,
    },
    effects,
  }
}
