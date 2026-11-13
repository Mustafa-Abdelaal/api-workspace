import { describe, expect, it } from 'vitest'
import { newStepDraft, type StepDraft } from './stepDraft'
import { duplicateStepAfter } from './duplicateStepAfter'

function draftWithKey(key: string, label = ''): StepDraft {
  return { ...newStepDraft(), key, label }
}

describe('duplicateStepAfter', () => {
  it('inserts the copy directly after the original', () => {
    const steps = [draftWithKey('a', 'a'), draftWithKey('b', 'b'), draftWithKey('c', 'c')]
    const result = duplicateStepAfter(steps, 'b')
    expect(result.map((s) => s.label)).toEqual(['a', 'b', 'b', 'c'])
  })

  it('gives the copy a new key and copies every request field', () => {
    const step: StepDraft = {
      ...newStepDraft(),
      key: 'orig',
      label: 'My step',
      method: 'POST',
      url: 'https://api.example.com/x',
      headers: [{ id: 'h1', key: 'X', value: '1' }],
      queryRows: [{ id: 'q1', key: 'q', value: '2' }],
      bodyRows: [{ id: 'b1', key: 'code', value: 'SAVE10', enabled: true }],
      extract: [{ id: 'e1', jsonPath: 'data.token', variableKey: 'token', scope: 'workflow' }],
    }
    const result = duplicateStepAfter([step], 'orig')
    expect(result).toHaveLength(2)
    const copy = result[1]
    expect(copy.key).not.toBe(step.key)
    expect(copy.label).toBe(step.label)
    expect(copy.method).toBe(step.method)
    expect(copy.url).toBe(step.url)
    expect(copy.headers).toEqual(step.headers)
    expect(copy.queryRows).toEqual(step.queryRows)
    expect(copy.bodyRows).toEqual(step.bodyRows)
    expect(copy.extract).toEqual(step.extract)
  })

  it('the copy is independent of the original', () => {
    const step: StepDraft = {
      ...newStepDraft(),
      key: 'orig',
      headers: [{ id: 'h1', key: 'X', value: '1' }],
    }
    const result = duplicateStepAfter([step], 'orig')
    result[1].headers.push({ id: 'h2', key: 'Y', value: '2' })
    expect(step.headers).toHaveLength(1)
  })

  it('clears the detached-by-sync fields on the copy', () => {
    const step: StepDraft = {
      ...newStepDraft(),
      key: 'orig',
      detachedFrom: 'GET /x',
      detachedDismissedBy: 'u1',
      detachedDismissedAt: '2026-01-01',
    }
    const result = duplicateStepAfter([step], 'orig')
    expect(result[0].detachedFrom).toBe('GET /x')
    expect(result[0].detachedDismissedBy).toBe('u1')
    expect(result[0].detachedDismissedAt).toBe('2026-01-01')
    expect(result[1].detachedFrom).toBeNull()
    expect(result[1].detachedDismissedBy).toBeNull()
    expect(result[1].detachedDismissedAt).toBeNull()
  })

  it('an unknown key changes nothing', () => {
    const steps = [draftWithKey('a', 'a'), draftWithKey('b', 'b')]
    const result = duplicateStepAfter(steps, 'missing')
    expect(result).toBe(steps)
    expect(result).toHaveLength(2)
  })
})
