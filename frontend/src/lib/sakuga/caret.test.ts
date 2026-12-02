import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetUIStore, useUIStore } from '@/lib/store'
import { playEffect } from './index'
import { caretPoint, playAtCaret, playFocusIgnite, playTypeEnter, typedCharacter } from './caret'

vi.mock('./index', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

function field(): HTMLInputElement {
  const input = document.createElement('input')
  input.value = 'abc'
  document.body.append(input)
  input.getBoundingClientRect = () => new DOMRect(10, 20, 200, 30)
  return input
}

function inputEvent(inputType: string, data: string | null) {
  return new InputEvent('input', { inputType, data })
}

describe('typing effect helpers', () => {
  beforeEach(() => {
    resetUIStore()
    vi.mocked(playEffect).mockClear()
  })
  afterEach(() => {
    document.body.replaceChildren()
  })

  it('typedCharacter is the one character typed, and nothing for a delete, a paste, a space or a word', () => {
    expect(typedCharacter(inputEvent('insertText', 'a'))).toBe('a')
    expect(typedCharacter(inputEvent('insertText', '日'))).toBe('日')
    expect(typedCharacter(inputEvent('insertText', ' '))).toBeUndefined()
    expect(typedCharacter(inputEvent('insertText', 'ab'))).toBeUndefined()
    expect(typedCharacter(inputEvent('insertFromPaste', 'a'))).toBeUndefined()
    expect(typedCharacter(inputEvent('deleteContentBackward', null))).toBeUndefined()
  })

  it('measures a password as dots, so the point sits on the caret', () => {
    const widths: string[] = []
    const context = { font: '', measureText: (text: string) => (widths.push(text), { width: text.length * 5 }) }
    const create = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const element = create(tag)
      if (tag === 'canvas') (element as HTMLCanvasElement).getContext = (() => context) as unknown as HTMLCanvasElement['getContext']
      return element
    }) as typeof document.createElement)
    const input = field()
    input.type = 'password'
    input.value = 'abc'
    input.setSelectionRange(2, 2)
    caretPoint(input)
    vi.restoreAllMocks()
    expect(widths).toContain('••')
  })

  it('plays nothing, and measures nothing, below Bold', () => {
    useUIStore.setState({ animeLevel: 'subtle', animeSound: true })
    const input = field()
    const measure = vi.spyOn(input, 'getBoundingClientRect')
    playAtCaret(input, 'type-key', { char: 'a' })
    playTypeEnter(input)
    playFocusIgnite(input)
    expect(playEffect).not.toHaveBeenCalled()
    expect(measure).not.toHaveBeenCalled()
  })

  it('passes a point, not an element, once the visual is ticked in Tune it', () => {
    useUIStore.setState({
      animeLevel: 'bold',
      animeTune: { effects: { 'type-key': { on: true } }, sounds: {}, stepCombo: true, greenStreak: true },
    })
    const input = field()
    playAtCaret(input, 'type-key', { char: 'a' })
    const [target, kind, options] = vi.mocked(playEffect).mock.calls[0]
    expect(kind).toBe('type-key')
    expect(options).toEqual({ char: 'a' })
    expect(target).toEqual({ x: expect.any(Number), y: 35 })
    expect(target).not.toBeInstanceOf(Element)
  })

  it('does not measure the caret while the visual is off (its default), but still asks for the sound', () => {
    useUIStore.setState({ animeLevel: 'bold' })
    const input = field()
    playAtCaret(input, 'type-key', { char: 'a' })
    expect(playEffect).toHaveBeenCalledTimes(1)
    expect(vi.mocked(playEffect).mock.calls[0][0]).toBe(input)
  })

  it('type-enter plays on the field with the caret as an option', () => {
    useUIStore.setState({ animeLevel: 'bold' })
    const input = field()
    playTypeEnter(input)
    const [target, kind, options] = vi.mocked(playEffect).mock.calls[0]
    expect(target).toBe(input)
    expect(kind).toBe('type-enter')
    expect(options?.caret).toEqual(caretPoint(input))
  })

  it('focus-ignite plays on the field that took focus', () => {
    useUIStore.setState({ animeLevel: 'crazy' })
    const input = field()
    playFocusIgnite(input)
    expect(vi.mocked(playEffect).mock.calls[0].slice(0, 2)).toEqual([input, 'focus-ignite'])
  })
})
