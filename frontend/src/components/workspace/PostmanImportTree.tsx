import { useEffect, useId, useMemo, useState } from 'react'
import { ChevronRight, FoldVertical, Folder as FolderIcon, Search, UnfoldVertical, X } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { MethodBadge } from '@/components/MethodBadge'
import { cn } from '@/lib/utils'
import { matchesEndpointQuery } from '@/lib/endpointSearch'
import {
  buildFolderTree,
  allDescendantEndpointIds,
  folderCheckState,
  type FolderTreeNode,
} from '@/lib/importSelectionTree'
import type { ImportPlanFolder, ImportPlanEndpoint } from '@/lib/importPostman'

interface PostmanImportTreeProps {
  folders: ImportPlanFolder[]
  endpoints: ImportPlanEndpoint[]
  selectedIds: Set<string>
  onChange: (next: Set<string>) => void
  /** Stretch to fill a flex-column parent instead of capping the list at a fixed height. */
  fill?: boolean
  /** A small muted label beside a folder or endpoint row, keyed by its `_id` (the area picker names
   *  the other area that covers it today). Rows without an entry get no label. */
  rowLabels?: ReadonlyMap<string, string>
}

// Full-contents preview for a parsed Postman collection — every folder/endpoint is
// shown with the same tri-state checkbox behavior users already expect from a file
// tree (checking a folder selects everything inside it; unchecking one of its
// descendants pulls the folder's own checkbox back to the dashed/indeterminate state).
// Nesting visuals (border-l guide + ml-3 capped at depth 6) mirror FolderTreePanel's
// own FolderRow so a collection nested near the 20-level import cap doesn't run its
// indentation off the edge of this narrower dialog — 6 comfortably covers real
// collections (a 4-level-deep Api/V2/User/Attendance-style API is common) while still
// guarding the pathological case. Deliberately skips
// FolderTreePanel's full role="tree" roving-tabindex/arrow-key model (`role="group"`
// below is a plain labelled group, not a tree) — this is a one-shot import preview, not a persistent
// nav surface, so plain sequential Tab through each row's chevron/checkbox is enough.
//
// Also reused, unmodified, as the picker behind Project Auth's "Reassign endpoint
// auth…" bulk action (BulkAuthReassignDialog.tsx) — a real project can run to
// 200-300 endpoints there, so the search box and Expand/Collapse-all controls below
// exist for that case as much as for a large imported collection. Search and
// expand/collapse only ever change what's *rendered* — `selectedIds`/`onChange` are
// never touched by either, so neither can lose a selection the user already made.
export function PostmanImportTree({ folders, endpoints, selectedIds, onChange, fill = false, rowLabels }: PostmanImportTreeProps) {
  const { roots, rootEndpoints } = useMemo(() => buildFolderTree(folders, endpoints), [folders, endpoints])
  const allIds = useMemo(() => endpoints.map((e) => e._id), [endpoints])

  const [query, setQuery] = useState('')
  const trimmedQuery = query.trim()
  const isFiltering = trimmedQuery.length > 0

  // Same fuzzy name/path rule as the sidebar's own endpoint filter (`FolderTreePanel.tsx`)
  // and global search — a folder renders while filtering iff at least one of its
  // descendants matches, matching that convention's "filter endpoints, folders just
  // follow" behavior rather than also matching on folder name.
  const matchedIds = useMemo(() => {
    if (!isFiltering) return null
    const set = new Set<string>()
    for (const ep of endpoints) {
      if (matchesEndpointQuery(ep, trimmedQuery)) set.add(ep._id)
    }
    return set
  }, [endpoints, trimmedQuery, isFiltering])

  const visibleIds = matchedIds ? allIds.filter((id) => matchedIds.has(id)) : allIds

  // undefined until the first Expand/Collapse-all click — FolderNode falls back to its
  // own "expanded by default" behavior while this stays undefined (mirrors
  // ResponseViewer.tsx's JsonTreeNode expandToken/expandTarget pattern).
  const [expandToken, setExpandToken] = useState<number | undefined>(undefined)
  const [expandTarget, setExpandTarget] = useState(true)

  function handleExpandAll() {
    setExpandTarget(true)
    setExpandToken((t) => (t ?? 0) + 1)
  }

  function handleCollapseAll() {
    setExpandTarget(false)
    setExpandToken((t) => (t ?? 0) + 1)
  }

  function toggleIds(ids: string[], checked: boolean) {
    const next = new Set(selectedIds)
    for (const id of ids) {
      if (checked) next.add(id)
      else next.delete(id)
    }
    onChange(next)
  }

  // The master checkbox and the "X of Y" summary always reflect and act on *every*
  // endpoint, never just the currently-matching/visible subset — search is purely a
  // display filter. An earlier version scoped both to the matching subset while
  // filtering (e.g. showing "2 of 2 selected" for a search that matched 2 of 90
  // already-selected endpoints), which silently hid the true 90-of-100 selection
  // state and was reported as actively misleading (2026-09-15 user report). The
  // `{n} shown` qualifier below is the only filter-aware part of this line now.
  const allSelected = allIds.length > 0 && allIds.every((id) => selectedIds.has(id))
  const someSelected = allIds.some((id) => selectedIds.has(id))

  const isEmpty = roots.length === 0 && rootEndpoints.length === 0
  const noMatches = isFiltering && !isEmpty && visibleIds.length === 0

  return (
    <div className={cn('flex flex-col rounded-md border border-border overflow-hidden', fill && 'flex-auto min-h-0')}>
      <div className="flex items-center gap-1 border-b border-border bg-muted/30 px-2 py-1.5">
        <div className="relative flex-1 min-w-0">
          <Search size={11} className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape' && query) { e.preventDefault(); setQuery('') } }}
            placeholder="Search endpoints by name or URL…"
            className="w-full h-6 text-xs bg-background border border-border rounded-sm pl-5 pr-6 placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring"
            aria-label="Search endpoints by name or URL"
          />
          {query && (
            <button
              type="button"
              className="absolute right-0.5 top-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              title="Clear search"
            >
              <X size={11} />
            </button>
          )}
        </div>
        <button
          type="button"
          className="shrink-0 w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded-sm"
          onClick={handleExpandAll}
          aria-label="Expand all folders"
          title="Expand all folders"
        >
          <UnfoldVertical size={12} />
        </button>
        <button
          type="button"
          className="shrink-0 w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded-sm"
          onClick={handleCollapseAll}
          aria-label="Collapse all folders"
          title="Collapse all folders"
        >
          <FoldVertical size={12} />
        </button>
      </div>
      <div className="flex items-center gap-2 border-b border-border bg-muted/30 px-2 py-1.5">
        <Checkbox
          aria-label={allSelected ? 'Deselect all endpoints' : 'Select all endpoints'}
          checked={allSelected}
          indeterminate={!allSelected && someSelected}
          onCheckedChange={(v) => toggleIds(allIds, v === true)}
          disabled={allIds.length === 0}
        />
        <span className="text-[11px] font-medium text-muted-foreground" aria-live="polite" aria-atomic="true">
          {selectedIds.size} of {allIds.length} endpoint{allIds.length === 1 ? '' : 's'} selected
          {/* Not dimmed further via opacity — text-muted-foreground already reads as
              secondary against the row's own bold count, and a lower-opacity variant of it
              measured 4.23:1 against the light-theme background (WCAG AA needs 4.5:1 for
              normal text), found auditing this exact line, 2026-09-15. */}
          {isFiltering && <span> · {visibleIds.length} shown</span>}
        </span>
      </div>
      <div
        className={cn('overflow-y-auto p-1', fill ? 'flex-auto min-h-0' : 'max-h-64 sm:max-h-[50vh]')}
        role="group"
        aria-label="Collection contents"
      >
        {roots.map((node) => (
          <FolderNode
            key={node.folder._id}
            node={node}
            depth={0}
            selectedIds={selectedIds}
            onToggle={toggleIds}
            matchedIds={matchedIds}
            expandToken={expandToken}
            expandTarget={expandTarget}
            rowLabels={rowLabels}
          />
        ))}
        {rootEndpoints
          .filter((ep) => !matchedIds || matchedIds.has(ep._id))
          .map((ep) => (
            <EndpointNode key={ep._id} endpoint={ep} selectedIds={selectedIds} onToggle={toggleIds} label={rowLabels?.get(ep._id)} />
          ))}
        {isEmpty && (
          <p className="px-2 py-3 text-xs text-muted-foreground">No endpoints found in this collection.</p>
        )}
        {noMatches && (
          // The search box's own "Clear search" button (above) already clears the query —
          // no second control here, unlike FolderTreePanel's sidebar filter, whose search
          // box can be toggled closed entirely and so needs its own independent affordance.
          <p className="px-2 py-3 text-xs text-muted-foreground">
            No endpoints match &ldquo;{trimmedQuery}&rdquo;.
          </p>
        )}
      </div>
    </div>
  )
}

