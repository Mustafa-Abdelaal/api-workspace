/**
 * Postboy's anime-effect sounds, ported from the Sakuga FX demo's `sound.js` (docs/plans/SAKUGA-FX-2.md
 * 4.5): WebAudio only, no files and no network. Every sound starts the instant its action
 * happens. There is no throttle, cooldown or "still playing" guard; instead each effect id owns
 * one voice (the choke): a new start fades the old voice out in 6 ms and stops it, then starts
 * at once. Different ids overlap freely. Nothing is pitched except the typing tick; every other
 * recipe is filtered noise.
 */

import type { AnimeLevel } from './setting'

type Recipe =
  | 'type'
  | 'tap'
  | 'swish'
  | 'thock'
  | 'hit'
  | 'crack'
  | 'whoosh'
  | 'impact'
  | 'impactFail'
  | 'power'
  | 'theme'
  | 'settle'
  | 'stamp'

export interface SoundOptions {
  /** response-slam: 5xx lands heavy, 4xx cracks, anything else hits. */
  status?: number
}

/** Effect id to recipe; `response-slam` picks by status. An id missing here has no sound. */
const MAP: Record<string, Recipe | ((options?: SoundOptions) => Recipe)> = {
  'type-key': 'type', 'search-key': 'type', 'type-enter': 'thock',
  // The tree hover is the haptic typing tick the owner asked to bring back (2026-11-26).
  'tree-hover': 'type', 'focus-ignite': 'tap', 'search-move': 'tap', tick: 'tap', untick: 'tap', 'send-hover': 'tap',
  'endpoint-select': 'tap', 'copy-pop': 'tap', 'row-pickup': 'tap', toast: 'tap', 'var-resolve': 'tap', 'readiness-change': 'tap',
  'token-refresh': 'tap', rename: 'tap', 'load-done': 'tap',
  'tab-switch': 'swish', 'tab-open': 'swish', 'subtab-switch': 'swish', 'folder-toggle': 'swish', 'method-change': 'swish',
  'menu-toggle': 'swish', 'dialog-close': 'swish', 'row-add': 'swish', 'step-reorder': 'swish', undo: 'swish', 'empty-appear': 'settle',
  'tab-close': 'thock', 'send-press': 'thock', save: 'thock', 'row-remove': 'thock', 'row-drop': 'thock', 'scroll-bump': 'thock',
  'send-ok': 'hit', 'search-choose': 'hit', 'run-charge': 'hit', 'step-combo': 'hit', 'streak-up': 'hit',
  'send-fail': 'crack', 'response-glitch': 'crack', 'var-missing': 'crack', 'sync-conflict': 'crack', 'run-stop': 'crack', delete: 'crack', 'step-combo-break': 'crack',
  'search-open': 'whoosh', 'dialog-open': 'whoosh', 'run-start': 'whoosh', 'env-switch': 'whoosh', 'sync-push': 'whoosh', 'sign-in': 'whoosh', 'sign-out': 'whoosh',
  'run-pass': 'impact', 'import-done': 'impact', 'run-fail': 'impactFail', 'fx-power-up': 'power', 'first-welcome': 'power',
  theme: 'theme', 'streak-break': 'settle', 'file-drop': 'stamp',
  'response-slam': (options) => ((options?.status ?? 0) >= 500 ? 'impactFail' : (options?.status ?? 0) >= 400 ? 'crack' : 'hit'),
}

/** The sound's loudness by level (Off plays like Subtle); typing keeps gain 1 at every level. */
const LEVEL_GAIN: Record<AnimeLevel, number> = { off: 0.8, subtle: 0.8, bold: 1, crazy: 1.1, anime: 1.2 }
const FIXED_LOUDNESS = new Set(['type-key', 'search-key', 'tree-hover'])

/** The loudness an effect's sound plays at; `step-combo` grows with the counter `n`. */
export function gainFor(name: string, level: AnimeLevel, n = 1): number {
  if (FIXED_LOUDNESS.has(name)) return 1
  if (name === 'step-combo') return Math.min(1.5, 0.8 + 0.12 * n)
  return LEVEL_GAIN[level]
}

