import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Pencil } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/skeleton'
import { useFieldListForResource } from '@/features/fields/queries/useFieldList'
import { useUIStore } from '@/lib/store'
import type { Resource } from '@/types/resource'
import type { Field, FieldType } from '@/types/field'
import { AlsoOnEnvironments, FieldEnvironmentNoteChips } from '@/features/fields/components/FieldEnvironmentNotes'
import { compareFields, type FieldComparison, type FieldEnvironmentNote } from '@/lib/sourceFieldDiff'

const TYPE_COLORS: Record<FieldType, string> = {
  string:  'text-blue-700 dark:text-blue-400',
  integer: 'text-orange-700 dark:text-orange-400',
  number:  'text-orange-700 dark:text-orange-400',
  boolean: 'text-yellow-700 dark:text-yellow-400',
  array:   'text-purple-700 dark:text-purple-400',
  object:  'text-purple-700 dark:text-purple-400',
  enum:    'text-green-700 dark:text-green-400',
}

// ── ResourceLevel ──────────────────────────────────────────────────────────────

interface ResourceLevelProps {
  resource: Resource
  label: string
  depth: number
  allResources: Resource[]
  visitedIds: Set<string>
  /** The Resource's own fields as each Source Sync environment has them (ADR 031 §7). Only the
   *  linked Resource's own level gets it: nested and inherited Resources are not compared. */
  environments?: FieldComparison | null
}

function ResourceLevel({ resource, label, depth, allResources, visitedIds, environments }: ResourceLevelProps) {
  const { data: fields, isLoading } = useFieldListForResource(resource.id)
  const comparison = useMemo(() => compareFields(fields ?? [], environments ?? null), [fields, environments])

  return (
    <div className={cn(depth > 0 && 'ml-4 border-l border-border/50 pl-3')}>
      <div className="flex items-center gap-1.5 py-1">
        <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
          {label}
        </span>
        <span className="font-mono text-xs text-foreground">{resource.name}</span>
      </div>

      {isLoading && (
        <div className="flex flex-col gap-1 pl-1 pb-1">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-5 w-36" />
        </div>
      )}

      {!isLoading && (!fields || fields.length === 0) && (
        <p className="text-[10px] text-muted-foreground pl-1 pb-1">No fields defined.</p>
      )}

      {!isLoading && fields && fields.length > 0 && (
        <div className="flex flex-col gap-0 pl-1 pb-1">
          {fields.map((field) => (
            <FieldRow
              key={field.id}
              field={field}
              depth={depth}
              allResources={allResources}
              visitedIds={visitedIds}
              environmentNote={comparison.notes.get(field.name)}
            />
          ))}
        </div>
      )}

      {!isLoading && <AlsoOnEnvironments groups={comparison.alsoOn} />}
    </div>
  )
}

// ── FieldRow ────────────────────────────────────────────────────────────────────

interface FieldRowProps {
  field: Field
  depth: number
  allResources: Resource[]
  visitedIds: Set<string>
  environmentNote?: FieldEnvironmentNote
}

function FieldRow({ field, depth, allResources, visitedIds, environmentNote }: FieldRowProps) {
  const [expanded, setExpanded] = useState(false)
  const openResourceFieldManager = useUIStore((s) => s.openResourceFieldManager)

  // A field's resource_id only produces a renderable nested link when it isn't
  // already on the current resource_id chain — guards a malformed multi-hop cycle
  // (A → B → A) from infinite-rendering; direct self-reference is already rejected
  // server-side by FieldService::assertValidResourceReference.
  const nestedResource =
    field.resource_id && !visitedIds.has(field.resource_id)
      ? allResources.find((r) => r.id === field.resource_id)
      : undefined

  return (
    <div className="flex flex-col group">
      <div className="flex items-center gap-2 py-0.5 text-[11px] text-muted-foreground">
        <span
          className={cn(
            'font-mono w-28 shrink-0 truncate',
            environmentNote?.greyed ? 'text-muted-foreground' : 'text-foreground/80',
          )}
        >
          {field.name}
        </span>
        {nestedResource ? (
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            aria-expanded={expanded}
            aria-label={`Toggle ${nestedResource.name} shape`}
            className={cn(
              'flex items-center gap-1 font-mono hover:underline underline-offset-2',
              environmentNote?.greyed ? 'text-muted-foreground' : 'text-purple-700 dark:text-purple-400',
            )}
          >
            {expanded ? <ChevronDown size={10} /> : <ChevronRight size={10} />}
            <span>{nestedResource.name}{field.type === 'array' ? '[]' : ''}</span>
          </button>
        ) : (
          <span className={cn('font-mono w-14 shrink-0', environmentNote?.greyed ? 'text-muted-foreground' : TYPE_COLORS[field.type])}>
            {field.type}
          </span>
        )}
        {nestedResource && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); openResourceFieldManager(nestedResource.id) }}
            aria-label={`Edit ${nestedResource.name}`}
            title={`Edit ${nestedResource.name}`}
            className="hidden group-hover:flex group-focus-within:flex items-center justify-center w-6 h-6 text-muted-foreground hover:text-foreground shrink-0"
          >
            <Pencil size={11} />
          </button>
        )}
        <span className="w-6 shrink-0 flex items-center justify-center">
          {field.required && (
            <span
              className="w-1.5 h-1.5 rounded-full bg-yellow-400"
              title="Required"
              aria-label="Required field"
            />
          )}
        </span>
        <span className="w-6 shrink-0 flex items-center justify-center">
          {field.nullable && (
            <span
              className="w-1.5 h-1.5 rounded-full border border-muted-foreground"
              title="Nullable"
              aria-label="Nullable field"
            />
          )}
        </span>
        {environmentNote && <FieldEnvironmentNoteChips note={environmentNote} />}
      </div>
      {nestedResource && expanded && (
        <ResourceLevel
          resource={nestedResource}
          label={field.type === 'array' ? `${field.name}[] →` : `${field.name} →`}
          depth={depth + 1}
          allResources={allResources}
          visitedIds={new Set(visitedIds).add(nestedResource.id)}
        />
      )}
    </div>
  )
}

// ── ResourceContractTree ───────────────────────────────────────────────────────

interface ResourceContractTreeProps {
  resourceId: string
  allResources: Resource[]
  /** The Resource's own fields as each Source Sync environment has them (ADR 031 §7). */
  environments?: FieldComparison | null
}

export function ResourceContractTree({ resourceId, allResources, environments }: ResourceContractTreeProps) {
  const resource = allResources.find((r) => r.id === resourceId)
  if (!resource) return null

  // Build ancestor chain: resource → parent → grandparent (cycle-safe)
  const chain: Resource[] = []
  const visited = new Set<string>()
  let current: Resource | undefined = resource
  while (current && !visited.has(current.id)) {
    visited.add(current.id)
    chain.push(current)
    if (!current.parent_id) break
    current = allResources.find((r) => r.id === current!.parent_id)
  }

  return (
    <div className="flex flex-col gap-0">
      {chain.map((r, i) => (
        <ResourceLevel
          key={r.id}
          resource={r}
          label={i === 0 ? 'Own Fields' : 'Extends'}
          depth={i}
          allResources={allResources}
          visitedIds={new Set([r.id])}
          environments={i === 0 ? environments : null}
        />
      ))}
    </div>
  )
}
