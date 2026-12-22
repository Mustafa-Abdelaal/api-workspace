import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type UIEvent, type WheelEvent } from 'react'
import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { JsonTreeNode, type FoldMemory } from '@/features/request/components/JsonTreeNode'
import { useResponseViewState } from '@/stores/responseViewStateStore'
import { renderHighlightedJson, markMatches } from '@/lib/jsonHighlight'
import { jsonValueMatchesQuery } from '@/lib/jsonTreeSearch'
import { parseJsonExact } from '@/lib/parseJsonExact'
import { playEffect } from '@/lib/sakuga'

export type BodyMode = 'raw' | 'pretty'

interface ResponseBodyViewProps {
  body: string
  bodyMode: BodyMode
  /** The response's Content-Type header (any case-insensitive match, already looked up by
   * the caller). Decides how a body that isn't JSON is labelled in Pretty mode. */
  contentType?: string | null
  /** Forwarded to the root JsonTreeNode — see JsonTreeNodeProps for semantics. */
  expandToken?: number
  expandTarget?: boolean
  projectId?: string | null
  environmentId?: string | null
  /** Forwarded to the root JsonTreeNode's "View in contract" leaf action — see
   * JsonTreeNodeProps for semantics. */
  resourceId?: string | null
  resourceFieldNames?: Set<string>
  contractMaxDepth?: number
  onNavigateToContractField?: (resourceId: string, fieldName: string) => void
  /** The search box shows only while the viewer's search icon (or Ctrl+F inside the response) has opened it. */
  searchOpen?: boolean
  /** Bumped by every open request, so a second Ctrl+F (or icon click) while the box is open focuses it again. */
  searchFocusToken?: number
  /** Esc in the box, or its close button: the viewer hides the box and the filter goes with it. */
  onSearchClose?: () => void
  /** The tab and the response this view shows. While both stay the same, the scroll position and the tree's folded and
   * opened nodes are remembered for the tab, so coming back to it puts the reader where they were; a new response
   * starts at the top. Omit it where there is no tab (nothing is remembered). */
  viewState?: { tabId: string; response: object }
  /** The tab whose Extractions tab gets the rule when "Update on every send" is ticked
   * on a leaf's "Use as variable" popover. Forwarded to the root JsonTreeNode. */
  extractionTabId?: string
}

function parseJSON(body: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: parseJsonExact(body) }
  } catch {
    return { ok: false }
  }
}

// No windowing/virtualization in the frontend (2026-08-20 UX audit P2-10) — a large
// response would otherwise synchronously render its full syntax-highlighted string or
// its full JsonTreeNode tree on every mode/expand toggle. Gate the expensive render
// paths behind an explicit opt-in past this size instead of reaching for a
// virtualization dependency, per the audit's own recommended fix.
export const LARGE_BODY_THRESHOLD_BYTES = 300_000
// A third of the large-response gate: bodies up to ~100 KB open every level of the tree,
// larger ones open two levels (and anything over 300 KB is still gated behind the opt-in).
export const OPEN_ALL_LIMIT_BYTES = LARGE_BODY_THRESHOLD_BYTES / 3

// HTML and text responses are legitimate, so a body that isn't JSON is only a warning when
// the server claimed JSON (2026-10-05 UX audit UX-response-nonjson-warning).
function describeNonJsonBody(contentType: string | null | undefined): { warning: boolean; label: string } {
  const mediaType = contentType?.split(';')[0].trim().toLowerCase() ?? ''
  if (mediaType.includes('json')) return { warning: true, label: 'Could not parse response as JSON' }
  if (!mediaType) return { warning: false, label: 'Not a JSON response · no Content-Type header' }
  const kind =
    mediaType === 'text/html' ? 'HTML response'
    : mediaType.includes('xml') ? 'XML response'
    : mediaType === 'text/plain' ? 'Plain text response'
    : 'Not a JSON response'
  return { warning: false, label: `${kind} · ${mediaType}` }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  return `${(bytes / 1024).toFixed(0)} KB`
}

/** What shows in place of a body above `LARGE_BODY_THRESHOLD_BYTES` until the reader asks for it. */
export function LargeBodyNotice({ bytes, onShow }: { bytes: number; onShow: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-8 bg-muted/30 rounded p-2 text-center">
      <span className="text-xs text-muted-foreground max-w-xs">
        This response is {formatBytes(bytes)} — rendering it fully may be slow.
      </span>
      <button
        type="button"
        className="text-xs font-medium text-foreground underline hover:no-underline"
        onClick={onShow}
      >
        Show full response anyway
      </button>
    </div>
  )
}

