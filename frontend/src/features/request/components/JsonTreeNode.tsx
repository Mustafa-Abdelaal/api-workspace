import { useEffect, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, Layers } from 'lucide-react'
import { cn } from '@/lib/utils'
import { CopyValueButton } from '@/components/CopyValueButton'
import { UseAsVariableButton } from '@/components/response/UseAsVariableButton'
import { jsonValueMatchesQuery } from '@/lib/jsonTreeSearch'

/** Below this depth, a leaf's `keyName` is no longer treated as a candidate match against
 * the linked resource's own field names for the "View in contract" action — depth 1 covers
 * a flat object response, depth 2 covers the common list-endpoint shape (an array of those
 * objects). Matching indefinitely deeper risks false positives from unrelated nested fields
 * that happen to share a name (e.g. a generic "id"), and resolving which nested resource
 * actually owns a deeper field would need the same wavefront resource-chasing
 * `useDriftValidation` already does — out of scope for this action (2026-08-20 UX audit
 * §19/§20 "closes the last open edge of the Run↔Contract loop"). */
const CONTRACT_FIELD_MAX_DEPTH = 2

// Static lookup keeps Tailwind's class scanner happy — inline styles are forbidden.
const DEPTH_CLASSES = ['pl-0', 'pl-4', 'pl-8', 'pl-12', 'pl-16', 'pl-20', 'pl-24', 'pl-28'] as const

function depthClass(depth: number): string {
  return DEPTH_CLASSES[Math.min(depth, DEPTH_CLASSES.length - 1)] ?? 'pl-28'
}

interface JsonTreeNodeProps {
  value: unknown
  keyName?: string
  depth?: number
  /** Bumped by the parent's "Expand all" / "Collapse all" control. Every node reacts, regardless of its own local state. */
  expandToken?: number
  /** The expanded state to force when `expandToken` changes. */
  expandTarget?: boolean
  /** This node's JSON path from the response root (e.g. `data.items[0].id`), built from real array
   * indices. A list item has no `keyName` (no visible label — Postman doesn't number them), so the
   * path is what names it, e.g. its arrow reads "Expand data.items[0]". Empty at the root, where
   * there is nothing meaningful to copy a path to. */
  path?: string
  /** Owning project/environment, forwarded to each leaf's "Use as variable" action. `null`/`undefined`
   * disables the corresponding scope option (e.g. a scratchpad tab with no project). */
  projectId?: string | null
  environmentId?: string | null
  /** Already-lowercased, trimmed search query from `ResponseBodyView`'s filter box
   * (2026-08-20 UX audit §21/§23). Empty/undefined renders normally. When set, branches
   * with no matching key/value anywhere below them are hidden, and any branch whose own
   * key matched is shown in full (unfiltered, unhighlighted) below that point. */
  filterQuery?: string
  /** The endpoint's linked Response Resource, and its own field names — enables the
   * "View in contract" leaf action when a leaf's key matches one of them (see
   * `CONTRACT_FIELD_MAX_DEPTH`). Omitted/empty disables the action entirely. */
  resourceId?: string | null
  resourceFieldNames?: Set<string>
  /** Overrides `CONTRACT_FIELD_MAX_DEPTH`: a response under `data` has one more level before the fields. */
  contractMaxDepth?: number
  onNavigateToContractField?: (resourceId: string, fieldName: string) => void
}

/** Wraps the first case-insensitive occurrence of `query` in `text` with a `<mark>`. No-op
 *  (returns `text` verbatim) when `query` is empty or absent from `text`. */
function renderHighlighted(text: string, query: string): ReactNode {
  if (!query) return text
  const idx = text.toLowerCase().indexOf(query)
  if (idx === -1) return text
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-yellow-500/40 text-inherit rounded-[1px]">{text.slice(idx, idx + query.length)}</mark>
      {text.slice(idx + query.length)}
    </>
  )
}