interface FolderNodeProps {
  node: FolderTreeNode
  depth: number
  selectedIds: Set<string>
  onToggle: (ids: string[], checked: boolean) => void
  matchedIds: Set<string> | null
  expandToken: number | undefined
  expandTarget: boolean
  rowLabels?: ReadonlyMap<string, string>
}

function FolderNode({ node, depth, selectedIds, onToggle, matchedIds, expandToken, expandTarget, rowLabels }: FolderNodeProps) {
  const [expanded, setExpanded] = useState(() => (expandToken !== undefined ? expandTarget : true))

  // Reacts only when expandToken itself changes (an Expand/Collapse-all click) on an
  // already-mounted node — mirrors JsonTreeNode.tsx's own expandToken/expandTarget effect.
  useEffect(() => {
    if (expandToken !== undefined) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- driven by an explicit Expand/Collapse-all click, not a render-triggered cascade
      setExpanded(expandTarget)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- expandTarget is only meaningful alongside a new expandToken
  }, [expandToken])

  const descendantIds = useMemo(() => allDescendantEndpointIds(node), [node])
  const labelId = useId()

  // While a search is active, a folder acts only on the endpoints under it that
  // match the search ("select what you see"): badge, state and click all use the
  // shown subset, so the count never disagrees with what a click selects. Without
  // a search nothing changes (shownIds === descendantIds).
  const shownIds = matchedIds ? descendantIds.filter((id) => matchedIds.has(id)) : descendantIds

  // Hide folders with nothing matching the current search — same "filter endpoints,
  // folders just follow" rule as FolderTreePanel.tsx's sidebar filter.
  if (shownIds.length === 0) return null

  const state = folderCheckState(shownIds, selectedIds)
  const selectedCount = shownIds.filter((id) => selectedIds.has(id)).length

  // Force-expand while filtering so a match below is actually visible, regardless of
  // this folder's own collapsed/expanded state.
  const isExpanded = matchedIds ? true : expanded

  return (
    <div>
      <div className="h-7 px-2 flex items-center gap-1.5 rounded-sm hover:bg-accent hover:text-accent-foreground">
        <button
          type="button"
          className="shrink-0 w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-50"
          onClick={() => setExpanded((v) => !v)}
          disabled={!!matchedIds}
          aria-label={isExpanded ? `Collapse ${node.folder.name}` : `Expand ${node.folder.name}`}
          aria-expanded={isExpanded}
        >
          <ChevronRight size={12} className={cn('transition-transform', isExpanded && 'rotate-90')} />
        </button>
        <Checkbox
          aria-label={`${node.folder.name} folder`}
          aria-describedby={rowLabels?.has(node.folder._id) ? labelId : undefined}
          checked={state === 'checked'}
          indeterminate={state === 'indeterminate'}
          onCheckedChange={(v) => onToggle(shownIds, v === true)}
        />
        <FolderIcon size={12} className="shrink-0 text-muted-foreground" />
        <span className="flex-1 min-w-0 truncate text-xs">{node.folder.name}</span>
        <RowLabel id={labelId} label={rowLabels?.get(node.folder._id)} taken={state === 'checked'} />
        <span className="shrink-0 pr-2 text-[10px] text-muted-foreground font-mono">
          {selectedCount}/{shownIds.length}
        </span>
      </div>
      {isExpanded && (
        <div
          className={cn('border-l border-border/50 pl-1', depth < 6 && 'ml-3')}
          role="group"
          aria-label={`${node.folder.name} contents`}
        >
          {node.childFolders.map((child) => (
            <FolderNode
              key={child.folder._id}
              node={child}
              depth={depth + 1}
              selectedIds={selectedIds}
              onToggle={onToggle}
              matchedIds={matchedIds}
              expandToken={expandToken}
              expandTarget={expandTarget}
              rowLabels={rowLabels}
            />
          ))}
          {node.endpoints
            .filter((ep) => !matchedIds || matchedIds.has(ep._id))
            .map((ep) => (
              <EndpointNode key={ep._id} endpoint={ep} selectedIds={selectedIds} onToggle={onToggle} label={rowLabels?.get(ep._id)} />
            ))}
        </div>
      )}
    </div>
  )
}

