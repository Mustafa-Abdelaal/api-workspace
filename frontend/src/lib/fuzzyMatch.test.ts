import { describe, expect, it } from 'vitest'
import { fuzzyMatch } from './fuzzyMatch'

describe('fuzzyMatch', () => {
  it('matches everything when the query is empty', () => {
    expect(fuzzyMatch('Create User', '')).toBe(true)
  })

  it('matches everything when the query is whitespace-only', () => {
    expect(fuzzyMatch('Create User', '   ')).toBe(true)
  })

  it('matches a plain substring, case-insensitively', () => {
    expect(fuzzyMatch('Create User', 'create')).toBe(true)
  })

  it('matches an ordered, non-contiguous subsequence', () => {
    expect(fuzzyMatch('/tasks', 'tks')).toBe(true)
  })

  it('does not match when the query letters appear out of order', () => {
    expect(fuzzyMatch('/tasks', 'skt')).toBe(false)
  })

  it('does not match when a query letter is absent entirely', () => {
    expect(fuzzyMatch('/tasks', 'zzznomatch')).toBe(false)
  })
})
