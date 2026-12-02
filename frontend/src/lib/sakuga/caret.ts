/**
 * Postboy's anime effects (frontend/src/lib/sakuga) are adapted from Sakuga VFX by
 * finktheartist, MIT licensed — see ./LICENSE.
 */

import { useUIStore } from '@/lib/store'
import { playEffect, type EffectKind, type PlayOptions } from './index'
import { EFFECTS, levelRank } from './registry'

/** One measuring canvas for every keystroke, made on first use. */
let measuring: CanvasRenderingContext2D | null | undefined

/**
 * The viewport point of a text input's caret, so typing effects can float off the letter being
 * typed. The width of the text before the caret is measured with the input's own font, then the
 * point is kept inside the input's box.
 */
export function caretPoint(input: HTMLInputElement | HTMLTextAreaElement): { x: number; y: number } {
  const rect = input.getBoundingClientRect()
  const style = getComputedStyle(input)
  measuring ??= document.createElement('canvas').getContext('2d')
  const measure = measuring
  let width = 0
  if (measure) {
    measure.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    const index = input.selectionStart ?? input.value.length
    // A password shows dots, so the caret sits after as many dots as characters.
    const before = input.type === 'password' ? '•'.repeat(index) : input.value.slice(0, index)
    width = measure.measureText(before).width
  }
  const left = rect.left + (parseFloat(style.paddingLeft) || 0) + width - input.scrollLeft
  return {
    x: Math.min(rect.right - 6, Math.max(rect.left + 6, left)),
    y: rect.top + rect.height / 2,
  }
}

/** Whether the typing effects can play at all: only from Bold up, and nothing else is checked below that. */
function typingPlays(): boolean {
  return levelRank(useUIStore.getState().animeLevel) >= levelRank('bold')
}

/** Whether `kind` draws anything in Tune it (its sound needs no point, so a muted visual is not measured). */
function drawsVisual(kind: EffectKind): boolean {
  const tuned = useUIStore.getState().animeTune.effects[kind]
  return (tuned?.on ?? EFFECTS[kind].effectDefault) && (tuned?.strength ?? 1) > 0
}

/**
 * Plays a typing effect (`type-key`) at the caret of `input`. Costs nothing below Bold, where
 * it does not play; from Bold the caret is measured only when the visual is on in Tune it, so a
 * keystroke never pays for art nobody sees. When it is not measured the input itself is passed,
 * which `playEffect` only reads after the Tune check.
 */
export function playAtCaret(
  input: HTMLInputElement | HTMLTextAreaElement,
  kind: EffectKind,
  options?: PlayOptions,
): void {
  if (!typingPlays()) return
  void playEffect(drawsVisual(kind) ? caretPoint(input) : input, kind, options)
}

/** `focus-ignite` on a field that took focus; costs nothing below Bold. */
export function playFocusIgnite(field: Element): void {
  if (typingPlays()) void playEffect(field, 'focus-ignite')
}

/** `type-enter` on `input`: the effect plays on the field, and its ring and burst fire at the caret. */
export function playTypeEnter(input: HTMLInputElement | HTMLTextAreaElement): void {
  if (!typingPlays()) return
  void playEffect(input, 'type-enter', drawsVisual('type-enter') ? { caret: caretPoint(input) } : undefined)
}

/**
 * The single character an input event typed, to float up off the caret; nothing for a deletion,
 * a paste, an IME composition or a space.
 */
export function typedCharacter(event: Event): string | undefined {
  const { inputType, data } = event as InputEvent
  if (inputType !== 'insertText' || typeof data !== 'string') return undefined
  return [...data].length === 1 && data.trim() !== '' ? data : undefined
}
