import { useUIStore } from '@/lib/store'
import type { EffectKind } from './engine'

export type { EffectKind }

type EngineModule = typeof import('./engine')

let enginePromise: Promise<EngineModule> | undefined
let engineModule: EngineModule | undefined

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

/**
 * Plays one short effect at the centre of `el`. Callers never await it; the promise exists only
 * so tests can, and an effect never throws into the caller.
 */
export async function playEffect(el: Element | null, kind: EffectKind): Promise<void> {
  if (!useUIStore.getState().animeEffects) {
    stopEffects()
    return
  }
  if (prefersReducedMotion()) return
  if (!el?.isConnected) return
  const rect = el.getBoundingClientRect()
  enginePromise ??= import('./engine')
  const engine = await enginePromise.catch(() => null)
  if (!engine) return
  if (!useUIStore.getState().animeEffects) return
  engineModule = engine
  engine.start(kind, rect.left + rect.width / 2, rect.top + rect.height / 2)
  if (kind === 'send-fail' || kind === 'run-fail') engine.shake(el)
}
