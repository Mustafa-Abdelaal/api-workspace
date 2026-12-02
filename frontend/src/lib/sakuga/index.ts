import { useUIStore } from '@/lib/store'
import type { AnimeLevel } from './setting'
import { EFFECTS, isEffectKind, levelRank, type EffectKind, type Level, type PlayOptions } from './registry'

export type { EffectKind, PlayOptions }
export { EFFECTS }

type EngineModule = typeof import('./engine')
type SoundModule = typeof import('./sound')

let enginePromise: Promise<EngineModule> | undefined
let engineModule: EngineModule | undefined
let soundPromise: Promise<SoundModule> | undefined
let soundModule: SoundModule | undefined
/** When each effect last played visually (ms), for `minGap`. */
const lastPlayed = new Map<EffectKind, number>()

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

/** Stops any effect that is playing. Never loads the engine. */
export function stopEffects(): void {
  engineModule?.teardown()
}

/** Where an effect plays: the centre of an element, or a viewport point (the caret, a pointer). */
export type EffectTarget = Element | { x: number; y: number } | null

function startSound(kind: EffectKind, level: Level, options: PlayOptions): void {
  const { animeVolume } = useUIStore.getState()
  const world = document.documentElement.classList.contains('dark') ? 'duelist' : 'wanderer'
  const begin = (sound: SoundModule) => {
    sound.setVolume(animeVolume)
    sound.play(kind, world, sound.gainFor(kind, level, options.n), options)
  }
  // Once loaded the sound starts in this very call; only the first one waits for the chunk.
  if (soundModule) begin(soundModule)
  else {
    soundPromise ??= import('./sound')
    void soundPromise.then((sound) => {
      soundModule = sound
      begin(sound)
    }, () => undefined)
  }
}

/**
 * Plays one effect at `target`. Callers never await it; the promise exists only so tests can,
 * and an effect never throws into the caller. The order of checks is the plan's section 4.6:
 * the sound is decided before the visual, and no visual rate limit applies to sound.
 */
export async function playEffect(
  target: EffectTarget,
  kind: EffectKind,
  options: PlayOptions = {},
): Promise<void> {
  const { animeLevel: storedLevel, animeSound, animeTune } = useUIStore.getState()
  // The Tune panel's effect preview plays at the level it names, even while the user's level is lower or off.
  const preview = options.force === true && options.level !== undefined
  const animeLevel: AnimeLevel = (preview && options.level) || storedLevel
  // 1. Everything off.
  if (!preview && animeLevel === 'off' && !animeSound) {
    stopEffects()
    return
  }
  if (!isEffectKind(kind)) return
  const spec = EFFECTS[kind]
  // 2. Below the effect's minimum level (Off with Sound on gates like Subtle: sound is independent of the picker).
  if (!options.force && levelRank(spec.minLevel) > Math.max(1, levelRank(animeLevel))) return
  // 3. Sound, if it is on for this effect: the Tune choice, else the catalogue default.
  if (animeSound && (animeTune.sounds[kind] ?? spec.soundDefault)) {
    startSound(kind, animeLevel === 'off' ? 'subtle' : animeLevel, options)
  }
  // 4. Reduced motion stops every visual.
  if (prefersReducedMotion()) return
  // 5. Only Sound is on.
  if (animeLevel === 'off') return
  // 6. Off in Tune, or strength 0.
  const tuned = animeTune.effects[kind]
  const strength = tuned?.strength ?? 1
  if (!options.force && ((tuned?.on ?? spec.effectDefault) === false || strength <= 0)) return
  // 7. Visual rate limit.
  const now = performance.now()
  if (!options.force && spec.minGap !== undefined && now - (lastPlayed.get(kind) ?? -Infinity) < spec.minGap) return
  // 8. A target that is gone plays nothing.
  if (!target) return
  const element = target instanceof Element ? target : null
  if (element && !element.isConnected) return
  const box = element?.getBoundingClientRect()
  // No layout (inside a display:none wrapper, e.g. a collapsed panel) is as good as gone: it would burst at the window's corner.
  if (box && box.width === 0 && box.height === 0) return
  const point = box
    ? { x: box.left + box.width / 2, y: box.top + box.height / 2 }
    : (target as { x: number; y: number })
  const size = box ? { w: box.width, h: box.height } : undefined
  enginePromise ??= import('./engine')
  const engine = await enginePromise.catch(() => null)
  if (!engine) return
  if (!preview && useUIStore.getState().animeLevel === 'off') return
  engineModule = engine
  lastPlayed.set(kind, now)
  engine.start(kind, point.x, point.y, { level: animeLevel, strength, size, options })
  if (spec.shakeTarget && element) engine.shake(element)
  // A 4xx or 5xx response shakes its panel.
  if (options.panel && (options.status ?? 0) >= 400) engine.shake(options.panel)
  // var-missing: the field gives a short shake.
  if (options.shake?.isConnected) engine.shake(options.shake)
  // scroll-bump's rubber bump follows the edge hit: pushed down at the top, up at the bottom.
  const popKind = kind === 'scroll-bump' ? (options.edge === 'top' ? 'bump-down' : 'bump-up') : spec.pop
  if (popKind && element) engine.pop(element, popKind)
}