export function ResponseBodyView({
  body,
  bodyMode,
  contentType,
  expandToken,
  expandTarget,
  projectId,
  environmentId,
  resourceId,
  resourceFieldNames,
  contractMaxDepth,
  onNavigateToContractField,
  searchOpen = false,
  searchFocusToken = 0,
  onSearchClose,
  viewState,
  extractionTabId,
}: ResponseBodyViewProps) {
  const [forceRenderLarge, setForceRenderLarge] = useState(false)
  // Search-within-body (2026-08-20 UX audit §21/§23) — pretty/tree mode only, scoped to
  // the currently open response. Local, not persisted: it's a transient lookup aid, not
  // a saved preference.
  const [query, setQuery] = useState('')
  const [onlyMatches, setOnlyMatches] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [matchCount, setMatchCount] = useState(0)
  const resultsRef = useRef<HTMLDivElement>(null)
  // Where the reader was in this tab's response (see `viewState`). The scroll is put back when the scrolling box mounts,
  // after its rows exist, once per response; the folds are read by each tree node as it mounts.
  const viewTabId = viewState?.tabId
  const viewResponse = viewState?.response
  const foldMemory = useMemo<FoldMemory | undefined>(() => {
    if (!viewTabId || !viewResponse) return undefined
    const store = useResponseViewState.getState()
    return {
      get: (path) => store.get(viewTabId, viewResponse)?.folds[path],
      set: (path, open) => store.setFold(viewTabId, viewResponse, path, open),
    }
  }, [viewTabId, viewResponse])
  const restoredFor = useRef<object | null>(null)
  const scrollRef = useCallback(
    (el: HTMLElement | null) => {
      if (!el || !viewTabId || !viewResponse || restoredFor.current === viewResponse) return
      restoredFor.current = viewResponse
      const saved = useResponseViewState.getState().get(viewTabId, viewResponse)
      // Only a position recorded in this view (Pretty or Raw) fits it; the other view starts at the top.
      el.scrollTop = saved && (saved.scrollMode === undefined || saved.scrollMode === bodyMode) ? saved.scrollTop : 0
    },
    [viewTabId, viewResponse, bodyMode],
  )
  // The wheel pushing past either end of a scrolling body bumps it (scroll-bump; the rate limit is the effect's own).
  const onWheel = useCallback((e: WheelEvent<HTMLElement>) => {
    const el = e.currentTarget
    if (el.scrollHeight <= el.clientHeight + 1) return
    if (e.deltaY < 0 && el.scrollTop <= 0) void playEffect(el, 'scroll-bump', { edge: 'top' })
    else if (e.deltaY > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1) void playEffect(el, 'scroll-bump', { edge: 'bottom' })
  }, [])
  const onScroll = useCallback(
    (e: UIEvent<HTMLElement>) => {
      if (viewTabId && viewResponse) useResponseViewState.getState().setScrollTop(viewTabId, viewResponse, e.currentTarget.scrollTop, bodyMode)
    },
    [viewTabId, viewResponse, bodyMode],
  )
  // Re-guard on every new response — opting into one large body shouldn't silently
  // skip the guard for whatever the next request happens to return. Adjusting state
  // during render (not an effect) per React's own guidance for resetting state when
  // a prop changes.
  const [priorBody, setPriorBody] = useState(body)
  if (body !== priorBody) {
    setPriorBody(body)
    setForceRenderLarge(false)
  }
  // Measured and parsed once per body, not on every render: typing in the search box
  // re-renders this view per keystroke, and a fresh parse would also hand the tree new
  // object identities, defeating `jsonValueMatchesQuery`'s per-object cache (2026-10-11
  // UX audit UX-perf-response-search-reparse).
  const byteSize = useMemo(() => new TextEncoder().encode(body).length, [body])
  const isLarge = byteSize > LARGE_BODY_THRESHOLD_BYTES
  // Open every level for bodies up to the open-all limit; two levels above it (the large-body
  // gate at 300 KB still comes first and blocks rendering entirely unless the user opts in).
  const defaultOpenDepth = byteSize <= OPEN_ALL_LIMIT_BYTES ? Number.POSITIVE_INFINITY : 2
  const renderBody = !isLarge || forceRenderLarge
  const parsed = useMemo(() => (renderBody && body ? parseJSON(body) : null), [renderBody, body])
  // The input keeps the typed text; the tree filters on a deferred copy, so a slow filter
  // over a big body never holds up the keystroke itself.
  const deferredQuery = useDeferredValue(query)
  const q = searchOpen ? deferredQuery.trim().toLowerCase() : ''
  const searchRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (searchOpen) searchRef.current?.focus()
  }, [searchOpen, searchFocusToken])
  function closeSearch() {
    setQuery('')
    setOnlyMatches(false)
    setActiveIndex(0)
    onSearchClose?.()
  }

  // DOM-derived match count + current marker. Reads the <mark>s rendered in resultsRef.
  // Kept before the large-body early return so hook order stays stable across renders.
  useEffect(() => {
    const root = resultsRef.current
    if (!root) {
      setMatchCount(0)
      return
    }
    const marks = Array.from(root.querySelectorAll('mark'))
    setMatchCount(marks.length)
    marks.forEach((m) => m.removeAttribute('data-current'))
    const current = marks.length ? Math.min(activeIndex, marks.length - 1) : 0
    const el = marks[current]
    if (el) {
      el.setAttribute('data-current', 'true')
      if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' })
    }
  }, [q, onlyMatches, bodyMode, parsed, activeIndex])

  if (isLarge && !forceRenderLarge) {
    return <LargeBodyNotice bytes={byteSize} onShow={() => setForceRenderLarge(true)} />
  }

  const searchBarVisible = searchOpen && !!body && (bodyMode === 'raw' || !!parsed?.ok)

  const moveMatch = (delta: number) => {
    if (!matchCount) return
    setActiveIndex((prev) => {
      const cur = matchCount ? Math.min(prev, matchCount - 1) : 0
      return (cur + delta + matchCount) % matchCount
    })
  }

  const countLabel =
    query.trim() === ''
      ? ''
      : matchCount === 0
        ? 'No matches'
        : `${Math.min(activeIndex, Math.max(matchCount - 1, 0)) + 1} of ${matchCount}`

  const searchBar = searchBarVisible ? (
    <div className="flex items-center gap-1 shrink-0">
      <input
        ref={searchRef}
        className="flex-1 h-6 text-xs bg-background border border-border rounded-sm px-2 placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring"
        placeholder="Search response…"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setActiveIndex(0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            closeSearch()
            return
          }
          if (e.key === 'Enter') {
            e.preventDefault()
            if (e.shiftKey) moveMatch(-1)
            else moveMatch(1)
          }
        }}
        aria-label="Search response body"
      />
      {countLabel ? (
        <span className="text-xs text-muted-foreground tabular-nums shrink-0" aria-live="polite">
          {countLabel}
        </span>
      ) : null}
      <button
        className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm shrink-0 disabled:opacity-50"
        onClick={() => moveMatch(-1)}
        aria-label="Previous match"
        title="Previous match (Shift+Enter)"
        disabled={matchCount === 0}
      >
        <ChevronUp size={11} />
      </button>
      <button
        className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm shrink-0 disabled:opacity-50"
        onClick={() => moveMatch(1)}
        aria-label="Next match"
        title="Next match (Enter)"
        disabled={matchCount === 0}
      >
        <ChevronDown size={11} />
      </button>
      {bodyMode === 'pretty' && parsed?.ok && (
        <button
          className={`h-6 px-1.5 text-xs rounded-sm shrink-0 ${onlyMatches ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
          aria-pressed={onlyMatches}
          title="Show only the matching rows"
          onClick={() => {
            setOnlyMatches((v) => !v)
            setActiveIndex(0)
          }}
        >
          Only matches
        </button>
      )}
      <button
        className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm shrink-0"
        onClick={closeSearch}
        aria-label="Close search"
        title="Close search (Esc)"
      >
        <X size={11} />
      </button>
    </div>
  ) : null

  return (
    <>
      {bodyMode === 'raw' || !body ? (
        !body ? (
          <pre className="font-mono text-xs text-foreground bg-muted/30 rounded p-2 overflow-auto flex-1 min-h-24 whitespace-pre-wrap break-words">
            (empty response)
          </pre>
        ) : (
          <div ref={resultsRef} className="flex flex-col gap-1 flex-1 min-h-24">
            {searchBar}
            <pre
              ref={scrollRef}
              onScroll={onScroll}
              onWheel={onWheel}
              data-sakuga-protected=""
              className="font-mono text-xs text-foreground bg-muted/30 rounded p-2 overflow-auto flex-1 min-h-24 whitespace-pre-wrap break-words"
            >
              {q ? (parsed?.ok ? renderHighlightedJson(body, q) : markMatches(body, q)) : (parsed?.ok ? renderHighlightedJson(body) : body)}
            </pre>
          </div>
        )
      ) : parsed && parsed.ok ? (
        <div ref={resultsRef} className="flex flex-col gap-1 flex-1 min-h-24">
          {searchBar}
          <ResponseTreeResult
            value={parsed.value}
            query={searchOpen ? deferredQuery : ''}
            onlyMatches={onlyMatches}
            expandToken={expandToken}
            expandTarget={expandTarget}
            projectId={projectId}
            environmentId={environmentId}
            resourceId={resourceId}
            resourceFieldNames={resourceFieldNames}
            contractMaxDepth={contractMaxDepth}
            defaultOpenDepth={defaultOpenDepth}
            onNavigateToContractField={onNavigateToContractField}
            extractionTabId={extractionTabId}
            foldMemory={foldMemory}
            scrollRef={scrollRef}
            onScroll={onScroll}
            onWheel={onWheel}
          />
        </div>
      ) : (
        <div className="flex flex-col gap-1 flex-1 min-h-24">
          <NonJsonBodyLabel contentType={contentType} />
          <pre
            ref={scrollRef}
            onScroll={onScroll}
            onWheel={onWheel}
            data-sakuga-protected=""
            className="font-mono text-xs text-foreground bg-muted/30 rounded p-2 overflow-auto flex-1 min-h-0 whitespace-pre-wrap break-words"
          >
            {body}
          </pre>
        </div>
      )}
    </>
  )
}

type ResponseTreeResultProps = Omit<ResponseBodyViewProps, 'body' | 'bodyMode' | 'contentType' | 'viewState'> & {
  foldMemory?: FoldMemory
  scrollRef?: (el: HTMLElement | null) => void
  onScroll?: (e: UIEvent<HTMLElement>) => void
  onWheel?: (e: WheelEvent<HTMLElement>) => void
  value: unknown
  /** The deferred search text as typed; trimmed and lowercased here. */
  query: string
  /** Whether non-matching branches are hidden (filtered). Defaults to true. */
  onlyMatches?: boolean
  /** Depth up to which the tree auto-expands on mount: Infinity (everything open) for bodies up to
   * OPEN_ALL_LIMIT_BYTES, otherwise the default two levels. Forwarded to the root JsonTreeNode. */
  defaultOpenDepth?: number
}

/** Memoized so a keystroke's urgent render (which still carries the previous deferred
 * query) skips re-rendering the tree; only the deferred render with the new query does. */
const ResponseTreeResult = memo(function ResponseTreeResult({ value, query, onlyMatches = true, scrollRef, onScroll, onWheel, ...treeProps }: ResponseTreeResultProps) {
  const trimmedQuery = query.trim().toLowerCase()
  if (onlyMatches && trimmedQuery && !jsonValueMatchesQuery(value, undefined, trimmedQuery)) {
    return (
      <div className="py-4 text-center text-xs text-muted-foreground">
        No matches for &ldquo;{query}&rdquo;.
      </div>
    )
  }
  return (
    <div ref={scrollRef} onScroll={onScroll} onWheel={onWheel} data-sakuga-protected="" className="bg-muted/30 rounded p-2 overflow-auto flex-1 min-h-0" aria-label="Response tree">
      {/* No AmbientTexture here: identity is never spent decorating the JSON a user is
          reading (DESIGN.md; 2026-10-05 UX audit UX-sidebar-lattice-texture). */}
      <JsonTreeNode value={value} filterQuery={trimmedQuery || undefined} onlyMatches={onlyMatches} {...treeProps} />
    </div>
  )
})

function NonJsonBodyLabel({ contentType }: { contentType: string | null | undefined }) {
  const { warning, label } = describeNonJsonBody(contentType)
  return (
    <span className={warning ? 'text-xs text-yellow-700 dark:text-yellow-400' : 'text-xs text-muted-foreground'}>
      {label}
    </span>
  )
}
