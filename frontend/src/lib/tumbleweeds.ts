/**
 * Tumbleweeds for the Wanderer (desert) login stage, LOGIN-STAGE-MOTION slice e (ADR-023 §3.9).
 *
 * Installs `window.postboyTumbleweed()` in every build, the way `postboyClock` installs its hook:
 * no visible control, reachable from the console. Each call spawns one tumbleweed in the desert
 * that is showing (thirty quick calls fill the screen) and restarts the one whistle. With no
 * desert showing (the Duelist theme, or any page but sign-in) it returns quietly with a one-line
 * `console.info`. `WandererBackdrop` also sends a stray now and then (`useTumbleweeds`).
 *
 * The whistle is one shared audio element: each new tumbleweed restarts it from the top instead
 * of layering another copy (owner, 2026-11-14: *"restart it when a new one spawns in, instead of
 * overlapping and becoming noise"*). The clip is the film whistle's first phrase, 4.57s. If it
 * can't load or play, a short synthesized wind-and-whistle plays instead (until the desert goes;
 * the next one tries the clip again). Browsers block sound
 * until the visitor's first click, so a whistle before that is silent.
 */

export interface TumbleweedStrand {
  d: string
  width: number
  colour: string
}

export interface Tumbleweed {
  id: number
  /** Diameter in px. */
  size: number
  /** The dune it rolls along: on the mid dune it can pass behind the near one. */
  dune: 'mid' | 'near'
  /** Time to cross the screen, in ms. */
  duration: number
  /** Height of the first hop in px; later hops are lower. */
  bounce: number
  hops: number
  /** Where it rests with reduced motion, as a fraction of the stage width. */
  restAt: number
  strands: TumbleweedStrand[]
}

const STRAND_COLOURS = ['#6E4423', '#8A5A2E', '#A0743F', '#5A3519', '#B98A52']
const WHISTLE_URL = `${import.meta.env.BASE_URL}sounds/tumbleweed.mp3`

let nextId = 1

/** Draws a bramble ball in a 100 × 100 box: loose loops of twig round the centre, then crossing twigs. */
function drawStrands(): TumbleweedStrand[] {
  const strands: TumbleweedStrand[] = []
  for (let i = 0; i < 22; i++) {
    const rx = 22 + Math.random() * 22
    const ry = 14 + Math.random() * 26
    const rotation = Math.random() * 180
    const a = (rotation * Math.PI) / 180
    const ox = (Math.random() - 0.5) * 10
    const oy = (Math.random() - 0.5) * 10
    const at = (t: number) => {
      const x = rx * Math.cos(t)
      const y = ry * Math.sin(t)
      return `${(50 + ox + x * Math.cos(a) - y * Math.sin(a)).toFixed(1)} ${(50 + oy + x * Math.sin(a) + y * Math.cos(a)).toFixed(1)}`
    }
    const t0 = Math.random() * Math.PI * 2
    const span = Math.PI * (1.2 + Math.random() * 0.8)
    strands.push({
      d: `M ${at(t0)} A ${rx.toFixed(1)} ${ry.toFixed(1)} ${rotation.toFixed(0)} ${span > Math.PI ? 1 : 0} 1 ${at(t0 + span)}`,
      width: 1.1 + Math.random() * 1.3,
      colour: STRAND_COLOURS[i % STRAND_COLOURS.length],
    })
  }
  for (let i = 0; i < 10; i++) {
    const a1 = Math.random() * Math.PI * 2
    const a2 = a1 + Math.PI * (0.6 + Math.random() * 0.8)
    const r1 = 30 + Math.random() * 16
    const r2 = 30 + Math.random() * 16
    const cx = 50 + (Math.random() - 0.5) * 30
    const cy = 50 + (Math.random() - 0.5) * 30
    strands.push({
      d: `M ${(50 + r1 * Math.cos(a1)).toFixed(1)} ${(50 + r1 * Math.sin(a1)).toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${(50 + r2 * Math.cos(a2)).toFixed(1)} ${(50 + r2 * Math.sin(a2)).toFixed(1)}`,
      width: 0.9 + Math.random(),
      colour: STRAND_COLOURS[(i + 2) % STRAND_COLOURS.length],
    })
  }
  return strands
}

export function makeTumbleweed(): Tumbleweed {
  return {
    id: nextId++,
    size: 58 + Math.random() * 46,
    dune: Math.random() < 0.5 ? 'mid' : 'near',
    duration: 4200 + Math.random() * 2600,
    bounce: 26 + Math.random() * 34,
    hops: 4 + Math.floor(Math.random() * 3),
    restAt: 0.1 + Math.random() * 0.8,
    strands: drawStrands(),
  }
}

