import { AlertTriangle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { summarizeStepRules } from '@/lib/scenarioAssertions'
import type { StepAssertionConfig } from '@/types/scenario'

interface StepRuleSummaryProps {
  assertions: StepAssertionConfig | null | undefined
  /** How many threads the step fires — decides whether the Whole-batch half is shown and
   * whether a missing batch rule is worth a warning. */
  threadCount: number
  resourceName?: (resourceId: string) => string | undefined
  className?: string
}

/**
 * One line saying what a step checks, in the editor's own words — "Each thread must: … ·
 * Whole batch must: …" — plus a warning on a multi-thread step that has no Whole-batch rule,
 * which would otherwise pass however many threads succeed (WF-05,
 * UX-workflow-run-intent-hidden). Shared by the Run view and the Raw assertions editor.
 */
export function StepRuleSummary({ assertions, threadCount, resourceName, className }: StepRuleSummaryProps) {
  const { eachThread, wholeBatch, unguardedRace } = summarizeStepRules(assertions, threadCount, resourceName)
  const showBatch = threadCount > 1 || wholeBatch.length > 0

  return (
    <div className={cn('flex flex-col gap-0.5 text-[10px] leading-tight', className)}>
      <p className="text-foreground/90">
        <span className="text-muted-foreground">Each thread must:</span>{' '}
        {eachThread.length > 0 ? eachThread.join(', ') : <span className="text-muted-foreground">no rules set</span>}
        {showBatch && (
          <>
            <span className="text-muted-foreground">{' · '}</span>
            <span className="text-muted-foreground">Whole batch must:</span>{' '}
            {wholeBatch.length > 0 ? wholeBatch.join(', ') : <span className="text-muted-foreground">no rules set</span>}
          </>
        )}
      </p>
      {unguardedRace && <UnguardedRaceWarning threadCount={threadCount} />}
    </div>
  )
}

/** A multi-thread step with no Whole-batch rule passes however many threads succeed. */
export function UnguardedRaceWarning({ threadCount }: { threadCount: number }) {
  return (
    <p className="flex items-start gap-1 text-[10px] leading-tight text-amber-700 dark:text-amber-400">
      <AlertTriangle size={11} className="shrink-0 mt-px" aria-hidden="true" />
      <span>Nothing checks how many of the {threadCount} threads may succeed — add a Whole batch rule.</span>
    </p>
  )
}
