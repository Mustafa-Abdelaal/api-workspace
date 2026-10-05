import { useMemo, useState, type ReactNode } from 'react'
import { Box, ChevronDown, ChevronRight, Pencil } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/skeleton'
import { useFieldListForResource } from '@/features/fields/queries/useFieldList'
import { useUIStore } from '@/lib/store'
import type { Resource } from '@/types/resource'
import type { Field } from '@/types/field'
import { AlsoOnEnvironments } from '@/features/fields/components/FieldEnvironmentNotes'
import { FieldFlags } from '@/features/fields/components/FieldFlags'
import { FieldDetails } from '@/features/fields/components/FieldRow'
import {
  FIELD_ACTIONS_CELL,
  FIELD_DETAILS_CELL,
  FIELD_DETAILS_HEADER,
  FIELD_ROW_GRID,
  stackedDetailsIndent,
} from '@/features/fields/components/fieldFormUtils'
import { compareFields, type FieldComparison, type FieldEnvironmentNote } from '@/lib/sourceFieldDiff'

/** Indent guides for one row: a 16px step per nesting level, each with a hairline guide. The indent
 *  lives inside the name cell, so the type and presence columns stay aligned at every depth (they
 *  used to shift right with each level). */
function NameIndent({ depth }: { depth: number }) {
  return Array.from({ length: depth }, (_, i) => (
    <span
      key={i}
      aria-hidden="true"
      className="relative w-4 shrink-0 self-stretch before:absolute before:inset-y-0 before:left-[7px] before:w-px before:bg-border"
    />
  ))
}

// ── ResourceLevel ──────────────────────────────────────────────────────────────

interface ResourceLevelProps {
  resource: Resource
  depth: number
  allResources: Resource[]
  visitedIds: Set<string>
  /** The Resource's own fields as each Source Sync environment has them (ADR 031 §7). Only the
   *  linked Resource's own level gets it: nested and inherited Resources are not compared. */
  environments?: FieldComparison | null
}

function ResourceLevel({ resource, depth, allResources, visitedIds, environments }: ResourceLevelProps) {
  const { data: fields, isLoading } = useFieldListForResource(resource.id)
  const comparison = useMemo(() => compareFields(fields ?? [], environments ?? null), [fields, environments])

  return (
    <div className="flex flex-col gap-px">
      {isLoading && (
        <div role="row" className={cn(FIELD_ROW_GRID, 'h-7 px-2')}>
          <span role="cell" className="flex items-center h-full">
            <NameIndent depth={depth} />
            <Skeleton className="h-4 w-28 ml-4" />
          </span>
        </div>
      )}

      {!isLoading && (!fields || fields.length === 0) && (
        <div role="row" className={cn(FIELD_ROW_GRID, 'h-7 px-2')}>
          <span role="cell" className="col-span-full flex items-center h-full text-xs text-muted-foreground">
            <NameIndent depth={depth} />
            <span className="ml-4">No fields defined.</span>
          </span>
        </div>
      )}

      {!isLoading && fields?.map((field) => (
        <TreeFieldRow
          key={field.id}
          field={field}
          depth={depth}
          allResources={allResources}
          visitedIds={visitedIds}
          environmentNote={comparison.notes.get(field.name)}
        />
      ))}

      {!isLoading && comparison.alsoOn.length > 0 && (
        <div role="row">
          <span role="cell">
            <AlsoOnEnvironments groups={comparison.alsoOn} />
          </span>
        </div>
      )}
    </div>
  )
}

// ── TreeFieldRow ───────────────────────────────────────────────────────────────

interface TreeFieldRowProps {
  field: Field
  depth: number
  allResources: Resource[]
  visitedIds: Set<string>
  environmentNote?: FieldEnvironmentNote
}

