import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/skeleton'
import { useFieldListForResource } from '@/features/fields/queries/useFieldList'
import type { Resource } from '@/types/resource'
import type { FieldType } from '@/types/field'

const TYPE_COLORS: Record<FieldType, string> = {
  string:  'text-blue-600 dark:text-blue-400',
  integer: 'text-orange-600 dark:text-orange-400',
  number:  'text-orange-600 dark:text-orange-400',
  boolean: 'text-yellow-600 dark:text-yellow-400',
  array:   'text-purple-600 dark:text-purple-400',
  object:  'text-purple-600 dark:text-purple-400',
  enum:    'text-green-600 dark:text-green-400',
}

// ── ResourceLevel ──────────────────────────────────────────────────────────────

interface ResourceLevelProps {
  resource: Resource
  label: string
  depth: number
}

function ResourceLevel({ resource, label, depth }: ResourceLevelProps) {
  const { data: fields, isLoading } = useFieldListForResource(resource.id)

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
        <p className="text-[10px] text-muted-foreground/60 pl-1 pb-1">No fields defined.</p>
      )}

      {!isLoading && fields && fields.length > 0 && (
        <div className="flex flex-col gap-0 pl-1 pb-1">
          {fields.map((field) => (
            <div
              key={field.id}
              className="flex items-center gap-2 py-0.5 text-[11px] text-muted-foreground"
            >
              <span className="font-mono text-foreground/80 w-28 shrink-0 truncate">{field.name}</span>
              <span className={cn('font-mono w-14 shrink-0', TYPE_COLORS[field.type])}>{field.type}</span>
              <span className={cn('w-6 shrink-0 text-center text-[10px]', field.required ? 'text-foreground/70' : 'text-muted-foreground/30')}>
                {field.required ? 'req' : '—'}
              </span>
              <span className={cn('w-6 shrink-0 text-center text-[10px]', field.nullable ? 'text-foreground/70' : 'text-muted-foreground/30')}>
                {field.nullable ? 'null' : '—'}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ── ResourceContractTree ───────────────────────────────────────────────────────

interface ResourceContractTreeProps {
  resourceId: string
  allResources: Resource[]
}

export function ResourceContractTree({ resourceId, allResources }: ResourceContractTreeProps) {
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
        />
      ))}
    </div>
  )
}
