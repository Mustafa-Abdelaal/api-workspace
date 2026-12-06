import { describe, expect, it } from 'vitest'
import { enumValueLabel, isOffEnumValue } from './enumValue'

describe('enumValueLabel (UX-sync-enum-labels)', () => {
  it('reads "value — label" for a labelled value', () => {
    expect(enumValueLabel('2', ['1', '2'], ['Unpaid', 'Paid'])).toBe('2 — Paid')
  })

  it('reads the bare value without labels, without a label for it, or off the list', () => {
    expect(enumValueLabel('2', ['1', '2'], null)).toBe('2')
    expect(enumValueLabel('2', ['1', '2'], ['Unpaid', null])).toBe('2')
    expect(enumValueLabel('9', ['1', '2'], ['Unpaid', 'Paid'])).toBe('9')
    expect(enumValueLabel('2', null, ['Unpaid', 'Paid'])).toBe('2')
  })

  it('does not repeat a label that is the value itself', () => {
    expect(enumValueLabel('active', ['active'], ['active'])).toBe('active')
  })
})

describe('isOffEnumValue', () => {
  it('ignores empty values and variables', () => {
    expect(isOffEnumValue('', ['a'])).toBe(false)
    expect(isOffEnumValue('{{status}}', ['a'])).toBe(false)
    expect(isOffEnumValue('b', ['a'])).toBe(true)
  })
})
