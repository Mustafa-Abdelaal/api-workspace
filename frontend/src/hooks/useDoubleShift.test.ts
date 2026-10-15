import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, renderHook } from '@testing-library/react'
import { DOUBLE_SHIFT_WINDOW_MS, useDoubleShift } from './useDoubleShift'

function tapShift(target: Document | Element = document) {
  fireEvent.keyDown(target, { key: 'Shift', shiftKey: true })
  fireEvent.keyUp(target, { key: 'Shift' })
}

describe('useDoubleShift (SEARCH-01)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('fires on two quick Shift taps', () => {
    const onDoubleShift = vi.fn()
    renderHook(() => useDoubleShift(onDoubleShift))
    tapShift()
    expect(onDoubleShift).not.toHaveBeenCalled()
    tapShift()
    expect(onDoubleShift).toHaveBeenCalledTimes(1)
  })

  it('needs a fresh pair after firing — a third tap does not fire again', () => {
    const onDoubleShift = vi.fn()
    renderHook(() => useDoubleShift(onDoubleShift))
    tapShift()
    tapShift()
    tapShift()
    expect(onDoubleShift).toHaveBeenCalledTimes(1)
  })

  it('does not fire when another key is pressed between the taps (Shift+A typed outside a field)', () => {
    const onDoubleShift = vi.fn()
    renderHook(() => useDoubleShift(onDoubleShift))
    tapShift()
    fireEvent.keyDown(document, { key: 'A', shiftKey: true })
    tapShift()
    expect(onDoubleShift).not.toHaveBeenCalled()
  })

  it('does not fire when the second tap comes too late', () => {
    const now = vi.spyOn(Date, 'now')
    const onDoubleShift = vi.fn()
    renderHook(() => useDoubleShift(onDoubleShift))
    now.mockReturnValue(1000)
    tapShift()
    now.mockReturnValue(1000 + DOUBLE_SHIFT_WINDOW_MS + 1)
    tapShift()
    expect(onDoubleShift).not.toHaveBeenCalled()
  })

  it('does not fire while typing in a text field', () => {
    const onDoubleShift = vi.fn()
    renderHook(() => useDoubleShift(onDoubleShift))
    const field = document.createElement('input')
    document.body.appendChild(field)
    try {
      tapShift(field)
      tapShift(field)
      expect(onDoubleShift).not.toHaveBeenCalled()
    } finally {
      field.remove()
    }
  })

  it('does not count Shift held as part of a chord (Ctrl+Shift)', () => {
    const onDoubleShift = vi.fn()
    renderHook(() => useDoubleShift(onDoubleShift))
    fireEvent.keyDown(document, { key: 'Shift', shiftKey: true, ctrlKey: true })
    fireEvent.keyUp(document, { key: 'Shift' })
    fireEvent.keyDown(document, { key: 'Shift', shiftKey: true, ctrlKey: true })
    fireEvent.keyUp(document, { key: 'Shift' })
    expect(onDoubleShift).not.toHaveBeenCalled()
  })

  it('does not fire when a click comes between the taps (Shift+click selection)', () => {
    const onDoubleShift = vi.fn()
    renderHook(() => useDoubleShift(onDoubleShift))
    tapShift()
    fireEvent.pointerDown(document.body)
    tapShift()
    expect(onDoubleShift).not.toHaveBeenCalled()
  })

  it('does not fire while a dialog is open', () => {
    const onDoubleShift = vi.fn()
    renderHook(() => useDoubleShift(onDoubleShift))
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'alertdialog')
    document.body.appendChild(dialog)
    try {
      tapShift()
      tapShift()
      expect(onDoubleShift).not.toHaveBeenCalled()
    } finally {
      dialog.remove()
    }
  })
})