interface EndpointNodeProps {
  endpoint: ImportPlanEndpoint
  selectedIds: Set<string>
  onToggle: (ids: string[], checked: boolean) => void
  label?: string
}

// A ticked row reads "from <Area>": ticking it takes it out of that area.
function RowLabel({ id, label, taken }: { id: string; label: string | undefined; taken: boolean }) {
  if (!label) return null
  const text = taken ? `from ${label}` : label
  return (
    <span id={id} className="shrink-0 max-w-28 truncate text-[10px] text-muted-foreground" title={text}>
      {text}
    </span>
  )
}

function EndpointNode({ endpoint, selectedIds, onToggle, label }: EndpointNodeProps) {
  const checked = selectedIds.has(endpoint._id)
  const labelId = useId()
  const hasName = endpoint.name.trim().length > 0
  const nameDiffersFromPath = hasName && endpoint.name !== endpoint.path
  const displayName = hasName ? endpoint.name.trim() : endpoint.path
  return (
    <div
      className="h-7 px-2 flex items-center gap-1.5 rounded-sm hover:bg-accent hover:text-accent-foreground"
    >
      {/* Invisible spacer matching FolderNode's leading chevron button (w-6, same gap-1.5
          rhythm) — without it an endpoint's checkbox lands ~26px left of a sibling folder's
          own checkbox at the same nesting depth (this row has no chevron of its own), making
          endpoints look like they spill outside their parent folder rather than nest under
          it (reported as "positioned left of/outside the folder", 2026-09-15). */}
      <span className="shrink-0 w-6 h-6" aria-hidden="true" />
      <Checkbox
        aria-label={`${endpoint.method} ${displayName}`}
        aria-describedby={label ? labelId : undefined}
        checked={checked}
        onCheckedChange={(v) => onToggle([endpoint._id], v === true)}
      />
      <MethodBadge method={endpoint.method} className="w-auto" />
      <span className={cn('min-w-0 truncate text-xs', !nameDiffersFromPath && 'flex-1')} title={displayName}>
        {displayName}
      </span>
      {nameDiffersFromPath && (
        <span className="flex-1 min-w-0 truncate font-mono text-[11px] text-muted-foreground" title={endpoint.path}>
          {endpoint.path}
        </span>
      )}
      <RowLabel id={labelId} label={label} taken={checked} />
    </div>
  )
}
