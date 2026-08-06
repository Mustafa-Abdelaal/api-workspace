import { describe, expect, it } from 'vitest'
import {
  extractSuggestions,
  insertExtractRule,
  newStepDraft,
  reorderSteps,
  type DryRunResult,
  type StepDraft,
} from './stepDraft'

function draftWithKey(key: string): StepDraft {
  return { ...newStepDraft(), key }
}

describe('reorderSteps', () => {
  it('moves a step earlier in the list', () => {
    const steps = [draftWithKey('a'), draftWithKey('b'), draftWithKey('c')]
    const result = reorderSteps(steps, 'c', 'a')
    expect(result.map((s) => s.key)).toEqual(['c', 'a', 'b'])
  })

  it('moves a step later in the list', () => {
    const steps = [draftWithKey('a'), draftWithKey('b'), draftWithKey('c')]
    const result = reorderSteps(steps, 'a', 'c')
    expect(result.map((s) => s.key)).toEqual(['b', 'c', 'a'])
  })

  it('is a no-op when the active and over keys are the same', () => {
    const steps = [draftWithKey('a'), draftWithKey('b')]
    const result = reorderSteps(steps, 'a', 'a')
    expect(result).toBe(steps)
  })

  it('is a no-op when the active key does not exist', () => {
    const steps = [draftWithKey('a'), draftWithKey('b')]
    const result = reorderSteps(steps, 'missing', 'b')
    expect(result).toBe(steps)
  })

  it('is a no-op when the over key does not exist', () => {
    const steps = [draftWithKey('a'), draftWithKey('b')]
    const result = reorderSteps(steps, 'a', 'missing')
    expect(result).toBe(steps)
  })
})

describe('extractSuggestions', () => {
  it('returns flattened jsonPath suggestions from a successful dry run body', () => {
    const dryRun: DryRunResult = { status: 'done', responseBody: '{"data":{"token":"abc"}}' }
    expect(extractSuggestions(dryRun)).toEqual([{ path: 'data.token', value: 'abc' }])
  })

  it('returns an empty array when no dry run has happened yet', () => {
    expect(extractSuggestions(undefined)).toEqual([])
  })

  it('returns an empty array while a dry run is still in flight', () => {
    expect(extractSuggestions({ status: 'sending' })).toEqual([])
  })

  it('returns an empty array when the dry run errored', () => {
    expect(extractSuggestions({ status: 'error', error: 'Network Error' })).toEqual([])
  })

  it('returns an empty array when the response body is not valid JSON', () => {
    expect(extractSuggestions({ status: 'done', responseBody: 'not json' })).toEqual([])
  })

  it('returns an empty array when a successful dry run has no response body', () => {
    expect(extractSuggestions({ status: 'done' })).toEqual([])
  })
})

describe('insertExtractRule', () => {
  it('seeds a new array when the extract textarea is empty', () => {
    const result = insertExtractRule('', 'data.token')
    expect(JSON.parse(result)).toEqual([{ jsonPath: 'data.token', variableKey: 'token', scope: 'env' }])
  })

  it('appends to an existing valid rule array', () => {
    const existing = JSON.stringify([{ jsonPath: 'data.id', variableKey: 'fixtureId', scope: 'env' }])
    const result = insertExtractRule(existing, 'data.token')
    expect(JSON.parse(result)).toEqual([
      { jsonPath: 'data.id', variableKey: 'fixtureId', scope: 'env' },
      { jsonPath: 'data.token', variableKey: 'token', scope: 'env' },
    ])
  })

  it('derives the variableKey from the last path segment', () => {
    const result = insertExtractRule('', 'data.user.email')
    expect(JSON.parse(result)).toEqual([{ jsonPath: 'data.user.email', variableKey: 'email', scope: 'env' }])
  })

  it('does not duplicate a rule already present for the same jsonPath', () => {
    const existing = JSON.stringify([{ jsonPath: 'data.token', variableKey: 'token', scope: 'env' }])
    const result = insertExtractRule(existing, 'data.token')
    expect(JSON.parse(result)).toEqual([{ jsonPath: 'data.token', variableKey: 'token', scope: 'env' }])
  })

  it('starts a fresh array when the existing text is malformed JSON', () => {
    const result = insertExtractRule('{ not valid', 'data.token')
    expect(JSON.parse(result)).toEqual([{ jsonPath: 'data.token', variableKey: 'token', scope: 'env' }])
  })

  it('is a no-op for a blank or whitespace-only path', () => {
    expect(insertExtractRule('', '')).toBe('')
    expect(insertExtractRule('', '   ')).toBe('')
  })
})
