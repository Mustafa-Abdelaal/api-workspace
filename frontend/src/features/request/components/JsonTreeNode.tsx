import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, Layers } from 'lucide-react'
import { cn } from '@/lib/utils'
import { CopyValueButton } from '@/components/CopyValueButton'
import { UseAsVariableButton } from '@/components/response/UseAsVariableButton'
import { jsonValueMatchesQuery } from '@/lib/jsonTreeSearch'
import { markMatches } from '@/lib/jsonHighlight'
import { JsonMarksContext, MARK_NOTE_CLASS, MARKED_CLASS } from '@/lib/jsonMarks'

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
  if (typeof value === 'number' || typeof value === 'bigint') {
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

/** The tree is one tab stop: the store names the one row whose tabIndex is 0 (the last row that held focus),
 * every other row is -1 and reached with the arrow keys (see `JsonTreeRoot`). The id lives outside React state and
 * each row subscribes to a yes/no ("is it me?"), so moving focus re-renders two rows, not every row of the tree. */
interface FocusStore {
  get: () => string
  set: (id: string) => void
  subscribe: (listener: () => void) => () => void
}

function createFocusStore(): FocusStore {
  let activeId = ''
  const listeners = new Set<() => void>()
  return {
    get: () => activeId,
    set: (id) => {
      if (id === activeId) return
      activeId = id
      listeners.forEach((l) => l())
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}

interface TreeFocus {
  store: FocusStore
  foldMemory?: FoldMemory
}

/** Where a tree keeps which nodes the reader opened or folded, so a tree that is rebuilt (the reader came back to
 * its tab) opens the same way. `get` is read when a node first appears; `set` is told of every fold a reader makes
 * and every Expand all / Collapse all. A node with nothing remembered keeps the depth default. */
export interface FoldMemory {
  get: (path: string) => boolean | undefined
  set: (path: string, open: boolean) => void
}
const TreeFocusContext = createContext<TreeFocus | null>(null)

/** Row actions (copy, use as variable, view in contract) are mounted only for the row the
 * pointer is over, that holds keyboard focus, or whose "Use as variable" popover is open. A
 * big response has thousands of rows; mounting four buttons (one with three mutation hooks and
 * a popover) on every one of them froze "Expand all". State lives in each row, and the
 * tab stop is a per-row yes/no from the focus store, so moving between rows re-renders two rows, not the tree. A row is a `treeitem`: focus lands on it with
 * the arrow keys, which mounts its actions, and Tab then walks into them. */
function useRowActions(id: string, depth: number) {
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [pinned, setPinned] = useState(false)
  const treeFocus = useContext(TreeFocusContext)
  const store = treeFocus?.store
  const subscribe = useCallback((listener: () => void) => store?.subscribe(listener) ?? (() => {}), [store])
  const isTabStop = useSyncExternalStore(subscribe, () => store?.get() === id)
  return {
    showActions: hovered || focused || pinned,
    setPinned,
    rowProps: {
      role: 'treeitem' as const,
      'aria-level': depth + 1,
      'data-row-id': id,
      tabIndex: isTabStop ? 0 : -1,
      onMouseEnter: () => setHovered(true),
      onMouseLeave: () => setHovered(false),
      onFocus: (e: FocusEvent<HTMLElement>) => {
        setFocused(true)
        if (e.target === e.currentTarget) store?.set(id)
      },
      onBlur: (e: FocusEvent<HTMLElement>) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false)
      },
    },
  }
}

/** Row action icons: 13px, up from 10px, still inside the 19px row. */
const ACTION_ICON_SIZE = 13

/** Guide-line colours, one per nesting level (the container's own `depth` picks the index), cycling
 * four so a reader can tell levels apart at a glance without tracing them with the mouse. Whole
 * literal class names so Tailwind includes them; no red or rose, which would read as an error. */
const GUIDE_COLORS = [
  'border-violet-500/60',
  'border-sky-500/60',
  'border-amber-500/60',
  'border-teal-500/60',
]

/** Reveal for a row action that is mounted only while its row is active: visible as soon as it mounts. The focus
 * ring is inset because a leaf row's `content-visibility:auto` clips anything drawn outside its box, and each
 * button is exactly one row tall (19px), so the browser's outside outline would show only left and right. */
const ACTION_VISIBLE = 'h-[19px] opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring'

/** Focus ring of a row (a `treeitem`): inset for the same clipping reason as the action buttons. */
const ROW_FOCUS_RING = 'rounded-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring'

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
  /** The tab whose Extractions tab gets the rule when "Update on every send" is ticked
   * on a leaf's "Use as variable" popover. Omitted for History/Example/view-only tabs. */
  extractionTabId?: string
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
  /** Read by the topmost node only: remembers folds across a rebuilt tree (see `FoldMemory`). */
  foldMemory?: FoldMemory
}

