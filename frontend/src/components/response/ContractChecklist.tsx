import { Check, X, AlertTriangle, Circle } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { FieldChecklistEntry, FieldChecklistStatus } from '@/types/drift'

interface ContractChecklistProps {
  entries: FieldChecklistEntry[]
}

const STATUS_LABEL: Record<FieldChecklistStatus, string> = {
  present_valid: 'Present',
  present_invalid: 'Present — invalid',
  missing_required: 'Missing',
  missing_optional: 'Not returned',
}

const STATUS_COLOR: Record<FieldChecklistStatus, string> = {
  present_valid: 'text-green-700 dark:text-green-400',
  present_invalid: 'text-yellow-700 dark:text-yellow-400',
  missing_required: 'text-red-700 dark:text-red-400',
  missing_optional: 'text-muted-foreground',
}

function StatusIcon({ status }: { status: FieldChecklistStatus }) {
  const className = cn('shrink-0', STATUS_COLOR[status])
  if (status === 'present_valid') return <Check size={12} className={className} />
  if (status === 'present_invalid') return <AlertTriangle size={12} className={className} />
  if (status === 'missing_required') return <X size={12} className={className} />
  return <Circle size={8} className={className} />
}

export function ContractChecklist({ entries }: ContractChecklistProps) {
  if (entries.length === 0) return null

  return (
    <div
      className="rounded border border-border bg-muted/20 p-2 flex flex-col gap-1"
      aria-label="Expected fields checklist"
    >
      <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
        Expected fields
      </span>
      <ul className="flex flex-col gap-1">
        {entries.map((entry) => (
          <li key={entry.key} className="flex items-center gap-2 text-xs font-mono">
            <StatusIcon status={entry.status} />
            <span className="text-foreground">{entry.key}</span>
            <span className="text-muted-foreground">{entry.type}</span>
            {!entry.required && (
              <span className="text-[10px] font-sans text-muted-foreground">optional</span>
            )}
            <span className={cn('ml-auto text-[10px] font-sans', STATUS_COLOR[entry.status])}>
              {STATUS_LABEL[entry.status]}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
