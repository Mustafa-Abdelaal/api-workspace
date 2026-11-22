import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react'
import { stepRunVerdict } from '@/lib/stepRunVerdict'
import type { ScenarioStepRun } from '@/types/scenario'

/** One small result mark per step of a past run, in run order — ✓ ✗ ⚠ or a muted dot —
 *  grouped as one accessible image so a collapsed History row can be scanned without opening it.
 *  Icons and colours copy `ScenarioStepRunView` (light theme: `-700`, dark: `-400`). */
export function RunStepMarks({ steps }: { steps: ScenarioStepRun[] }) {
  const marks = steps.map((step) => ({ step, verdict: stepRunVerdict(step) }))
  // One verdict word per step, in run order — screen readers hear exactly what the
  // marks show (including repeats and which step failed).
  const label = `Steps: ${marks.map(({ verdict }) => verdict).join(', ')}`

  return (
    <span role="img" aria-label={label} title={label} className="flex items-center gap-1 shrink-0">
      {marks.map(({ step, verdict }) => {
        switch (verdict) {
          case 'passed':
            return (
              <CheckCircle2 key={step.stepId} size={11} className="text-green-700 dark:text-green-400 shrink-0" aria-hidden="true" />
            )
          case 'failed':
            return <XCircle key={step.stepId} size={11} className="text-red-700 dark:text-red-400 shrink-0" aria-hidden="true" />
          case 'error':
            return <AlertTriangle key={step.stepId} size={11} className="text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
          default:
            // `unchecked` and `running` — no verdict yet, just a small muted dot.
            return <span key={step.stepId} className="h-1.5 w-1.5 rounded-full shrink-0 bg-muted-foreground/60" aria-hidden="true" />
        }
      })}
    </span>
  )
}
