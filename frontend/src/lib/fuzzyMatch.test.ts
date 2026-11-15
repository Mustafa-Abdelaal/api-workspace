import { describe, expect, it } from 'vitest'
import { fuzzyMatch, fuzzyScore, fuzzyWordsScore } from './fuzzyMatch'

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

describe('fuzzyScore', () => {
  it('returns null when the text does not match', () => {
    expect(fuzzyScore('Create User', 'xyz')).toBeNull()
  })

  it('ranks exact > prefix > substring > scattered subsequence', () => {
    const exact = fuzzyScore('users', 'users')!
    const prefix = fuzzyScore('users_archive', 'users')!
    const substring = fuzzyScore('list_users', 'users')!
    const scattered = fuzzyScore('u_s_e_r_s', 'users')!
    expect(exact).toBeGreaterThan(prefix)
    expect(prefix).toBeGreaterThan(substring)
    expect(substring).toBeGreaterThan(scattered)
  })

  it('prefers a substring at a word start over one inside a word', () => {
    expect(fuzzyScore('get token', 'tok')!).toBeGreaterThan(fuzzyScore('gettoken', 'tok')!)
  })

  it('prefers the shorter text when both match the same way', () => {
    expect(fuzzyScore('users', 'use')!).toBeGreaterThan(fuzzyScore('users_archive', 'use')!)
  })

  it('agrees with fuzzyMatch on what matches', () => {
    for (const [text, query] of [['/tasks', 'tks'], ['/tasks', 'skt'], ['Create User', 'CREATE'], ['abc', 'abcd']]) {
      expect(fuzzyScore(text, query) !== null).toBe(fuzzyMatch(text, query))
    }
  })
})

describe('fuzzyWordsScore', () => {
  it('finds words typed in any order', () => {
    expect(fuzzyWordsScore('Orders stats', 'stats orders')).not.toBeNull()
    expect(fuzzyWordsScore('Invoices cancel', 'cancel invoices')).not.toBeNull()
  })

  it('needs every word to match', () => {
    expect(fuzzyWordsScore('Orders stats', 'stats refunds')).toBeNull()
  })

  it('scores a single word exactly as fuzzyScore does', () => {
    expect(fuzzyWordsScore('Orders stats', 'ord')).toBe(fuzzyScore('Orders stats', 'ord'))
    expect(fuzzyWordsScore('abc', 'xyz')).toBeNull()
  })

  it('keeps the in-order score when the whole query matched as one string', () => {
    expect(fuzzyWordsScore('Orders stats', 'orders stats')).toBe(1000)
  })
})
