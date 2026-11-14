import type { ScenarioRunOutcome } from '@/lib/scenarioRunOutcome'
import { computeRunOutcome } from '@/lib/scenarioRunOutcome'
import type { ScenarioStepRun } from '@/types/scenario'

export interface RuleSummary {
  kind: 'perThread' | 'batch'
  index: number
  passed: number
  total: number
  failingLabel: string | null
}

export function summarizeRules(step: ScenarioStepRun | undefined): RuleSummary[] {
  if (!step || !step.assertionResults) return []

  const results = step.assertionResults
  const out: RuleSummary[] = []

  // per-thread rules: one entry per rule index, max length over the perThread arrays.
  const perThread = results.perThread ?? []
  const maxPerThread = perThread.reduce((m, arr) => Math.max(m, arr?.length ?? 0), 0)
  for (let i = 0; i < maxPerThread; i++) {
    let total = 0
    let passed = 0
    let failingLabel: string | null = null
    for (const threadResults of perThread) {
      const r = threadResults?.[i]
      if (r === undefined) continue
      total += 1
      if (r.pass) passed += 1
      else if (failingLabel === null) failingLabel = r.label
    }
    out.push({ kind: 'perThread', index: i, passed, total, failingLabel })
  }

  // batch rules: one entry per batch result.
  const batch = results.batch ?? []
  batch.forEach((r, i) => {
    out.push({
      kind: 'batch',
      index: i,
      passed: r.pass ? 1 : 0,
      total: 1,
      failingLabel: r.pass ? null : r.label,
    })
  })

  return out
}

export function statusDistribution(step: ScenarioStepRun | undefined): string | null {
  if (!step) return null
  const threads = step.threads ?? []
  if (threads.length < 2) return null

  const counts = new Map<number, number>()
  let noResponse = 0
  for (const t of threads) {
    const s = t.responseStatus
    if (s === null || s === 0) {
      noResponse += 1
    } else {
      counts.set(s, (counts.get(s) ?? 0) + 1)
    }
  }

  const parts: string[] = []
  const statuses = [...counts.keys()].sort((a, b) => a - b)
  for (const s of statuses) {
    parts.push(`${s}×${counts.get(s)}`)
  }
  if (noResponse > 0) {
    parts.push(`no response×${noResponse}`)
  }
  return parts.join(' · ')
}

export function realStepOutcome(step: ScenarioStepRun | undefined): ScenarioRunOutcome {
  if (!step) return computeRunOutcome([], false)
  return computeRunOutcome([{ ...step, blocking: true }], false)
}