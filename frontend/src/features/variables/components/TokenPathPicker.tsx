import { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useResourceList } from '@/features/resources/queries/useResourceList'
import { useFieldListForEndpoint, useFieldListForResource } from '@/features/fields/queries/useFieldList'
import { isUnderData, rootPathPrefix } from '@/lib/responseContract'
import type { Endpoint } from '@/types/endpoint'
import type { Resource } from '@/types/resource'
import type { Field, FieldType } from '@/types/field'

const TYPE_COLORS: Record<FieldType, string> = {
  string:  'text-blue-700 dark:text-blue-400',
  integer: 'text-orange-700 dark:text-orange-400',
  number:  'text-orange-700 dark:text-orange-400',
  boolean: 'text-yellow-700 dark:text-yellow-400',
  array:   'text-purple-700 dark:text-purple-400',
  object:  'text-purple-700 dark:text-purple-400',
  enum:    'text-green-700 dark:text-green-400',
}

interface TokenPathPickerProps {
  projectId: string
  /** The selected login endpoint: its Resource, shape and extra fields make the tree. */
  endpoint: Endpoint | null
  value: string
  onChange: (path: string) => void
  disabled?: boolean
}

/**
 * Lets the user click through a login endpoint's response field tree to build
 * a dotted response path (e.g. `data.user.token.access_token`), while always
 * keeping a manual-entry fallback available — not every login endpoint has a
 * linked resource.
 */
export function TokenPathPicker({ projectId, endpoint, value, onChange, disabled }: TokenPathPickerProps) {
  const { data: resources } = useResourceList(projectId)
  const { data: extraFields } = useFieldListForEndpoint(endpoint?.resource_id ? endpoint.id : null)
  const resourceId = endpoint?.resource_id ?? null
  // A list's first item is the one a token path can address (`data.0.token`, or `0.token` for a bare list).
  const prefix = !endpoint
    ? ''
    : isUnderData(endpoint)
      ? endpoint.response_shape === 'single' ? 'data' : 'data.0'
      : rootPathPrefix(endpoint)
  // A bare list is an array at the root: there is nowhere for extra keys to sit.
  const showExtras = !!endpoint && (isUnderData(endpoint) || endpoint.response_shape === 'single')

  return (
    <div className="flex flex-col gap-1.5">
      {resourceId && (
        <div className="border border-input rounded-md max-h-40 overflow-y-auto px-2 py-1.5">
          <PathLevel
            resourceId={resourceId}
            prefix={prefix}
            allResources={resources ?? []}
            visitedIds={new Set([resourceId])}
            onSelect={onChange}
          />
          {showExtras && extraFields?.map((field) => (
            <PathFieldRow
              key={field.id}
              field={field}
              prefix=""
              allResources={resources ?? []}
              visitedIds={new Set([resourceId])}
              onSelect={onChange}
            />
          ))}
        </div>
      )}
      <Input
        className="h-8 text-xs font-mono"
        placeholder="data.user.token.access_token"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        aria-label="Token response path"
      />
    </div>
  )
}

interface PathLevelProps {
  resourceId: string
  prefix: string
  allResources: Resource[]
  visitedIds: Set<string>
  onSelect: (path: string) => void
}

function PathLevel({ resourceId, prefix, allResources, visitedIds, onSelect }: PathLevelProps) {
  const { data: fields, isLoading } = useFieldListForResource(resourceId)

  if (isLoading) {
    return <Skeleton className="h-5 w-40" />
  }

  if (!fields || fields.length === 0) {
    return <p className="text-[10px] text-muted-foreground py-0.5">No fields defined.</p>
  }

  return (
    <div className="flex flex-col gap-0">
      {fields.map((field) => (
        <PathFieldRow
          key={field.id}
          field={field}
          prefix={prefix}
          allResources={allResources}
          visitedIds={visitedIds}
          onSelect={onSelect}
        />
      ))}
    </div>
  )
}

interface PathFieldRowProps {
  field: Field
  prefix: string
  allResources: Resource[]
  visitedIds: Set<string>
  onSelect: (path: string) => void
}

function PathFieldRow({ field, prefix, allResources, visitedIds, onSelect }: PathFieldRowProps) {
  const [expanded, setExpanded] = useState(false)
  const path = prefix ? `${prefix}.${field.name}` : field.name

  const nestedResource =
    field.resource_id && !visitedIds.has(field.resource_id)
      ? allResources.find((r) => r.id === field.resource_id)
      : undefined

  if (nestedResource) {
    return (
      <div className="flex flex-col">
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          aria-expanded={expanded}
          className="flex items-center gap-1 py-0.5 text-[11px] font-mono text-purple-700 dark:text-purple-400 hover:underline underline-offset-2"
        >
          {expanded ? <ChevronDown size={10} /> : <ChevronRight size={10} />}
          <span>{field.name}{field.type === 'array' ? '[]' : ''}</span>
        </button>
        {expanded && (
          <div className="ml-4 border-l border-border/50 pl-3">
            <PathLevel
              resourceId={nestedResource.id}
              prefix={path}
              allResources={allResources}
              visitedIds={new Set(visitedIds).add(nestedResource.id)}
              onSelect={onSelect}
            />
          </div>
        )}
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={() => onSelect(path)}
      className="flex items-center gap-2 py-0.5 text-[11px] font-mono text-foreground/80 hover:text-foreground hover:bg-muted/40 rounded px-1 -mx-1 text-left"
    >
      <span className={cn('shrink-0', TYPE_COLORS[field.type])}>{field.type}</span>
      <span>{path}</span>
    </button>
  )
}
