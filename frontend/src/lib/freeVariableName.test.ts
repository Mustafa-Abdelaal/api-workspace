import { describe, it, expect } from 'vitest'
import { freeVariableName } from './freeVariableName'

describe('freeVariableName', () => {
  it('returns the base unchanged when it is free', () => {
    expect(freeVariableName('bearer_token', [])).toBe('bearer_token')
    expect(freeVariableName('basic_password', ['bearer_token', 'access_token'])).toBe('basic_password')
  })

  it('appends _2 when the base is taken', () => {
    expect(freeVariableName('bearer_token', ['bearer_token'])).toBe('bearer_token_2')
  })

  it('keeps counting while each suffix is taken', () => {
    expect(freeVariableName('bearer_token', ['bearer_token', 'bearer_token_2'])).toBe('bearer_token_3')
    expect(freeVariableName('bearer_token', ['bearer_token', 'bearer_token_2', 'bearer_token_3'])).toBe(
      'bearer_token_4',
    )
  })

  it('ignores whitespace around taken keys', () => {
    expect(freeVariableName('bearer_token', [' bearer_token ', '\tbearer_token\n'])).toBe('bearer_token_2')
    expect(freeVariableName('bearer_token', ['bearer_token', ' bearer_token_2 '])).toBe('bearer_token_3')
  })
})
