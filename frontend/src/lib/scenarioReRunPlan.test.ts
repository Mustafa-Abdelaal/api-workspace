import { describe, it, expect } from 'vitest'
import { stepIdsToReplay, stepIdsFromStep } from './scenarioReRunPlan'
import type { ScenarioStep } from '@/types/scenario'

function extract(variableKey: string): ScenarioStep['extract'] {
  return [{ jsonPath: `$.${variableKey}`, variableKey }]
}

function step(id: string, extract: ScenarioStep['extract'] = null): Pick<ScenarioStep, 'id' | 'extract'> {
  return { id, extract }
}

describe('stepIdsToReplay', () => {
  it('replays an earlier extractor before the failed step', () => {
    expect(stepIdsToReplay([step('login', extract('token')), step('list'), step('pay')], ['pay'])).toEqual([
      'login',
      'pay',
    ])
  })

  it('skips earlier steps that extract nothing', () => {
    expect(stepIdsToReplay([step('seed'), step('login', extract('token')), step('pay')], ['pay'])).toEqual([
      'login',
      'pay',
    ])
  })

  it('does not replay an extractor after the last failed step', () => {
    expect(stepIdsToReplay([step('a'), step('b', extract('token'))], ['a'])).toEqual(['a'])
  })

  it('keeps a passed extractor between two failed steps', () => {
    expect(
      stepIdsToReplay([step('a'), step('b', extract('token')), step('c')], ['a', 'c']),
    ).toEqual(['a', 'b', 'c'])
  })

  it('returns nothing when no failed step is among the enabled steps', () => {
    expect(stepIdsToReplay([step('a'), step('b')], ['gone'])).toEqual([])
  })
})

describe('stepIdsFromStep', () => {
  it('replays an earlier extractor before the chosen step', () => {
    expect(
      stepIdsFromStep([step('login', extract('token')), step('list'), step('pay'), step('refund')], 'pay'),
    ).toEqual(['login', 'pay', 'refund'])
  })

  it('sends only the chosen step onward when nothing extracts', () => {
    expect(stepIdsFromStep([step('login'), step('list'), step('pay')], 'list')).toEqual(['list', 'pay'])
  })

  it('returns every enabled step in order from the first step', () => {
    expect(stepIdsFromStep([step('a'), step('b'), step('c')], 'a')).toEqual(['a', 'b', 'c'])
  })

  it('returns [] for an unknown step id', () => {
    expect(stepIdsFromStep([step('a'), step('b')], 'gone')).toEqual([])
  })

  it('skips an earlier step that extracts nothing and includes a later extractor', () => {
    expect(
      stepIdsFromStep(
        [step('seed'), step('login', extract('token')), step('list'), step('pay'), step('refund', extract('receipt'))],
        'pay',
      ),
    ).toEqual(['login', 'pay', 'refund'])
  })
})
