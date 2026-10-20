import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { useQueries } from '@tanstack/react-query'
import { Box, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Eye, Pencil, Search, X } from 'lucide-react'
import { useIsSourceManaged } from '@/features/projects/queries/useProjectIntegrations'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { CopyValueButton } from '@/components/CopyValueButton'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { listFieldsForResource } from '@/features/fields/api'
import { fieldListForResourceQueryKey, useFieldListForResource } from '@/features/fields/queries/useFieldList'
import { useUIStore } from '@/lib/store'
import type { Resource } from '@/types/resource'
import type { Field } from '@/types/field'
import { AlsoOnEnvironments } from '@/features/fields/components/FieldEnvironmentNotes'
import { FieldFlags } from '@/features/fields/components/FieldFlags'
import { FieldDetails } from '@/features/fields/components/FieldRow'
import { FieldColumnHeaders, FieldName } from '@/features/fields/components/FieldColumns'
import {
  FIELD_ACTIONS_CELL,
  FIELD_DETAILS_CELL,
  FIELD_ROW_GRID,
  stackedDetailsIndent,
  useFieldColumnStyle,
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

// ── View state: filter + expansion ─────────────────────────────────────────────

interface TreeView {
  /** Lower-cased filter text; empty when not filtering. */
  query: string
  isExpanded: (path: string) => boolean
  toggle: (path: string) => void
  /** Whether the viewer may edit the project's Resources; a nested Resource's open button reads
   *  Edit only then, and only when that Resource isn't source-managed (ADR 038 §2). */
  canEditResources: boolean
}

const TreeViewContext = createContext<TreeView>({ query: '', isExpanded: () => false, toggle: () => {}, canEditResources: true })

/** While filtering, a row is shown when its name matches (`data-match`); a row that only groups
 *  others — a nested shape, an "Inherited from" line, `data` — stays while anything under it matches.
 *  Which rows matched is only known once every level has rendered, so CSS decides that part. */
const HIDE_UNLESS_SUBTREE_MATCHES = '[[data-subtree]:not(:has([data-match]))>&]:hidden'

function filterProps(query: string, name: string, groupsOthers: boolean): { 'data-match'?: true; hidden?: string } {
  if (!query) return {}
  if (name.toLowerCase().includes(query)) return { 'data-match': true }
  return { hidden: groupsOthers ? HIDE_UNLESS_SUBTREE_MATCHES : 'hidden' }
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
  /** Where this level's field paths start — the chain Resource's id at the top (`<id>:`), then the
   *  dotted path of the field it hangs under (`<id>:items.unit.`). Keys expansion. */
  pathPrefix: string
}

function ResourceLevel({ resource, depth, allResources, visitedIds, environments, pathPrefix }: ResourceLevelProps) {
  const { data: fields, isLoading } = useFieldListForResource(resource.id)
  const { query } = useContext(TreeViewContext)
  const comparison = useMemo(() => compareFields(fields ?? [], environments ?? null), [fields, environments])

  return (
    <div className="flex flex-col gap-px">
      {isLoading && (
        // Counts as a match while filtering, so "No field matches" waits for the level to arrive.
        <div role="row" data-match={query ? true : undefined} className={cn(FIELD_ROW_GRID, 'h-7 px-2')}>
          <span role="cell" className="flex items-center h-full">
            <NameIndent depth={depth} />
            <Skeleton className="h-4 w-28 ml-4" />
          </span>
        </div>
      )}

      {!isLoading && !query && (!fields || fields.length === 0) && (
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
          path={`${pathPrefix}${field.name}`}
        />
      ))}

      {!isLoading && !query && comparison.alsoOn.length > 0 && (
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
  path: string
}

function TreeFieldRow({ field, depth, allResources, visitedIds, environmentNote, path }: TreeFieldRowProps) {
  const { query, isExpanded, toggle, canEditResources } = useContext(TreeViewContext)
  const expanded = isExpanded(path)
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
  const nestedManaged = useIsSourceManaged(nestedResource)
  const nestedEditable = canEditResources && !nestedManaged

  const { hidden, ...match } = filterProps(query, field.name, !!nestedResource)

  return (
    <div data-subtree className="flex flex-col gap-px">
      {/* `group/row` scopes the hover/focus reveal to this row only — a plain `group` on a wrapper
          that also held the nested level revealed every descendant's pencil at once. */}
      <div role="row" {...match} className={cn(FIELD_ROW_GRID, 'group/row min-h-7 px-2 rounded-md text-xs hover:bg-muted/40 focus-within:bg-muted/40', hidden)}>
        <span role="cell" data-field-col="name" className={cn('flex items-center self-stretch min-w-0 font-mono', greyed ? 'text-muted-foreground' : 'text-foreground')}>
          <NameIndent depth={depth} />
          {nestedResource ? (
            <button
              type="button"
              onClick={() => toggle(path)}
              // While filtering every shape stays open: folding one would hide the matches inside it.
              disabled={!!query}
              aria-expanded={expanded}
              aria-label={`${field.name}: toggle ${nestedResource.name} shape`}
              className="flex items-center min-w-0 min-h-6 pr-1 rounded-sm text-left"
            >
              <span className="w-4 shrink-0 flex items-center justify-center text-muted-foreground">
                {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              </span>
              <FieldName name={field.name} />
            </button>
          ) : (
            <>
              <span className="w-4 shrink-0" aria-hidden="true" />
              <FieldName name={field.name} />
            </>
          )}
        </span>
        <span role="cell" data-field-col="type" className="min-w-0 font-mono">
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
        <span role="cell" className={cn('flex items-center justify-end gap-0.5', FIELD_ACTIONS_CELL)}>
          <CopyValueButton
            value={field.name}
            label={`field name ${field.name}`}
            iconSize={12}
            className="rounded-md hover:bg-muted group-hover/row:opacity-100 group-focus-within/row:opacity-100"
          />
          {nestedResource && (
            <button
              type="button"
              onClick={() => openResourceFieldManager(nestedResource.id)}
              aria-label={`${nestedEditable ? 'Edit' : 'View'} ${nestedResource.name}`}
              title={`${nestedEditable ? 'Edit' : 'View'} ${nestedResource.name}`}
              className="h-6 w-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100 focus-visible:opacity-100"
            >
              {nestedEditable ? <Pencil size={12} /> : <Eye size={12} />}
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
          pathPrefix={`${path}.`}
        />
      )}
    </div>
  )
}

// ── Envelope ───────────────────────────────────────────────────────────────────

/** How the endpoint wraps the Resource (ADR 030): drawn as the tree's own root rows. */
export interface ResponseEnvelope {
  underData: boolean
  isList: boolean
  isPaginated: boolean
}

/** A root key the envelope adds — `links`/`meta` on a paginator — that isn't part of the Resource. */
function EnvelopeKeyRow({ name, details }: { name: string; details: string }) {
  const { query } = useContext(TreeViewContext)
  const { hidden, ...match } = filterProps(query, name, false)
  return (
    <div role="row" {...match} className={cn(FIELD_ROW_GRID, 'min-h-7 px-2 rounded-md text-xs', hidden)}>
      <span role="cell" data-field-col="name" className="flex items-center min-w-0 font-mono text-foreground">
        <span className="w-4 shrink-0" aria-hidden="true" />
        <FieldName name={name} />
      </span>
      <span role="cell" data-field-col="type" className="font-mono text-muted-foreground">object</span>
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
  const { query } = useContext(TreeViewContext)
  return chain.map((r, i) => (
    <div key={r.id} data-subtree className="flex flex-col gap-px">
      {i > 0 && (
        <div role="row" className={cn('flex items-stretch px-2 pt-2 pb-0.5', query && HIDE_UNLESS_SUBTREE_MATCHES)}>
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
        pathPrefix={`${r.id}:`}
      />
    </div>
  ))
}

/** `data` as the root row of a wrapped response, expanded by default. */
function EnvelopeDataRow({ resource, isList, children }: { resource: Resource; isList: boolean; children: ReactNode }) {
  // Its own state, not the tree's: Expand/Collapse all is about nested shapes, and `data` is the
  // Resource itself. A filter looks inside it either way.
  const [expanded, setExpanded] = useState(true)
  const { query } = useContext(TreeViewContext)
  const label = `${resource.name}${isList ? '[]' : ''}`
  const { hidden, ...match } = filterProps(query, 'data', true)
  const open = expanded || !!query

  return (
    <div data-subtree className="flex flex-col gap-px">
      <div role="row" {...match} className={cn(FIELD_ROW_GRID, 'min-h-7 px-2 rounded-md text-xs hover:bg-muted/40 focus-within:bg-muted/40', hidden)}>
        <span role="cell" data-field-col="name" className="flex items-center self-stretch min-w-0 font-mono text-foreground">
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            disabled={!!query}
            aria-expanded={open}
            aria-label={`data: toggle ${resource.name} shape`}
            className="flex items-center min-w-0 h-6 pr-1 rounded-sm"
          >
            <span className="w-4 shrink-0 flex items-center justify-center text-muted-foreground">
              {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </span>
            <span className="truncate">data</span>
          </button>
        </span>
        <span role="cell" data-field-col="type" className="flex items-center gap-1 min-w-0 font-mono text-foreground" title={label}>
          <Box size={12} className="shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="truncate">{label}</span>
        </span>
        <span role="cell" />
        <span role="cell" className={cn(FIELD_DETAILS_CELL, stackedDetailsIndent(1), 'text-muted-foreground')}>{isList ? 'A list of the shared Resource' : 'The shared Resource'}</span>
        <span role="cell" className={FIELD_ACTIONS_CELL} />
      </div>
      {open && children}
    </div>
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
  /** Show a filter box (on a Resource with enough fields, or nested shapes, to need one) and
   *  Expand/Collapse all (when a field nests another Resource) above the tree. */
  controls?: boolean
  /** The viewer's edit right on the project's Resources (labels nested open buttons Edit or View). */
  canEditResources?: boolean
}

/** A filter box earns its place from this many fields (own + inherited) up. */
const FILTER_MIN_FIELDS = 10

export function ResourceContractTree({ resourceId, allResources, environments, envelope, controls, canEditResources = true }: ResourceContractTreeProps) {
  const columnStyle = useFieldColumnStyle('response')
  const [filter, setFilter] = useState('')
  const [expansion, setExpansion] = useState<{ all: boolean; overrides: Record<string, boolean> }>({ all: false, overrides: {} })
  const resource = allResources.find((r) => r.id === resourceId)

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

  // The chain's field lists, read from the cache the levels below fill — `enabled: false` only
  // observes, each level fetches its own — to decide which controls are worth showing.
  const chainFields = useQueries({
    queries: chain.map((r) => ({
      queryKey: fieldListForResourceQueryKey(r.id),
      queryFn: () => listFieldsForResource(r.id),
      enabled: false,
    })),
  })
  const fieldCount = chainFields.reduce((n, q) => n + (q.data?.length ?? 0), 0)
  const hasNested = chainFields.some((q) =>
    q.data?.some((f) => !!f.resource_id && allResources.some((r) => r.id === f.resource_id)),
  )

  const query = filter.trim().toLowerCase()
  // A filter opens every nested shape — even one the user closed — so nothing inside is missed; the
  // user's own expansion comes back when the filter is cleared.
  const view: TreeView = {
    query,
    isExpanded: (path) => (query ? true : (expansion.overrides[path] ?? expansion.all)),
    toggle: (path) =>
      setExpansion((s) => ({ ...s, overrides: { ...s.overrides, [path]: !(s.overrides[path] ?? s.all) } })),
    canEditResources,
  }

  if (!resource) return null

  // Nested shapes hide most of a tree behind chevrons, so they earn the filter too.
  const showFilter = controls && (fieldCount >= FILTER_MIN_FIELDS || hasNested || !!filter)
  const showExpandAll = controls && hasNested

  return (
    <TreeViewContext.Provider value={view}>
      {(showFilter || showExpandAll) && (
        <div className="flex items-center gap-2">
          {showFilter && (
            <div className="relative w-full max-w-64">
              <Search
                size={12}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && filter) {
                    e.preventDefault()
                    setFilter('')
                  }
                }}
                placeholder={`Filter ${resource.name} fields`}
                aria-label={`Filter ${resource.name} fields`}
                className="h-7 pl-7 pr-7 text-xs"
              />
              {filter && (
                <button
                  type="button"
                  onClick={() => setFilter('')}
                  aria-label="Clear filter"
                  title="Clear filter"
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 h-6 w-6 rounded-sm flex items-center justify-center text-muted-foreground hover:text-foreground"
                >
                  <X size={11} />
                </button>
              )}
            </div>
          )}
          {showExpandAll && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
              onClick={() => setExpansion((s) => ({ all: !s.all, overrides: {} }))}
            >
              {expansion.all ? <ChevronsDownUp size={12} /> : <ChevronsUpDown size={12} />}
              {expansion.all ? 'Collapse all' : 'Expand all'}
            </Button>
          )}
        </div>
      )}
      <div
        role="table"
        aria-label={`${resource.name} contract`}
        className="@container flex flex-col gap-px"
        data-field-columns="response"
        data-subtree
        style={columnStyle}
      >
        <FieldColumnHeaders side="response" />
        {query && (
          // Shown by CSS once nothing in the tree carries `data-match`.
          <div role="row" className="hidden px-2 py-1.5 [[data-subtree]:not(:has([data-match]))>&]:block">
            <span role="cell" className="text-xs text-muted-foreground">
              No {resource.name} field matches “{filter.trim()}”.
            </span>
          </div>
        )}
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
    </TreeViewContext.Provider>
  )
}
