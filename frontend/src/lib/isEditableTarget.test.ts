import { describe, it, expect } from 'vitest'
import { isEditableTarget } from './isEditableTarget'

describe('isEditableTarget', () => {
  it('is true for an input and a textarea', () => {
    expect(isEditableTarget(document.createElement('input'))).toBe(true)
    expect(isEditableTarget(document.createElement('textarea'))).toBe(true)
  })

  it('is true for every text-entry input type', () => {
    for (const type of ['text', 'search', 'email', 'url', 'number', 'password', 'tel']) {
      const input = document.createElement('input')
      input.type = type
      expect(isEditableTarget(input), type).toBe(true)
    }
  })

  it('is false for radios, checkboxes and button-like inputs, which take no typed text', () => {
    for (const type of ['radio', 'checkbox', 'button', 'submit', 'reset']) {
      const input = document.createElement('input')
      input.type = type
      expect(isEditableTarget(input), type).toBe(false)
    }
  })

  it('is true for a contenteditable element and for a node inside one', () => {
    const editor = document.createElement('div')
    editor.setAttribute('contenteditable', 'true')
    const line = document.createElement('span')
    editor.appendChild(line)
    expect(isEditableTarget(editor)).toBe(true)
    expect(isEditableTarget(line)).toBe(true)
  })

  it('is false for contenteditable="false", a button, the document and null', () => {
    const locked = document.createElement('div')
    locked.setAttribute('contenteditable', 'false')
    expect(isEditableTarget(locked)).toBe(false)
    expect(isEditableTarget(document.createElement('button'))).toBe(false)
    expect(isEditableTarget(document)).toBe(false)
    expect(isEditableTarget(null)).toBe(false)
  })
})
