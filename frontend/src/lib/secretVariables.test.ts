import { describe, expect, it } from 'vitest'
import { buildSecretKeyTest, isSecretInSuggestions, isSecretSuggestion, nameSecretKeyTest, rowSecret } from '@/lib/secretVariables'

describe('buildSecretKeyTest', () => {
  it('falls back to the name guess when no row carries a switch', () => {
    const isSecret = buildSecretKeyTest([{ key: 'authorId' }, { key: 'pin', is_secret: null }])
    expect(isSecret('authorId')).toBe(true) // contains "auth": the guess is kept, nothing becomes visible
    expect(isSecret('pin')).toBe(false)
    expect(isSecret('apiKey')).toBe(true)
    expect(buildSecretKeyTest([])).toBe(nameSecretKeyTest)
  })

  it('masks a variable switched to Secret whatever its name', () => {
    const isSecret = buildSecretKeyTest([{ key: 'pin', is_secret: true }])
    expect(isSecret('pin')).toBe(true)
    expect(isSecret(' pin ')).toBe(true)
    expect(isSecret('otp')).toBe(false)
  })

  it('shows a variable switched to not secret even when its name sounds like one', () => {
    const isSecret = buildSecretKeyTest([{ key: 'authorId', is_secret: false }, { key: 'keyword', is_secret: false }])
    expect(isSecret('authorId')).toBe(false)
    expect(isSecret('keyword')).toBe(false)
    expect(isSecret('api_token')).toBe(true)
  })

  it('lets a Secret in any scope beat a not-secret in another, so the switch never unmasks a hidden value', () => {
    const isSecret = buildSecretKeyTest([{ key: 'token', is_secret: false }], [{ key: 'token', is_secret: true }])
    expect(isSecret('token')).toBe(true)
  })

  it('keeps a credential-named key secret while any copy of it was never switched, so a shared "not secret" cannot unmask your own copy', () => {
    // The project's api_key is a public sandbox key switched off; your own override of it was never switched.
    const isSecret = buildSecretKeyTest([{ key: 'api_key', is_secret: false }], [{ key: 'api_key', is_secret: null }])
    expect(isSecret('api_key')).toBe(true)
    // Once every copy you can see is switched off, the key is shown.
    expect(buildSecretKeyTest([{ key: 'api_key', is_secret: false }], [{ key: 'api_key', is_secret: false }])('api_key')).toBe(false)
    // A name that does not look like a credential has nothing to protect: off means shown, never switched means shown.
    expect(buildSecretKeyTest([{ key: 'pin', is_secret: false }], [{ key: 'pin' }])('pin')).toBe(false)
  })
})

describe('rowSecret', () => {
  it('is the row\'s own switch, else the name guess', () => {
    expect(rowSecret({ key: 'pin', is_secret: true })).toBe(true)
    expect(rowSecret({ key: 'api_key', is_secret: false })).toBe(false)
    expect(rowSecret({ key: 'api_key', is_secret: null })).toBe(true)
    expect(rowSecret({ key: 'host' })).toBe(false)
  })
})

describe('isSecretSuggestion / isSecretInSuggestions', () => {
  it('uses the suggestion\'s own switch, else the name guess', () => {
    expect(isSecretSuggestion({ key: 'pin', secret: true })).toBe(true)
    expect(isSecretSuggestion({ key: 'authorId', secret: false })).toBe(false)
    expect(isSecretSuggestion({ key: 'api_token' })).toBe(true)
    expect(isSecretSuggestion({ key: 'host' })).toBe(false)
  })

  it('takes the first suggestion of the key that carries a switch', () => {
    const list = [{ key: 'pin' }, { key: 'pin', secret: true }]
    expect(isSecretInSuggestions(list, 'pin')).toBe(true)
    expect(isSecretInSuggestions(list, 'host')).toBe(false)
    expect(isSecretInSuggestions([], 'api_token')).toBe(true)
  })
})
