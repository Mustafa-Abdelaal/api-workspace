import type { DriftViolation, DriftViolationType } from '@/types/drift'

interface DriftReportProps {
  violations: DriftViolation[]
}

const TYPE_LABEL: Record<DriftViolationType, string> = {
  missing_required: 'Missing Required',
  type_mismatch: 'Type Mismatch',
  nullable_violation: 'Nullable Violation',
  enum_breach: 'Enum Breach',
  not_an_object: 'Not a JSON Object',
}

const TYPE_COLOR: Record<DriftViolationType, string> = {
  missing_required: 'text-red-700 dark:text-red-400 bg-red-500/10',
  type_mismatch: 'text-orange-800 dark:text-orange-400 bg-orange-500/10',
  nullable_violation: 'text-yellow-800 dark:text-yellow-400 bg-yellow-500/10',
  enum_breach: 'text-purple-700 dark:text-purple-400 bg-purple-500/10',
  not_an_object: 'text-red-700 dark:text-red-400 bg-red-500/10',
}

export function DriftReport({ violations }: DriftReportProps) {
  if (violations.length === 0) return null

  return (
    <div
      className="rounded border border-border bg-muted/20 p-2 flex flex-col gap-1"
      aria-label="Drift violations"
    >
      <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
        {violations.length} drift {violations.length === 1 ? 'violation' : 'violations'}
      </span>
      <p className="text-[11px] text-muted-foreground -mt-0.5">
        Drift: when the live response stops matching the shape you documented.
      </p>
      <ul className="flex flex-col gap-1">
        {violations.map((v) => (
          <li key={v.key} className="flex items-baseline gap-2 text-xs font-mono">
            <span
              className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-medium ${TYPE_COLOR[v.type]}`}
            >
              {TYPE_LABEL[v.type]}
            </span>
            <span className="text-foreground">{v.key}</span>
            {v.expected !== undefined && v.actual !== undefined && (
              <span className="text-muted-foreground">
                expected&nbsp;
                <span className="text-foreground">{v.expected}</span>
                &nbsp;·&nbsp;got&nbsp;
                <span className="text-foreground">{v.actual}</span>
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
