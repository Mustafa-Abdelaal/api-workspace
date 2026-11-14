import { ArrowDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { RunOutcomeBadge } from '@/features/scenarios/components/RunOutcomeBadge'
import { formatRunDuration } from '@/lib/stepRunVerdict'
import type { ScenarioRunOutcome } from '@/lib/scenarioRunOutcome'

interface RunVerdictBarProps {
  outcome: ScenarioRunOutcome
  additionalAssertionFailureCount?: number
  failed: number
  total: number
  durationMs: number
  onJump: () => void
}

export function RunVerdictBar({
  outcome,
  additionalAssertionFailureCount = 0,
  failed,
  total,
  durationMs,
  onJump,
}: RunVerdictBarProps) {
  return (
    <div className="flex items-center gap-2 flex-wrap text-xs">
      <RunOutcomeBadge outcome={outcome} additionalAssertionFailureCount={additionalAssertionFailureCount} />
      {failed > 0 && <span>{failed} of {total} failed</span>}
      <span title="Adds up each step's slowest response.">{formatRunDuration(durationMs)}</span>
      {failed > 0 && (
        <Button variant="ghost" size="xs" onClick={onJump}>
          <ArrowDown size={12} className="mr-1" />
          First failure
        </Button>
      )}
    </div>
  )
}