function recipeFor(name: string, options?: SoundOptions): Recipe | null {
  const entry = Object.hasOwn(MAP, name) ? MAP[name] : undefined
  return typeof entry === 'function' ? entry(options) : (entry ?? null)
}

/** The recipe's name for the settings export; `by status` for the one that depends on the response. */
export function recipeName(name: string): string | null {
  const entry = Object.hasOwn(MAP, name) ? MAP[name] : undefined
  return typeof entry === 'function' ? 'by status (hit / crack / impactFail)' : (entry ?? null)
}

/** True when this effect id has a sound recipe. */
export function hasSound(name: string): boolean {
  return recipeFor(name) !== null
}

/** Ramp the old voice to silence over this long (s): fast enough to feel instant, slow enough not to click. */
const CHOKE_S = 0.006

interface Voice {
  out: GainNode
  srcs: AudioScheduledSourceNode[]
}

interface Filter {
  type: BiquadFilterType
  f: number
  /** Sweep target over the sound's length. */
  f1?: number
  q?: number
}

let ctx: AudioContext | null = null
let master: GainNode | null = null
let noiseBuffer: AudioBuffer | null = null
let volume = 0.25
let started = 0
/** Browsers keep the context suspended until a user gesture; before one, `play()` returns false. */
let unlocked = typeof navigator !== 'undefined' && navigator.userActivation?.hasBeenActive === true
const voices = new Map<string, Voice>()

/** How many voices really started (the demo's `__soundStarts`); tests read it, nothing else does. */
export function soundStartCount(): number {
  return started
}

/** Sound volume, 0–100. */
export function setVolume(percent: number): void {
  volume = Math.max(0, Math.min(1, percent / 100))
  if (master) master.gain.value = volume * 0.5
}

function ensure(): AudioContext | null {
  if (ctx) return ctx
  const Context =
    globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Context) return null
  try {
    ctx = new Context()
  } catch {
    return null
  }
  master = ctx.createGain()
  master.gain.value = volume * 0.5
  const compressor = ctx.createDynamicsCompressor()
  compressor.threshold.value = -20
  compressor.ratio.value = 8
  compressor.attack.value = 0.002
  compressor.release.value = 0.15
  master.connect(compressor)
  compressor.connect(ctx.destination)
  const length = ctx.sampleRate
  noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = noiseBuffer.getChannelData(0)
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
  return ctx
}

/**
 * Creates or resumes the audio context. Called on the first `pointerdown` or `keydown` after
 * Sound is on, and by the Sound switch itself (its click counts as the gesture).
 */
export function unlockSound(): void {
  unlocked = true
  const context = ensure()
  if (context?.state === 'suspended') context.resume().catch(() => {})
}

if (typeof window !== 'undefined') {
  const unlockOnGesture = () => {
    window.removeEventListener('pointerdown', unlockOnGesture, true)
    window.removeEventListener('keydown', unlockOnGesture, true)
    unlockSound()
  }
  if (!unlocked) {
    window.addEventListener('pointerdown', unlockOnGesture, true)
    window.addEventListener('keydown', unlockOnGesture, true)
  }
}

function choke(name: string, at: number): void {
  const old = voices.get(name)
  if (!old) return
  const gain = old.out.gain
  try {
    gain.cancelScheduledValues(at)
    gain.setValueAtTime(gain.value, at)
    gain.linearRampToValueAtTime(0, at + CHOKE_S)
  } catch {
    // Already disconnected: nothing left to silence.
  }
  for (const source of old.srcs) {
    try {
      source.stop(at + CHOKE_S + 0.002)
    } catch {
      // Already stopped: the gain ramp has silenced it.
    }
  }
  setTimeout(() => {
    try {
      old.out.disconnect()
    } catch {
      // Already gone.
    }
  }, 60)
  voices.delete(name)
}

function newVoice(name: string, context: AudioContext, gain: number): Voice {
  const out = context.createGain()
  out.gain.value = gain
  out.connect(master!)
  const voice: Voice = { out, srcs: [] }
  voices.set(name, voice)
  return voice
}

