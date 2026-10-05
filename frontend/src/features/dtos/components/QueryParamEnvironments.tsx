import { SlidersHorizontal } from 'lucide-react'
import { cn } from '@/lib/utils'
import { FieldEnvironmentNoteChips } from '@/features/fields/components/FieldEnvironmentNotes'
import { FieldFlags } from '@/features/fields/components/FieldFlags'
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
  if (!params.some((p) => p.note)) return null

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-col gap-0.5">
        <span className="text-xs font-medium text-foreground flex items-center gap-1.5">
          <SlidersHorizontal size={12} className="text-muted-foreground" aria-hidden="true" />
          Query parameters by environment
        </span>
        <p className="text-[11px] text-muted-foreground">
          Compared with {reference.name}. Set their values in the Params tab.
        </p>
      </div>
      <ul className="flex flex-col gap-0.5" aria-label="Query parameters by environment">
        {params.map((param) => (
          <li key={param.key} className="flex items-center gap-2 px-2 py-0.5 text-xs">
            <span
              className={cn(
                'font-mono w-32 shrink-0 truncate',
                param.note?.greyed ? 'text-muted-foreground' : 'text-foreground',
              )}
              title={param.key}
            >
              {param.key}
            </span>
            <span className="w-16 shrink-0">
              <FieldFlags required={param.required} nullable={false} side="request" />
            </span>
            {param.note && <FieldEnvironmentNoteChips note={param.note} />}
          </li>
        ))}
      </ul>
    </div>
  )
}
