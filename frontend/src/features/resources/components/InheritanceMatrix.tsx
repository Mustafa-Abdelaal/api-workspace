import { Layers } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/skeleton'
import { useFieldListForResource } from '@/features/fields/queries/useFieldList'
import type { Resource } from '@/types/resource'
import { FieldFlags } from '@/features/fields/components/FieldFlags'
import {
  FIELD_ACTIONS_CELL,
  FIELD_DETAILS_CELL,
  FIELD_DETAILS_HEADER,
  FIELD_ROW_GRID,
} from '@/features/fields/components/fieldFormUtils'

interface InheritanceMatrixProps {
  /** The resource being edited. If `parent_id` is null, this component renders nothing. */
  resource: Resource
  /** The full resource list for the project — used to look up the parent's name. */
  allResources: Resource[]
  /** This resource's own field names — an inherited field sharing one of these names
   *  is shadowed by the resource's own value (2026-08-20 UX audit P2-5). */
  ownFieldNames?: Set<string>
}

export function InheritanceMatrix({ resource, allResources, ownFieldNames }: InheritanceMatrixProps) {
  const parentResource = allResources.find((r) => r.id === resource.parent_id)
  const { data: inheritedFields, isLoading } = useFieldListForResource(resource.parent_id)

  // No parent — nothing to show
  if (!resource.parent_id) return null

  return (
    <div className="flex flex-col gap-1">
      <div className="text-[11px] text-muted-foreground">
        Inherited from{' '}
        <span className="text-foreground font-mono">
          {parentResource?.name ?? resource.parent_id}
        </span>
      </div>

      {isLoading && (
        <div className="flex flex-col gap-1 px-2">
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-3/4" />
        </div>
      )}

      {!isLoading && (!inheritedFields || inheritedFields.length === 0) && (
        <p className="px-2 text-xs text-muted-foreground">Parent has no fields defined.</p>
      )}

      {!isLoading && inheritedFields && inheritedFields.length > 0 && (
        <div role="table" aria-label={`Fields inherited from ${parentResource?.name ?? 'the parent resource'}`} className="@container flex flex-col gap-px">
          <div role="row" className={cn(FIELD_ROW_GRID, 'h-6 px-2 text-[11px] font-medium text-muted-foreground border-b border-border/50 mb-0.5')}>
            <span role="columnheader">Field</span>
            <span role="columnheader">Type</span>
            <span role="columnheader"><span className="sr-only">Presence</span></span>
            <span role="columnheader" className={FIELD_DETAILS_HEADER}>Default</span>
            <span role="columnheader" />
          </div>
          {inheritedFields.map((field) => {
            const isShadowed = ownFieldNames?.has(field.name) ?? false
            return (
              <div
                key={field.id}
                role="row"
                className={cn(FIELD_ROW_GRID, 'min-h-7 px-2 text-xs')}
                data-testid={`inherited-field-${field.id}`}
              >
                <span role="cell" className="font-mono flex items-center gap-1 min-w-0 text-foreground">
                  <span className="truncate" title={field.name}>{field.name}</span>
                  {isShadowed && (
                    <span
                      className="text-amber-700 dark:text-amber-400 shrink-0"
                      title={`This resource defines its own "${field.name}" — the inherited value is not used.`}
                      aria-label={`${field.name} is overridden by this resource's own field`}
                    >
                      <Layers size={10} />
                    </span>
                  )}
                </span>
                <span role="cell" className="font-mono text-muted-foreground truncate">{field.type}</span>
                <span role="cell" className="min-w-0">
                  <FieldFlags required={field.required} nullable={field.nullable} side="response" />
                </span>
                <span role="cell" className={cn(FIELD_DETAILS_CELL, 'font-mono text-muted-foreground truncate')} title={field.default_value ?? undefined}>
                  {field.default_value && <span className="hidden font-sans @max-[48rem]:inline">default </span>}
                  {field.default_value}
                </span>
                <span role="cell" className={FIELD_ACTIONS_CELL} />
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
