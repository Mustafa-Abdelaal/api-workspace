import { useEffect, useState, type FocusEvent, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, Layers } from 'lucide-react'
import { cn } from '@/lib/utils'
import { CopyValueButton } from '@/components/CopyValueButton'
import { UseAsVariableButton } from '@/components/response/UseAsVariableButton'
import { jsonValueMatchesQuery } from '@/lib/jsonTreeSearch'
import { markMatches } from '@/lib/jsonHighlight'

/** Below this depth, a leaf's `keyName` is no longer treated as a candidate match against
 * the linked resource's own field names for the "View in contract" action — depth 1 covers
 * a flat object response, depth 2 covers the common list-endpoint shape (an array of those
 * objects). Matching indefinitely deeper risks false positives from unrelated nested fields
 * that happen to share a name (e.g. a generic "id"), and resolving which nested resource
 * actually owns a deeper field would need the same wavefront resource-chasing
 * `useDriftValidation` already does — out of scope for this action (2026-08-20 UX audit
 * §19/§20 "closes the last open edge of the Run↔Contract loop"). */
const CONTRACT_FIELD_MAX_DEPTH = 2

/** Wraps the first case-insensitive occurrence of `query` in `text` with a `<mark>`. No-op
 *  (returns `text` verbatim) when `query` is empty or absent from `text`. */
function renderHighlighted(text: string, query: string): ReactNode {
  return markMatches(text, query)
}

/** Last path segment, stripped of any trailing array index — `data.items[0].id` → `id`,
 * `tags[0]` → `tags`. Used to pre-fill the "Use as variable" key field. */
function suggestedVariableKey(path: string): string {
  const lastSegment = path.split('.').pop() ?? path
  return lastSegment.replace(/\[\d+\]$/, '') || 'value'
}

/** Quotes now mark text, so `"null"` and `null` already differ; every non-text value is still
 * semibold (null italic) and carries its type as a `title`, a second cue besides colour. */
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
        {/* Quotes are aria-hidden so screen readers read the bare value and value queries
            (e.g. getByText('Alice')) still match; textContent stays `"Alice"`. */}
        <span aria-hidden="true">"</span>
        {renderHighlighted(value, filterQuery)}
        <span aria-hidden="true">"</span>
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

/** Row actions (copy, use as variable, view in contract) are mounted only for the row the
 * pointer is over, that holds keyboard focus, or whose "Use as variable" popover is open. A
 * big response has thousands of rows; mounting four buttons (one with three mutation hooks and
 * a popover) on every one of them froze "Expand all". State lives in each row, so moving
 * between rows re-renders two rows, not the tree. Focus is tracked on the row, which a keyboard
 * user reaches with Tab (leaf rows are tab stops; container rows have their fold button, or are tab stops
 * themselves when that button can't take focus). */
function useRowActions() {
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [pinned, setPinned] = useState(false)
  return {
    showActions: hovered || focused || pinned,
    setPinned,
    rowHandlers: {
      onMouseEnter: () => setHovered(true),
      onMouseLeave: () => setHovered(false),
      onFocus: () => setFocused(true),
      onBlur: (e: FocusEvent<HTMLElement>) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false)
      },
    },
  }
}

/** Reveal for a row action that is mounted only while its row is active: visible as soon as it mounts. The focus
 * ring is inset because a leaf row's `content-visibility:auto` clips anything drawn outside its box, and each
 * button is exactly one row tall, so the browser's outside outline would show only left and right. */
const ACTION_VISIBLE = 'opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring'

/** A row that is itself a tab stop (a leaf row, or a container row with no focusable fold button), so a keyboard
 * user can reach its actions: they mount when it gains focus. */