function envelope(param: AudioParam, t: number, attack: number, peak: number, duration: number): void {
  param.setValueAtTime(0.0001, t)
  param.linearRampToValueAtTime(Math.max(0.0002, peak), t + attack)
  param.exponentialRampToValueAtTime(0.0001, t + duration)
}

/** Noise through a chain of filters, shaped by a short envelope. */
function noise(voice: Voice, t: number, duration: number, filters: Filter[], peak: number, attack = 0.002): void {
  const context = ctx!
  const source = context.createBufferSource()
  source.buffer = noiseBuffer
  let node: AudioNode = source
  for (const filter of filters) {
    const biquad = context.createBiquadFilter()
    biquad.type = filter.type
    biquad.frequency.setValueAtTime(filter.f, t)
    if (filter.f1) biquad.frequency.exponentialRampToValueAtTime(filter.f1, t + duration)
    if (filter.q != null) biquad.Q.value = filter.q
    node.connect(biquad)
    node = biquad
  }
  const gain = context.createGain()
  envelope(gain.gain, t, attack, peak, duration)
  node.connect(gain)
  gain.connect(voice.out)
  source.start(t, Math.random() * 0.8)
  source.stop(t + duration + 0.03)
  voice.srcs.push(source)
}

/** The typing tick the owner liked, kept exactly: 8 ms, triangle 800 Hz (Wanderer) or square 1600 Hz (Duelist). */
function typeTick(voice: Voice, t: number, wanderer: boolean): void {
  const context = ctx!
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  oscillator.type = wanderer ? 'triangle' : 'square'
  oscillator.frequency.value = wanderer ? 800 : 1600
  oscillator.connect(gain)
  gain.connect(voice.out)
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.exponentialRampToValueAtTime(0.04, t + 0.005)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.008)
  oscillator.start(t)
  oscillator.stop(t + 0.06)
  voice.srcs.push(oscillator)
}

type RecipeFn = (voice: Voice, t: number, wanderer: boolean) => void

