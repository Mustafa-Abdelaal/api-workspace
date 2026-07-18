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

interface InheritanceMatrixProps {
  /** The resource being edited. If `parent_id` is null, this component renders nothing. */
  resource: Resource
  /** The full resource list for the project — used to look up the parent's name. */
  allResources: Resource[]
}

export function InheritanceMatrix({ resource, allResources }: InheritanceMatrixProps) {
  const parentResource = allResources.find((r) => r.id === resource.parent_id)
  const { data: inheritedFields, isLoading } = useFieldListForResource(resource.parent_id)

  // No parent — nothing to show
  if (!resource.parent_id) return null

  return (
    <div className="flex flex-col gap-1">
      <div className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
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
        <div className="flex flex-col gap-0.5 rounded-sm border border-border/50 bg-muted/10 p-1">
          {/* Column header */}
          <div className="flex items-center gap-2 px-2 py-0.5 text-[10px] text-muted-foreground/60 uppercase tracking-wide border-b border-border/30">
            <span className="w-32 shrink-0">Name</span>
            <span className="w-16 shrink-0">Type</span>
            <span className="w-8 text-center shrink-0">Req</span>
            <span className="w-8 text-center shrink-0">Null</span>
          </div>
          {inheritedFields.map((field) => (
            <div
              key={field.id}
              className="flex items-center gap-2 px-2 py-0.5 text-xs text-muted-foreground"
              data-testid={`inherited-field-${field.id}`}
            >
              <span className="font-mono w-32 truncate shrink-0">{field.name}</span>
              <span className={cn('font-mono w-16 shrink-0 opacity-70', TYPE_COLORS[field.type])}>
                {field.type}
              </span>
              <span className="w-8 text-center shrink-0">
                {field.required ? 'req' : '—'}
              </span>
              <span className="w-8 text-center shrink-0">
                {field.nullable ? 'null' : '—'}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
