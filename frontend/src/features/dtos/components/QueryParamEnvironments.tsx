import { SlidersHorizontal } from 'lucide-react'
import { cn } from '@/lib/utils'
import { FieldEnvironmentNoteChips } from '@/features/fields/components/FieldEnvironmentNotes'
import { FieldFlags } from '@/features/fields/components/FieldFlags'
import { FieldName } from '@/features/fields/components/FieldColumns'
import { FIELD_DETAILS_CELL, FIELD_ROW_GRID, useFieldColumnStyle } from '@/features/fields/components/fieldFormUtils'
import type { QueryParamComparison } from '@/lib/sourceFieldDiff'
import type { TaggedEnvironment } from '@/lib/sourcePresence'

interface QueryParamEnvironmentsProps {
  params: QueryParamComparison[]
  reference: TaggedEnvironment
}

/** The query parameters Source Sync environments disagree on (ADR 031 §7). Read-only: values live in
 *  the Params tab, which has no required flag, so this is the only place the difference shows.
 *  Renders nothing when every environment has the same parameters. */
export function QueryParamEnvironments({ params, reference }: QueryParamEnvironmentsProps) {
  // Follows the request body table's column widths, so its keys line up with the body fields above.
  const columnStyle = useFieldColumnStyle('request')
  if (!params.some((p) => p.note)) return null

  return (
    <div className="@container flex flex-col gap-1.5" data-field-columns="request" style={columnStyle}>
      <div className="flex flex-col gap-0.5">
        <span className="text-xs font-medium text-foreground flex items-center gap-1.5">
          <SlidersHorizontal size={12} className="text-muted-foreground" aria-hidden="true" />
          Query parameters by environment
        </span>
        <p className="text-[11px] text-muted-foreground">
          Compared with {reference.name}. Set their values in the Params tab.
        </p>
      </div>
      <ul className="flex flex-col gap-px" aria-label="Query parameters by environment">
        {params.map((param) => (
          // Same grid as the field tables, so a `required` tag sits in the column it does there.
          // Parameters every environment agrees on stay muted: the eye lands on the differences.
          <li key={param.key} className={cn(FIELD_ROW_GRID, 'min-h-7 px-2 text-xs')}>
            <span
              data-field-col="name"
              className={cn('flex min-w-0 font-mono', param.note && !param.note.greyed ? 'text-foreground' : 'text-muted-foreground')}
            >
              <FieldName name={param.key} />
            </span>
            <span className="min-w-0 col-start-3">
              <FieldFlags required={param.required} nullable={false} side="request" />
            </span>
            {param.note && (
              <span className={cn(FIELD_DETAILS_CELL, 'py-1')}>
                <FieldEnvironmentNoteChips note={param.note} />
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