/** Last path segment, stripped of any trailing array index — `data.items[0].id` → `id`,
 * `tags[0]` → `tags`. Used to pre-fill the "Use as variable" key field. */
function suggestedVariableKey(path: string): string {
  const lastSegment = path.split('.').pop() ?? path
  return lastSegment.replace(/\[\d+\]$/, '') || 'value'
}

/** Without JSON quotes, colour alone would separate the text `"null"` from a real `null`, so
 * every non-text value is also semibold (null italic) and carries its type as a `title`. */
function LeafValue({ value, filterQuery = '' }: { value: unknown; filterQuery?: string }) {
  if (value === null) {
    return (
      <span title="null" className="text-muted-foreground font-mono text-xs italic font-semibold">
        {renderHighlighted('null', filterQuery)}
      </span>
    )
  }
  if (typeof value === 'string') {
    return (
      <span title="text" className="text-green-800 dark:text-green-400 font-mono text-xs">
        {value === '' ? <span className="italic text-muted-foreground">(empty)</span> : renderHighlighted(value, filterQuery)}
      </span>
    )
  }
  if (typeof value === 'number') {
    return (
      <span title="number" className="text-blue-700 dark:text-blue-400 font-mono text-xs font-semibold">
        {renderHighlighted(String(value), filterQuery)}
      </span>
    )
  }
  if (typeof value === 'boolean') {
    return (
      <span title="true/false" className="text-yellow-700 dark:text-yellow-400 font-mono text-xs font-semibold">
        {renderHighlighted(value ? 'true' : 'false', filterQuery)}
      </span>
    )
  }
  return <span className="text-muted-foreground font-mono text-xs">{renderHighlighted(String(value), filterQuery)}</span>
}

function CollapsedSummary({ value }: { value: Record<string, unknown> | unknown[] }) {
  if (Array.isArray(value)) {
    return (
      <span className="text-muted-foreground font-mono text-xs">
        {value.length} {value.length === 1 ? 'item' : 'items'}
      </span>
    )
  }
  const count = Object.keys(value).length
  return (
    <span className="text-muted-foreground font-mono text-xs">
      {count} {count === 1 ? 'field' : 'fields'}
    </span>
  )
}

