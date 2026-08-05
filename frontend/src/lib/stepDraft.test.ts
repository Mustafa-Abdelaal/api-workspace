import { describe, expect, it } from 'vitest'
import { newStepDraft, reorderSteps, type StepDraft } from './stepDraft'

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