function JsonTreeNodeRow({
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
  extractionTabId,
  last = true,
  defaultOpenDepth = 2,
}: JsonTreeNodeProps) {
  const trimmedFilter = (filterQuery ?? '').trim().toLowerCase()
  const { showActions, setPinned, rowProps } = useRowActions(path, depth)
  const marks = useContext(JsonMarksContext)
  const mark = marks?.at(path) ?? null

  // Nodes created while an expand-all/collapse-all is already active (e.g. newly mounted
  // descendants of a node that just expanded) start at that target instead of the depth default.
  // A node the reader folded or opened before (the tree was rebuilt when they came back to the tab) starts there.
  const foldMemory = useContext(TreeFocusContext)?.foldMemory
  const isContainer = value !== null && typeof value === 'object'
  const [expanded, setExpanded] = useState(
    () => foldMemory?.get(path) ?? (expandToken !== undefined ? !!expandTarget : depth < defaultOpenDepth),
  )

  // Reacts only when expandToken itself changes (an Expand/Collapse-all click) on an
  // already-mounted node — freshly mounted nodes pick up the target via the initializer above,
  // so this never stomps a manual per-node toggle the user made after the last click.
  useEffect(() => {
    if (expandToken !== undefined) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- driven by an explicit user click (token bump), not a render-triggered cascade
      setExpanded(!!expandTarget)
      if (isContainer) foldMemory?.set(path, !!expandTarget)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- expandTarget is only meaningful alongside a new expandToken
  }, [expandToken])

  // ── Leaf ─────────────────────────────────────────────────────────────────────

  if (value === null || typeof value !== 'object') {
    if (trimmedFilter && onlyMatches && !jsonValueMatchesQuery(value, keyName, trimmedFilter)) {
      return null
    }
    return (
      // A leaf row is a `treeitem` reached with the arrow keys; its actions mount when it gains focus.
      // `items-start` + a 19px `leading` on the key/value keep the gutter, key and value aligned
      // at the top when a long value wraps; `content-visibility` lets the browser skip rows that
      // are scrolled out of view.
      <div
        className={cn(
          'group flex items-start gap-1 min-h-[19px] [content-visibility:auto] [contain-intrinsic-size:auto_19px]',
          ROW_FOCUS_RING,
          mark && MARKED_CLASS,
        )}
        {...rowProps}
      >
        {/* Fixed 24px-wide gutter so leaf keys line up with container rows whose gutter is the fold button. */}
        <span aria-hidden="true" className="w-6 h-[19px] shrink-0" />
        {keyName !== undefined && (
          <span className="text-foreground font-mono text-xs shrink-0 leading-[19px] font-semibold">
            <span aria-hidden="true" className="text-muted-foreground">"</span>
            {renderHighlighted(keyName, trimmedFilter)}
            <span aria-hidden="true" className="text-muted-foreground">"</span>
            :
          </span>
        )}
        {/* Value and its trailing comma live in one span so the row's gap-1 never puts a space before the comma. */}
        <span className="font-mono text-xs leading-[19px]">
          <LeafValue value={value} filterQuery={trimmedFilter} />
          {!last && <span className="text-muted-foreground">,</span>}
        </span>
        {mark && <span className={MARK_NOTE_CLASS}>{mark}</span>}
        {path && showActions && (
          <>
            {/* One copy icon for the value; the path is one step further, in the small menu beside it. */}
            <CopyValueButton
              value={value === null ? 'null' : String(value)}
              label="value"
              iconSize={ACTION_ICON_SIZE}
              alsoCopy={{ label: 'JSON path', value: path }}
              onMenuOpenChange={setPinned}
              className={ACTION_VISIBLE}
            />
            <UseAsVariableButton
              value={value === null ? 'null' : String(value)}
              suggestedKey={suggestedVariableKey(path)}
              path={path}
              tabId={extractionTabId}
              projectId={projectId}
              environmentId={environmentId}
              iconSize={ACTION_ICON_SIZE}
              className={ACTION_VISIBLE}
              onOpenChange={setPinned}
            />
            {resourceId && onNavigateToContractField && keyName !== undefined &&
              depth <= contractMaxDepth && resourceFieldNames?.has(keyName) && (
                <button
                  type="button"
                  className={cn(
                    'shrink-0 w-6 h-[19px] flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded-sm',
                    ACTION_VISIBLE,
                  )}
                  onClick={() => onNavigateToContractField(resourceId, keyName)}
                  aria-label="View in contract"
                  title={`View "${keyName}" in the Contract tab`}
                >
                  <Layers size={ACTION_ICON_SIZE} />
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
  // A folded row hides the marked rows below it, so it says they are there.
  const hidden = isExpanded || isEmpty ? 0 : (marks?.inside(path) ?? 0)
  // The gutter column: a fold button on rows that can fold, otherwise a blank 24px-wide span so
  // every row's key starts at the same x.
  const gutter = isEmpty ? (
    <span aria-hidden="true" className="w-6 h-[19px] shrink-0" />
  ) : (
    // type="button" is required: the tree also renders inside the Workflow edit form, where a
    // default submit button saved the workflow (bug WF-02).
    <button
      type="button"
      data-fold-toggle=""
      // Not a tab stop: the tree is one stop and the arrow keys fold and unfold (Left/Right, Enter).
      tabIndex={-1}
      onClick={() => {
        setExpanded(!expanded)
        foldMemory?.set(path, !expanded)
      }}
      aria-expanded={isExpanded}
      // A folded row's size is in its name too: the title on the `{…}` marker is for the mouse only.
      aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${path || 'response'}${isExpanded ? '' : ` (${foldedSummary})`}`}
      disabled={foldLocked}
      className={cn(
        'text-muted-foreground w-6 h-[19px] flex items-center justify-center shrink-0 hover:text-foreground transition-colors',
        foldLocked && 'opacity-50',
      )}
    >
      {isExpanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
    </button>
  )

  const keySpan = keyName !== undefined && (
    <span className="text-foreground font-mono text-xs shrink-0 leading-[19px] font-semibold">
      <span aria-hidden="true" className="text-muted-foreground">"</span>
      {renderHighlighted(keyName, trimmedFilter)}
      <span aria-hidden="true" className="text-muted-foreground">"</span>
      :
    </span>
  )

  return (
    <div>
      <div
        className={cn('group flex items-start gap-1 min-h-[19px]', ROW_FOCUS_RING, (mark || hidden > 0) && MARKED_CLASS)}
        {...rowProps}
        aria-expanded={isEmpty ? undefined : isExpanded}
      >
        {gutter}
        {keySpan}
        {isEmpty ? (
          <span className="font-mono text-xs text-muted-foreground leading-[19px]">
            {emptyBracket}
            {comma}
          </span>
        ) : isExpanded ? (
          <span className="font-mono text-xs text-muted-foreground leading-[19px]">{openBracket}</span>
        ) : (
          // The folded marker stays raw JSON; its size is a hover tooltip for the mouse and part of the
          // fold button's name for keyboard and screen-reader users.
          <span className="font-mono text-xs text-muted-foreground leading-[19px]" title={foldedSummary}>
            {foldedBracket}
            {comma}
          </span>
        )}
        {mark && <span className={MARK_NOTE_CLASS}>{mark}</span>}
        {hidden > 0 && <span className={MARK_NOTE_CLASS} title="Differences inside, open to see them">{hidden} inside</span>}
        {path && showActions && <CopyValueButton value={path} label="JSON path" iconSize={ACTION_ICON_SIZE} className={ACTION_VISIBLE} />}
      </div>

      {isExpanded && !isEmpty && (
        // One even indent step per nesting level; the border-l guide line runs under the
        // parent's arrow, adds the same ~17px (ml-3 + pl-1) per level, and its colour
        // cycles by this container's depth so each level reads apart at a glance.
        <div className={cn('ml-3 pl-1 border-l', GUIDE_COLORS[depth % GUIDE_COLORS.length])}>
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
              extractionTabId={extractionTabId}
            />
          ))}
        </div>
      )}

      {isExpanded && !isEmpty && (
        <div className="group flex items-start gap-1 min-h-[19px]">
          <span aria-hidden="true" className="w-6 h-[19px] shrink-0" />
          <span className="font-mono text-xs text-muted-foreground leading-[19px]">
            {closeBracket}
            {comma}
          </span>
        </div>
      )}
    </div>
  )
}

/** The tree's keyboard model, on the root: Up/Down move between the visible rows, Home/End jump to the first and
 * last, Right unfolds a folded row (then steps into it), Left folds an open row (then steps out to its parent),
 * Enter or Space folds or unfolds a row (on a leaf, Enter moves into its actions), Escape from an action returns to
 * its row. Folding clicks the row's own fold button, so a button the search disabled stays disabled. Keys from a
 * popover or menu are ignored: React forwards their events here through the portal. */
function JsonTreeRoot({ children, foldMemory }: { children: ReactNode; foldMemory?: FoldMemory }) {
  const [store] = useState(createFocusStore)
  const rootRef = useRef<HTMLDivElement>(null)
  const focus = useMemo(() => ({ store, foldMemory }), [store, foldMemory])

  // The row that was the tab stop can disappear (a search hides it): hand the stop to the first row left.
  useEffect(() => {
    const root = rootRef.current
    if (!root || root.querySelector('[role="treeitem"][tabindex="0"]')) return
    store.set(root.querySelector('[role="treeitem"]')?.getAttribute('data-row-id') ?? '')
  })

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const root = rootRef.current
    const target = e.target as HTMLElement
    if (!root || !root.contains(target)) return
    const row = target.closest<HTMLElement>('[role="treeitem"]')
    if (!row) return
    if (target !== row) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        row.focus()
      }
      return
    }
    const rows = Array.from(root.querySelectorAll<HTMLElement>('[role="treeitem"]'))
    const index = rows.indexOf(row)
    const levelOf = (el: HTMLElement) => Number(el.getAttribute('aria-level'))
    const expanded = row.getAttribute('aria-expanded')
    const foldButton = row.querySelector<HTMLButtonElement>('[data-fold-toggle]')
    const firstAction = () => row.querySelector<HTMLElement>('button:not([data-fold-toggle])')?.focus()
    let next: HTMLElement | undefined
    switch (e.key) {
      case 'ArrowDown':
        next = rows[index + 1]
        break
      case 'ArrowUp':
        next = rows[index - 1]
        break
      case 'Home':
        next = rows[0]
        break
      case 'End':
        next = rows[rows.length - 1]
        break
      case 'ArrowRight':
        if (expanded === 'false') foldButton?.click()
        else if (expanded === 'true') {
          const child = rows[index + 1]
          if (child && levelOf(child) > levelOf(row)) next = child
        } else firstAction()
        break
      case 'ArrowLeft':
        if (expanded === 'true' && foldButton && !foldButton.disabled) foldButton.click()
        else next = rows.slice(0, index).reverse().find((r) => levelOf(r) < levelOf(row))
        break
      case 'Enter':
      case ' ':
        if (expanded !== null) foldButton?.click()
        else firstAction()
        break
      default:
        return
    }
    e.preventDefault()
    next?.focus()
  }

  return (
    <TreeFocusContext.Provider value={focus}>
      <div ref={rootRef} role="tree" aria-label="JSON tree" onKeyDown={handleKeyDown}>
        {children}
      </div>
    </TreeFocusContext.Provider>
  )
}

/** A JSON tree: the topmost node wraps the whole tree in one `role="tree"` with a single tab stop; every node
 * below it (they render through this same component) just draws its row. */
export function JsonTreeNode(props: JsonTreeNodeProps) {
  const inTree = useContext(TreeFocusContext) !== null
  return inTree ? <JsonTreeNodeRow {...props} /> : (
    <JsonTreeRoot foldMemory={props.foldMemory}>
      <JsonTreeNodeRow {...props} />
    </JsonTreeRoot>
  )
}