function TreeFieldRow({ field, depth, allResources, visitedIds, environmentNote }: TreeFieldRowProps) {
  const [expanded, setExpanded] = useState(false)
  const openResourceFieldManager = useUIStore((s) => s.openResourceFieldManager)
  const greyed = environmentNote?.greyed

  // A field's resource_id only produces a renderable nested link when it isn't
  // already on the current resource_id chain — guards a malformed multi-hop cycle
  // (A → B → A) from infinite-rendering; direct self-reference is already rejected
  // server-side by FieldService::assertValidResourceReference.
  const nestedResource =
    field.resource_id && !visitedIds.has(field.resource_id)
      ? allResources.find((r) => r.id === field.resource_id)
      : undefined
  const nestedLabel = nestedResource ? `${nestedResource.name}${field.type === 'array' ? '[]' : ''}` : ''

  return (
    <>
      {/* `group/row` scopes the hover/focus reveal to this row only — a plain `group` on a wrapper
          that also held the nested level revealed every descendant's pencil at once. */}
      <div role="row" className={cn(FIELD_ROW_GRID, 'group/row min-h-7 px-2 rounded-md text-xs hover:bg-muted/40 focus-within:bg-muted/40')}>
        <span role="cell" className={cn('flex items-center self-stretch min-w-0 font-mono', greyed ? 'text-muted-foreground' : 'text-foreground')}>
          <NameIndent depth={depth} />
          {nestedResource ? (
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              aria-expanded={expanded}
              aria-label={`${field.name}: toggle ${nestedResource.name} shape`}
              className="flex items-center min-w-0 h-6 pr-1 rounded-sm"
            >
              <span className="w-4 shrink-0 flex items-center justify-center text-muted-foreground">
                {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              </span>
              <span className="truncate" title={field.name}>{field.name}</span>
            </button>
          ) : (
            <>
              <span className="w-4 shrink-0" aria-hidden="true" />
              <span className="truncate" title={field.name}>{field.name}</span>
            </>
          )}
        </span>
        <span role="cell" className="min-w-0 font-mono">
          {nestedResource ? (
            <span
              className={cn('flex items-center gap-1 min-w-0', greyed ? 'text-muted-foreground' : 'text-foreground')}
              title={nestedLabel}
            >
              <Box size={12} className="shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="truncate">{nestedLabel}</span>
            </span>
          ) : (
            <span className="block truncate text-muted-foreground">{field.type}</span>
          )}
        </span>
        <span role="cell" className="min-w-0">
          <FieldFlags required={field.required} nullable={field.nullable} side="response" />
        </span>
        <FieldDetails field={field} environmentNote={environmentNote} className={stackedDetailsIndent(depth + 1)} />
        <span role="cell" className={cn('flex items-center justify-end', FIELD_ACTIONS_CELL)}>
          {nestedResource && (
            <button
              type="button"
              onClick={() => openResourceFieldManager(nestedResource.id)}
              aria-label={`Edit ${nestedResource.name}`}
              title={`Edit ${nestedResource.name}`}
              className="h-6 w-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100 focus-visible:opacity-100"
            >
              <Pencil size={12} />
            </button>
          )}
        </span>
      </div>
      {nestedResource && expanded && (
        <ResourceLevel
          resource={nestedResource}
          depth={depth + 1}
          allResources={allResources}
          visitedIds={new Set(visitedIds).add(nestedResource.id)}
        />
      )}
    </>
  )
}

// ── Envelope ───────────────────────────────────────────────────────────────────

/** How the endpoint wraps the Resource (ADR 030): drawn as the tree's own root rows. */
export interface ResponseEnvelope {
  underData: boolean
  isList: boolean
  isPaginated: boolean
}

function TableHeader() {
  return (
    <div role="row" className={cn(FIELD_ROW_GRID, 'h-6 px-2 text-[11px] font-medium text-muted-foreground border-b border-border/50 mb-0.5')}>
      <span role="columnheader">Field</span>
      <span role="columnheader">Type</span>
      <span role="columnheader"><span className="sr-only">Presence</span></span>
      <span role="columnheader" className={FIELD_DETAILS_HEADER}>Details</span>
      <span role="columnheader"><span className="sr-only">Actions</span></span>
    </div>
  )
}

/** A root key the envelope adds — `links`/`meta` on a paginator — that isn't part of the Resource. */
function EnvelopeKeyRow({ name, details }: { name: string; details: string }) {
  return (
    <div role="row" className={cn(FIELD_ROW_GRID, 'min-h-7 px-2 rounded-md text-xs')}>
      <span role="cell" className="flex items-center min-w-0 font-mono text-foreground">
        <span className="w-4 shrink-0" aria-hidden="true" />
        <span className="truncate">{name}</span>
      </span>
      <span role="cell" className="font-mono text-muted-foreground">object</span>
      <span role="cell" />
      <span role="cell" className={cn(FIELD_DETAILS_CELL, stackedDetailsIndent(1), 'py-1 text-muted-foreground')}>{details}</span>
      <span role="cell" className={FIELD_ACTIONS_CELL} />
    </div>
  )
}

interface ResourceChainProps {
  chain: Resource[]
  depth: number
  allResources: Resource[]
  environments?: FieldComparison | null
}

/** The Resource's own fields, then each ancestor's under an "Inherited from" row. */
function ResourceChain({ chain, depth, allResources, environments }: ResourceChainProps) {
  return chain.map((r, i) => (
    <div key={r.id} className="flex flex-col gap-px">
      {i > 0 && (
        <div role="row" className="flex items-stretch px-2 pt-2 pb-0.5">
          <span role="cell" className="flex items-center text-[11px] text-muted-foreground">
            <NameIndent depth={depth} />
            Inherited from <span className="ml-1 font-mono text-foreground">{r.name}</span>
          </span>
        </div>
      )}
      <ResourceLevel
        resource={r}
        depth={depth}
        allResources={allResources}
        visitedIds={new Set([r.id])}
        environments={i === 0 ? environments : null}
      />
    </div>
  ))
}

/** `data` as the root row of a wrapped response, expanded by default. */
function EnvelopeDataRow({ resource, isList, children }: { resource: Resource; isList: boolean; children: ReactNode }) {
  const [expanded, setExpanded] = useState(true)
  const label = `${resource.name}${isList ? '[]' : ''}`

  return (
    <>
      <div role="row" className={cn(FIELD_ROW_GRID, 'min-h-7 px-2 rounded-md text-xs hover:bg-muted/40 focus-within:bg-muted/40')}>
        <span role="cell" className="flex items-center self-stretch min-w-0 font-mono text-foreground">
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            aria-expanded={expanded}
            aria-label={`data: toggle ${resource.name} shape`}
            className="flex items-center min-w-0 h-6 pr-1 rounded-sm"
          >
            <span className="w-4 shrink-0 flex items-center justify-center text-muted-foreground">
              {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </span>
            <span className="truncate">data</span>
          </button>
        </span>
        <span role="cell" className="flex items-center gap-1 min-w-0 font-mono text-foreground" title={label}>
          <Box size={12} className="shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="truncate">{label}</span>
        </span>
        <span role="cell" />
        <span role="cell" className={cn(FIELD_DETAILS_CELL, stackedDetailsIndent(1), 'text-muted-foreground')}>{isList ? 'A list of the shared Resource' : 'The shared Resource'}</span>
        <span role="cell" className={FIELD_ACTIONS_CELL} />
      </div>
      {expanded && children}
    </>
  )
}

// ── ResourceContractTree ───────────────────────────────────────────────────────

interface ResourceContractTreeProps {
  resourceId: string
  allResources: Resource[]
  /** The Resource's own fields as each Source Sync environment has them (ADR 031 §7). */
  environments?: FieldComparison | null
  /** Draw the endpoint's envelope (`data`, paginator keys) as the root rows — the Contract view's
   *  response tree. Omitted: the Resource's fields alone, as in the Resource manager. */
  envelope?: ResponseEnvelope
}

export function ResourceContractTree({ resourceId, allResources, environments, envelope }: ResourceContractTreeProps) {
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
    <div role="table" aria-label={`${resource.name} contract`} className="@container flex flex-col gap-px">
      <TableHeader />
      {envelope?.underData ? (
        <>
          <EnvelopeDataRow resource={resource} isList={envelope.isList}>
            <ResourceChain chain={chain} depth={1} allResources={allResources} environments={environments} />
          </EnvelopeDataRow>
          {envelope.isPaginated && (
            <>
              <EnvelopeKeyRow name="links" details="first, last, prev, next — added by Laravel’s paginator" />
              <EnvelopeKeyRow name="meta" details="current_page, per_page, total, … — added by Laravel’s paginator" />
            </>
          )}
        </>
      ) : (
        <ResourceChain chain={chain} depth={0} allResources={allResources} environments={environments} />
      )}
    </div>
  )
}