export function JsonTreeNode({
  value,
  keyName,
  depth = 0,
  expandToken,
  expandTarget,
  path = '',
  projectId,
  environmentId,
  filterQuery,
  resourceId,
  resourceFieldNames,
  contractMaxDepth = CONTRACT_FIELD_MAX_DEPTH,
  onNavigateToContractField,
}: JsonTreeNodeProps) {
  const trimmedFilter = (filterQuery ?? '').trim().toLowerCase()

  // Nodes created while an expand-all/collapse-all is already active (e.g. newly mounted
  // descendants of a node that just expanded) start at that target instead of the depth default.
  const [expanded, setExpanded] = useState(() => (expandToken !== undefined ? !!expandTarget : depth < 2))

  // Reacts only when expandToken itself changes (an Expand/Collapse-all click) on an
  // already-mounted node — freshly mounted nodes pick up the target via the initializer above,
  // so this never stomps a manual per-node toggle the user made after the last click.
  useEffect(() => {
    if (expandToken !== undefined) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- driven by an explicit user click (token bump), not a render-triggered cascade
      setExpanded(!!expandTarget)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- expandTarget is only meaningful alongside a new expandToken
  }, [expandToken])

  if (value === null || typeof value !== 'object') {
    if (trimmedFilter && !jsonValueMatchesQuery(value, keyName, trimmedFilter)) {
      return null
    }
    return (
      <div className={cn('group flex items-center gap-1', depthClass(depth))}>
        {keyName !== undefined && (
          <span className="text-foreground font-mono text-xs shrink-0">
            {renderHighlighted(keyName, trimmedFilter)}:
          </span>
        )}
        <LeafValue value={value} filterQuery={trimmedFilter} />
        {path && (
          <>
            <CopyValueButton value={value === null ? 'null' : String(value)} label="value" />
            <CopyValueButton value={path} label="JSON path" />
            <UseAsVariableButton
              value={value === null ? 'null' : String(value)}
              suggestedKey={suggestedVariableKey(path)}
              projectId={projectId}
              environmentId={environmentId}
            />
            {resourceId && onNavigateToContractField && keyName !== undefined &&
              depth <= contractMaxDepth && resourceFieldNames?.has(keyName) && (
              <button
                type="button"
                className="shrink-0 w-6 h-6 flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 text-muted-foreground hover:text-foreground transition-colors rounded-sm"
                onClick={() => onNavigateToContractField(resourceId, keyName)}
                aria-label="View in contract"
                title={`View "${keyName}" in the Contract tab`}
              >
                <Layers size={10} />
              </button>
            )}
          </>
        )}
      </div>
    )
  }

  // A list item has no display key: it shows its value alone, in order (Postman doesn't number them).
  const entries: { displayKey?: string; path: string; value: unknown }[] = Array.isArray(value)
    ? (value as unknown[]).map((v, i) => ({ path: `${path}[${i}]`, value: v }))
    : Object.entries(value as Record<string, unknown>).map(([k, v]) => ({
        displayKey: k,
        path: path ? `${path}.${k}` : k,
        value: v,
      }))

  // If this container's own key already matched the query, show its whole subtree as-is
  // (unfiltered, unhighlighted) rather than filtering again inside a branch the user
  // already found by name — e.g. searching "items" shouldn't then hide every field of
  // the "items" object that doesn't itself contain the text "items".
  const selfKeyMatches = trimmedFilter !== '' && keyName !== undefined && keyName.toLowerCase().includes(trimmedFilter)
  const childFilter = selfKeyMatches ? '' : trimmedFilter
  const visibleEntries = childFilter
    ? entries.filter((entry) => jsonValueMatchesQuery(entry.value, entry.displayKey, childFilter))
    : entries

  if (trimmedFilter && !selfKeyMatches && visibleEntries.length === 0) {
    return null
  }

  // Force-expand while a filter is active so a match below is actually visible — matching
  // is worthless if the branch that contains it stays collapsed to its summary line.
  const isExpanded = trimmedFilter ? true : expanded

  return (
    <div className={depthClass(depth)}>
      <div className="group flex items-center gap-1">
        {/* type="button": the tree also renders inside the Workflow Edit view's <form> (a
            step's dry-run response) — a submit button there saved the workflow and swapped to Run (WF-02). */}
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          aria-expanded={isExpanded}
          aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${path || 'response'}`}
          disabled={!!trimmedFilter}
          className={cn(
            'text-muted-foreground w-6 h-6 flex items-center justify-center shrink-0 hover:text-foreground transition-colors',
            trimmedFilter && 'opacity-50',
          )}
        >
          {isExpanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
        </button>
        {keyName !== undefined && (
          <span className="text-foreground font-mono text-xs">{renderHighlighted(keyName, trimmedFilter)}:</span>
        )}
        {/* An unlabeled list item keeps its count while open, so its row isn't a bare arrow. */}
        {(!isExpanded || (keyName === undefined && depth > 0)) && (
          <CollapsedSummary value={value as Record<string, unknown> | unknown[]} />
        )}
        {path && <CopyValueButton value={path} label="JSON path" />}
      </div>

      {isExpanded && (
        <div>
          {visibleEntries.map((entry) => (
            <JsonTreeNode
              key={entry.path}
              value={entry.value}
              keyName={entry.displayKey}
              depth={depth + 1}
              expandToken={expandToken}
              expandTarget={expandTarget}
              path={entry.path}
              projectId={projectId}
              environmentId={environmentId}
              filterQuery={childFilter || undefined}
              resourceId={resourceId}
              resourceFieldNames={resourceFieldNames}
              contractMaxDepth={contractMaxDepth}
              onNavigateToContractField={onNavigateToContractField}
            />
          ))}
        </div>
      )}
    </div>
  )
}