/* ---------------------------------------------------------------- the desert listening */

type Listener = (weed: Tumbleweed) => void
const listeners = new Set<Listener>()

/** A desert subscribes while it shows. Its last unsubscribe silences the whistle. */
export function subscribeTumbleweeds(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) stopWhistle()
  }
}

/** Spawns one tumbleweed in the desert showing and restarts the whistle. False when no desert shows. */
export function spawnTumbleweed(): boolean {
  if (listeners.size === 0) return false
  const weed = makeTumbleweed()
  for (const listener of listeners) listener(weed)
  playWhistle()
  return true
}

/* ---------------------------------------------------------------- the whistle */

let whistle: HTMLAudioElement | null = null
let whistleBroken = false
let warnedBlocked = false
let audioContext: AudioContext | null = null
let stopSynth: (() => void) | null = null

function playWhistle(): void {
  if (whistleBroken || typeof Audio === 'undefined') {
    playSynthWhistle()
    return
  }
  if (!whistle) {
    whistle = new Audio(WHISTLE_URL)
    whistle.preload = 'auto'
    whistle.addEventListener('error', () => {
      whistleBroken = true
    })
  }
  whistle.currentTime = 0
  const playing = whistle.play() as Promise<void> | undefined
  playing?.catch((error: unknown) => {
    // Not broken: an AbortError is our own pause() (the desert went) cutting a play() short.
    if (error instanceof DOMException && error.name === 'AbortError') return
    if (error instanceof DOMException && error.name === 'NotAllowedError') {
      // Blocked until the first click: stay silent, say why once.
      if (!warnedBlocked) {
        warnedBlocked = true
        console.info('postboyTumbleweed: the browser plays sound only after you click the page once.')
      }
      return
    }
    whistleBroken = true
    playSynthWhistle()
  })
}

/** The last desert has gone: silence the whistle and let the next desert start with a fresh one. */
function stopWhistle(): void {
  whistle?.pause()
  whistle = null
  whistleBroken = false
  stopSynth?.()
  stopSynth = null
  void audioContext?.suspend().catch(() => undefined)
}

/** The stand-in when the clip won't play: a gust of band-passed noise under a gliding whistle (1.6s). */
function playSynthWhistle(): void {
  const Context = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Context) return
  stopSynth?.() // never overlap: the new one replaces the old
  const ctx = (audioContext ??= new Context())
  // A context made before the page's first click starts suspended; wake it on every whistle so it
  // plays once the visitor has clicked (and after stopWhistle suspended it).
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined)
  const now = ctx.currentTime
  const length = 1.6

  const noise = ctx.createBufferSource()
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * length), ctx.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  noise.buffer = buffer
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = 480
  const wind = ctx.createGain()
  wind.gain.setValueAtTime(0, now)
  wind.gain.linearRampToValueAtTime(0.08, now + 0.5)
  wind.gain.linearRampToValueAtTime(0, now + length)
  noise.connect(band).connect(wind).connect(ctx.destination)

  const tone = ctx.createOscillator()
  tone.type = 'sine'
  tone.frequency.setValueAtTime(1250, now)
  tone.frequency.linearRampToValueAtTime(1900, now + 0.25)
  tone.frequency.linearRampToValueAtTime(1500, now + 0.9)
  const voice = ctx.createGain()
  voice.gain.setValueAtTime(0, now)
  voice.gain.linearRampToValueAtTime(0.06, now + 0.08)
  voice.gain.linearRampToValueAtTime(0.04, now + 0.8)
  voice.gain.linearRampToValueAtTime(0, now + 1.1)
  tone.connect(voice).connect(ctx.destination)

  noise.start(now)
  tone.start(now)
  noise.stop(now + length)
  tone.stop(now + length)
  stopSynth = () => {
    try {
      noise.stop()
      tone.stop()
    } catch {
      // already stopped
    }
  }
}

/* ---------------------------------------------------------------- the console hook */

declare global {
  interface Window {
    postboyTumbleweed?: () => void
  }
}

function installGlobalHook(): void {
  if (typeof window === 'undefined') return
  window.postboyTumbleweed = () => {
    if (!spawnTumbleweed()) {
      console.info('postboyTumbleweed: tumbleweeds live in the desert. Open the sign-in screen in the light theme to see one roll by.')
    }
  }
}

installGlobalHook()