/** Wanderer sounds paper and brush; Duelist sounds dry HUD clicks and glass. */
const RECIPES: Record<Recipe, RecipeFn> = {
  type: (v, t, w) => typeTick(v, t, w),
  tap(v, t, w) {
    if (w) noise(v, t, 0.014, [{ type: 'bandpass', f: 2600, q: 0.9 }], 0.16)
    else {
      noise(v, t, 0.006, [{ type: 'highpass', f: 6000 }], 0.12)
      noise(v, t, 0.03, [{ type: 'bandpass', f: 7200, q: 14 }], 0.05)
    }
  },
  swish(v, t, w) {
    if (w) noise(v, t, 0.11, [{ type: 'bandpass', f: 900, f1: 2800, q: 1.3 }], 0.18, 0.03)
    else {
      noise(v, t, 0.065, [{ type: 'bandpass', f: 2400, f1: 9000, q: 5 }], 0.14, 0.004)
      noise(v, t, 0.004, [{ type: 'highpass', f: 7000 }], 0.07)
    }
  },
  thock(v, t, w) {
    if (w) {
      noise(v, t, 0.04, [{ type: 'lowpass', f: 900 }, { type: 'bandpass', f: 260, q: 1.5 }], 0.5)
      noise(v, t, 0.012, [{ type: 'bandpass', f: 1800, q: 1 }], 0.12)
    } else {
      noise(v, t, 0.022, [{ type: 'bandpass', f: 1400, q: 3 }], 0.28)
      noise(v, t, 0.005, [{ type: 'highpass', f: 8000 }], 0.1)
    }
  },
  hit(v, t, w) {
    RECIPES.thock(v, t, w)
    if (w) noise(v, t + 0.012, 0.09, [{ type: 'bandpass', f: 1800, f1: 4200, q: 1.6 }], 0.12, 0.01)
    else noise(v, t + 0.01, 0.07, [{ type: 'bandpass', f: 5200, f1: 9500, q: 9 }], 0.1, 0.003)
  },
  crack(v, t, w) {
    noise(v, t, 0.06, [{ type: 'lowpass', f: 400 }], 0.45)
    for (let i = 0; i < 5; i++) {
      const at = t + i * 0.016 + Math.random() * 0.008
      if (w) noise(v, at, 0.012, [{ type: 'bandpass', f: 2000 + Math.random() * 2500, q: 1.2 }], 0.18)
      else noise(v, at, 0.01, [{ type: 'bandpass', f: 1500 + Math.random() * 6000, q: 2 }, { type: 'highpass', f: 900 }], 0.2)
    }
  },
  whoosh(v, t, w) {
    if (w) noise(v, t, 0.28, [{ type: 'lowpass', f: 400, f1: 3600, q: 0.7 }], 0.22, 0.08)
    else {
      noise(v, t, 0.22, [{ type: 'bandpass', f: 700, f1: 7500, q: 4 }], 0.18, 0.05)
      noise(v, t + 0.18, 0.006, [{ type: 'highpass', f: 7000 }], 0.08)
    }
  },
  impact(v, t, w) {
    noise(v, t, 0.18, [{ type: 'lowpass', f: 180 }], 0.8, 0.003)
    noise(v, t, 0.3, [{ type: 'bandpass', f: 3000, f1: 600, q: 1 }], 0.16, 0.01)
    for (let i = 0; i < 4; i++) {
      const at = t + 0.06 + i * 0.05
      if (w) noise(v, at, 0.06, [{ type: 'bandpass', f: 2200 + i * 500, f1: 4500, q: 2 }], 0.09, 0.01)
      else noise(v, at, 0.04, [{ type: 'bandpass', f: 6500 + i * 600, q: 16 }], 0.07)
    }
  },
  impactFail(v, t, w) {
    noise(v, t, 0.22, [{ type: 'lowpass', f: 140 }], 0.9, 0.003)
    RECIPES.crack(v, t + 0.01, w)
  },
  power(v, t, w) {
    noise(v, t, 0.42, [{ type: 'bandpass', f: 250, f1: 6500, q: w ? 1.5 : 5 }], 0.2, 0.35)
    RECIPES.impact(v, t + 0.4, w)
  },
  theme(v, t, w) {
    RECIPES.whoosh(v, t, w)
    for (let i = 0; i < 3; i++) {
      noise(v, t + 0.2 + i * 0.05, 0.05, [{ type: 'bandpass', f: w ? 3200 : 7000, q: w ? 2 : 14 }], 0.07)
    }
  },
  // Soft settling: a streak that breaks gets no shame sound.
  settle: (v, t) => noise(v, t, 0.2, [{ type: 'lowpass', f: 1200, f1: 300 }], 0.08, 0.04),
  stamp(v, t, w) {
    noise(v, t, 0.09, [{ type: 'lowpass', f: 300 }], 0.8, 0.002)
    RECIPES.thock(v, t, w)
  },
}

/**
 * Starts the sound for effect `name` now, choking any voice of the same effect still sounding.
 * Returns false (silently) when the effect has no sound, no gesture has unlocked audio yet, or
 * the browser has no AudioContext.
 */
export function play(
  name: string,
  world: 'wanderer' | 'duelist',
  gain = 1,
  options?: SoundOptions,
): boolean {
  const recipe = recipeFor(name, options)
  if (!recipe || !unlocked) return false
  const context = ensure()
  if (!context) return false
  if (context.state === 'suspended') context.resume().catch(() => {})
  const now = context.currentTime
  choke(name, now)
  const voice = newVoice(name, context, Math.max(0, Math.min(1.6, gain)))
  try {
    RECIPES[recipe](voice, now + 0.001, world === 'wanderer')
  } catch {
    return false
  }
  started++
  const longest = recipe === 'power' ? 0.9 : recipe === 'impact' || recipe === 'impactFail' || recipe === 'theme' ? 0.5 : 0.35
  setTimeout(() => {
    if (voices.get(name) !== voice) return
    voices.delete(name)
    try {
      voice.out.disconnect()
    } catch {
      // Already gone.
    }
  }, longest * 1000 + 100)
  return true
}
