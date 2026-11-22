import { useEffect, useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import { ScenarioStepRunView } from './ScenarioStepRunView'
import type { ScenarioStepRun } from '@/types/scenario'

// ConcurrencyTimeline renders inside every multi-thread step, so its renders count its step's.
const timelineRenders = vi.hoisted(() => ({}) as Record<string, number>)
vi.mock('@/features/scenarios/components/ConcurrencyTimeline', () => ({
  ConcurrencyTimeline: ({ threads }: { threads: Array<{ firedAtMs: number | null }> }) => {
    const key = String(threads[0].firedAtMs)
    timelineRenders[key] = (timelineRenders[key] ?? 0) + 1
    return null
  },
}))

function makeStep(stepId: string, firedAtMs: number): ScenarioStepRun {
  return {
    stepId,
    label: stepId,
    blocking: true,
    threads: [
      { threadIndex: 0, status: 'success', responseStatus: 200, durationMs: 5, responseBody: null, firedAtMs },
      { threadIndex: 1, status: 'success', responseStatus: 200, durationMs: 5, responseBody: null, firedAtMs },
    ],
  }
}

let replaceStepA: (step: ScenarioStepRun) => void = () => {}

/** Re-renders the way ScenarioRunView does on a thread result: a new steps list that keeps every
 * step it didn't touch, with the same plain props for each. */
function Harness({ initial }: { initial: ScenarioStepRun[] }) {
  const [steps, setSteps] = useState(initial)
  useEffect(() => {
    replaceStepA = (step) => setSteps((current) => [step, ...current.slice(1)])
  }, [])
  return (
    <>
      {steps.map((step, index) => (
        <ScenarioStepRunView key={step.stepId} step={step} maskedStep={step} index={index} showRuleSummary={false} />
      ))}
    </>
  )
}

describe('ScenarioStepRunView render cost', () => {
  it('re-renders only the step that changed, not every step, when one thread result lands', () => {
    for (const key of Object.keys(timelineRenders)) delete timelineRenders[key]
    const stepA = makeStep('a', 1)
    const stepB = makeStep('b', 2)
    render(<Harness initial={[stepA, stepB]} />)
    expect(timelineRenders).toEqual({ '1': 1, '2': 1 })

    act(() => replaceStepA({ ...stepA, threads: stepA.threads.map((t) => ({ ...t, durationMs: 9 })) }))

    expect(timelineRenders['1']).toBe(2)
    expect(timelineRenders['2']).toBe(1)
  })
})