const ROW_TAB_STOP = 'rounded-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'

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
  /** When false, a non-matching branch is still rendered (full tree) and only its
   *  matching text is highlighted — the response search's default "keep the tree"
   *  mode. Defaults to `true` (today's filtering behaviour) so other callers keep
   *  filtering. */
  onlyMatches?: boolean
  /** The endpoint's linked Response Resource, and its own field names — enables the
   * "View in contract" leaf action when a leaf's key matches one of them (see
   * `CONTRACT_FIELD_MAX_DEPTH`). Omitted/empty disables the action entirely. */
  resourceId?: string | null
  resourceFieldNames?: Set<string>
  /** Overrides `CONTRACT_FIELD_MAX_DEPTH`: a response under `data` has one more level before the fields. */
  contractMaxDepth?: number
  onNavigateToContractField?: (resourceId: string, fieldName: string) => void
  /** When this node is the last child of its parent, no trailing comma is rendered. Defaults to
   * true so the root node (which has no parent) never gets one. */
  last?: boolean
  /** Nodes at or below this depth auto-expand on mount; forwarded to children unchanged. Default 2,
   * matching today's depth-based behaviour. ResponseBodyView passes Infinity for bodies up to
   * OPEN_ALL_LIMIT_BYTES so normal-size responses open fully. */
  defaultOpenDepth?: number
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
  onlyMatches = true,
  resourceId,
  resourceFieldNames,
  contractMaxDepth = CONTRACT_FIELD_MAX_DEPTH,
  onNavigateToContractField,
  last = true,
  defaultOpenDepth = 2,
}: JsonTreeNodeProps) {
  const trimmedFilter = (filterQuery ?? '').trim().toLowerCase()
  const { showActions, setPinned, rowHandlers } = useRowActions()

  // Nodes created while an expand-all/collapse-all is already active (e.g. newly mounted
  // descendants of a node that just expanded) start at that target instead of the depth default.
  const [expanded, setExpanded] = useState(() => (expandToken !== undefined ? !!expandTarget : depth < defaultOpenDepth))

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

  // ── Leaf ─────────────────────────────────────────────────────────────────────

  if (value === null || typeof value !== 'object') {
    if (trimmedFilter && onlyMatches && !jsonValueMatchesQuery(value, keyName, trimmedFilter)) {
      return null
    }
    return (
      // A leaf row with actions is a tab stop so a keyboard user can reach them: they mount when it
      // gains focus. `items-start` + `py-1` on the key/value keep the gutter, key and value aligned
      // at the top when a long value wraps; `content-visibility` lets the browser skip rows that
      // are scrolled out of view.
      <div
        className={cn(
          'group flex items-start gap-1 min-h-6 [content-visibility:auto] [contain-intrinsic-size:auto_24px]',
          path && ROW_TAB_STOP,
        )}
        {...(path ? { tabIndex: 0, role: 'group', 'aria-label': path, ...rowHandlers } : {})}
      >
        {/* Fixed 24px gutter so leaf keys line up with container rows whose gutter is the fold button. */}
        <span aria-hidden="true" className="w-6 h-6 shrink-0" />
        {keyName !== undefined && (
          <span className="text-foreground font-mono text-xs shrink-0 py-1">
            <span aria-hidden="true">"</span>
            {renderHighlighted(keyName, trimmedFilter)}
            <span aria-hidden="true">"</span>
            :
          </span>
        )}
        {/* Value and its trailing comma live in one span so the row's gap-1 never puts a space before the comma. */}
        <span className="font-mono text-xs py-1">
          <LeafValue value={value} filterQuery={trimmedFilter} />
          {!last && <span className="text-muted-foreground">,</span>}
        </span>
        {path && showActions && (
          <>
            <CopyValueButton value={value === null ? 'null' : String(value)} label="value" className={ACTION_VISIBLE} />
            <CopyValueButton value={path} label="JSON path" className={ACTION_VISIBLE} />
            <UseAsVariableButton
              value={value === null ? 'null' : String(value)}
              suggestedKey={suggestedVariableKey(path)}
              projectId={projectId}
              environmentId={environmentId}
              className={ACTION_VISIBLE}
              onOpenChange={setPinned}
            />
            {resourceId && onNavigateToContractField && keyName !== undefined &&
              depth <= contractMaxDepth && resourceFieldNames?.has(keyName) && (
                <button
                  type="button"
                  className={cn(
                    'shrink-0 w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded-sm',
                    ACTION_VISIBLE,
                  )}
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

  // ── Container (object or array) ──────────────────────────────────────────────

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
  // In "keep the tree" mode (onlyMatches=false) children keep highlighting even when
  // this container's own key matched, and no branch is hidden.
  const childFilter = onlyMatches && selfKeyMatches ? '' : trimmedFilter
  const visibleEntries =
    onlyMatches && childFilter
      ? entries.filter((entry) => jsonValueMatchesQuery(entry.value, entry.displayKey, childFilter))
      : entries

  if (onlyMatches && trimmedFilter && !selfKeyMatches && visibleEntries.length === 0) {
    return null
  }

  const containsMatch = jsonValueMatchesQuery(value, undefined, trimmedFilter)
  const foldLocked = onlyMatches ? !!trimmedFilter : !!trimmedFilter && containsMatch

  // Force-expand while a filter is active so a match below is actually visible — matching
  // is worthless if the branch that contains it stays collapsed to its summary line.
  const isExpanded = foldLocked ? true : expanded
  const isEmpty = visibleEntries.length === 0
  const isArray = Array.isArray(value)
  const openBracket = isArray ? '[' : '{'
  const closeBracket = isArray ? ']' : '}'
  const emptyBracket = isArray ? '[]' : '{}'
  const foldedBracket = isArray ? '[…]' : '{…}'
  const foldedSummary = isArray
    ? `${entries.length} ${entries.length === 1 ? 'item' : 'items'}`
    : `${entries.length} ${entries.length === 1 ? 'field' : 'fields'}`
  const comma = !last && <span className="text-muted-foreground">,</span>
  // The fold button is the container row's tab stop. A row with no focusable fold button (an empty `{}`/`[]`,
  // or any row while the search has text, which disables the button) is a tab stop itself, like a leaf row.
  const rowIsTabStop = !!path && (isEmpty || foldLocked)

  // The gutter column: a fold button on rows that can fold, otherwise a blank 24px span so
  // every row's key starts at the same x.
  const gutter = isEmpty ? (
    <span aria-hidden="true" className="w-6 h-6 shrink-0" />
  ) : (
    // type="button" is required: the tree also renders inside the Workflow edit form, where a
    // default submit button saved the workflow (bug WF-02).
    <button
      type="button"
      onClick={() => setExpanded((e) => !e)}
      aria-expanded={isExpanded}
      // A folded row's size is in its name too: the title on the `{…}` marker is for the mouse only.
      aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${path || 'response'}${isExpanded ? '' : ` (${foldedSummary})`}`}
      disabled={foldLocked}
      className={cn(
        'text-muted-foreground w-6 h-6 flex items-center justify-center shrink-0 hover:text-foreground transition-colors',
        foldLocked && 'opacity-50',
      )}
    >
      {isExpanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
    </button>
  )

  const keySpan = keyName !== undefined && (
    <span className="text-foreground font-mono text-xs shrink-0 py-1">
      <span aria-hidden="true">"</span>
      {renderHighlighted(keyName, trimmedFilter)}
      <span aria-hidden="true">"</span>
      :
    </span>
  )

  return (
    <div>
      <div
        className={cn('group flex items-start gap-1 min-h-6', rowIsTabStop && ROW_TAB_STOP)}
        {...rowHandlers}
        {...(rowIsTabStop ? { tabIndex: 0, role: 'group', 'aria-label': path } : {})}
      >
        {gutter}
        {keySpan}
        {isEmpty ? (
          <span className="font-mono text-xs text-muted-foreground py-1">
            {emptyBracket}
            {comma}
          </span>
        ) : isExpanded ? (
          <span className="font-mono text-xs text-muted-foreground py-1">{openBracket}</span>
        ) : (
          // The folded marker stays raw JSON; its size is a hover tooltip for the mouse and part of the
          // fold button's name for keyboard and screen-reader users.
          <span className="font-mono text-xs text-muted-foreground py-1" title={foldedSummary}>
            {foldedBracket}
            {comma}
          </span>
        )}
        {path && showActions && <CopyValueButton value={path} label="JSON path" className={ACTION_VISIBLE} />}
      </div>

      {isExpanded && !isEmpty && (
        // One even indent step per nesting level; the border-l guide line runs under the
        // parent's arrow and every level adds the same ~17px (ml-3 + pl-1).
        <div className="ml-3 pl-1 border-l border-foreground/20">
          {visibleEntries.map((entry, i) => (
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
              last={i === visibleEntries.length - 1}
              defaultOpenDepth={defaultOpenDepth}
              filterQuery={childFilter || undefined}
              onlyMatches={onlyMatches}
              resourceId={resourceId}
              resourceFieldNames={resourceFieldNames}
              contractMaxDepth={contractMaxDepth}
              onNavigateToContractField={onNavigateToContractField}
            />
          ))}
        </div>
      )}

      {isExpanded && !isEmpty && (
        <div className="group flex items-start gap-1 min-h-6">
          <span aria-hidden="true" className="w-6 h-6 shrink-0" />
          <span className="font-mono text-xs text-muted-foreground py-1">
            {closeBracket}
            {comma}
          </span>
        </div>
      )}
    </div>
  )
}
