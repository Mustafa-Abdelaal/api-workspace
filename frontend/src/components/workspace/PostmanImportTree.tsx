import { useMemo, useState } from 'react'
import { ChevronRight, Folder as FolderIcon } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { MethodBadge } from '@/components/MethodBadge'
import { cn } from '@/lib/utils'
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
}

// Full-contents preview for a parsed Postman collection — every folder/endpoint is
// shown with the same tri-state checkbox behavior users already expect from a file
// tree (checking a folder selects everything inside it; unchecking one of its
// descendants pulls the folder's own checkbox back to the dashed/indeterminate state).
// Nesting visuals (border-l guide + ml-3 capped at depth 3) mirror FolderTreePanel's
// own FolderRow so a collection nested near the 20-level import cap doesn't run its
// indentation off the edge of this narrower dialog. Deliberately skips
// FolderTreePanel's full role="tree" roving-tabindex/arrow-key model (`role="tree"`
// below is descriptive only) — this is a one-shot import preview, not a persistent
// nav surface, so plain sequential Tab through each row's chevron/checkbox is enough.
export function PostmanImportTree({ folders, endpoints, selectedIds, onChange }: PostmanImportTreeProps) {
  const { roots, rootEndpoints } = useMemo(() => buildFolderTree(folders, endpoints), [folders, endpoints])
  const allIds = useMemo(() => endpoints.map((e) => e._id), [endpoints])

  function toggleIds(ids: string[], checked: boolean) {
    const next = new Set(selectedIds)
    for (const id of ids) {
      if (checked) next.add(id)
      else next.delete(id)
    }
    onChange(next)
  }

  const allSelected = allIds.length > 0 && allIds.every((id) => selectedIds.has(id))
  const someSelected = allIds.some((id) => selectedIds.has(id))

  return (
    <div className="flex flex-col rounded-md border border-border overflow-hidden">
      <div className="flex items-center gap-2 border-b border-border bg-muted/30 px-2 py-1.5">
        <Checkbox
          aria-label={allSelected ? 'Deselect all endpoints' : 'Select all endpoints'}
          checked={allSelected}
          indeterminate={!allSelected && someSelected}
          onCheckedChange={(v) => toggleIds(allIds, v === true)}
        />
        <span className="text-[11px] font-medium text-muted-foreground">
          {selectedIds.size} of {allIds.length} endpoint{allIds.length === 1 ? '' : 's'} selected
        </span>
      </div>
      <div className="max-h-64 overflow-y-auto p-1" role="tree" aria-label="Collection contents">
        {roots.map((node) => (
          <FolderNode key={node.folder._id} node={node} depth={0} selectedIds={selectedIds} onToggle={toggleIds} />
        ))}
        {rootEndpoints.map((ep) => (
          <EndpointNode key={ep._id} endpoint={ep} selectedIds={selectedIds} onToggle={toggleIds} />
        ))}
        {roots.length === 0 && rootEndpoints.length === 0 && (
          <p className="px-2 py-3 text-xs text-muted-foreground">No endpoints found in this collection.</p>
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
}

function FolderNode({ node, depth, selectedIds, onToggle }: FolderNodeProps) {
  const [expanded, setExpanded] = useState(true)
  const descendantIds = useMemo(() => allDescendantEndpointIds(node), [node])
  const state = folderCheckState(descendantIds, selectedIds)
  const selectedCount = descendantIds.filter((id) => selectedIds.has(id)).length

  return (
    <div>
      <div className="h-7 px-2 flex items-center gap-1.5 rounded-sm hover:bg-accent hover:text-accent-foreground">
        <button
          type="button"
          className="shrink-0 w-4 h-4 flex items-center justify-center text-muted-foreground hover:text-foreground"
          onClick={() => setExpanded((v) => !v)}
          aria-label={expanded ? `Collapse ${node.folder.name}` : `Expand ${node.folder.name}`}
        >
          <ChevronRight size={11} className={cn('transition-transform', expanded && 'rotate-90')} />
        </button>
        <Checkbox
          aria-label={`${node.folder.name} folder`}
          checked={state === 'checked'}
          indeterminate={state === 'indeterminate'}
          onCheckedChange={(v) => onToggle(descendantIds, v === true)}
        />
        <FolderIcon size={12} className="shrink-0 text-muted-foreground" />
        <span className="flex-1 min-w-0 truncate text-xs">{node.folder.name}</span>
        <span className="shrink-0 pr-2 text-[10px] text-muted-foreground font-mono">
          {selectedCount}/{descendantIds.length}
        </span>
      </div>
      {expanded && (
        <div
          className={cn('border-l border-border/50 pl-1', depth < 3 && 'ml-3')}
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
            />
          ))}
          {node.endpoints.map((ep) => (
            <EndpointNode key={ep._id} endpoint={ep} selectedIds={selectedIds} onToggle={onToggle} />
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
}

function EndpointNode({ endpoint, selectedIds, onToggle }: EndpointNodeProps) {
  const checked = selectedIds.has(endpoint._id)
  return (
    <div
      className={cn(
        'h-7 px-1 flex items-center gap-1 rounded-sm hover:bg-accent hover:text-accent-foreground',
        !checked && 'opacity-60',
      )}
    >
      <Checkbox
        aria-label={`${endpoint.method} ${endpoint.path || endpoint.name}`}
        checked={checked}
        onCheckedChange={(v) => onToggle([endpoint._id], v === true)}
      />
      <MethodBadge method={endpoint.method} className="w-auto" />
      <span className="flex-1 min-w-0 truncate text-xs font-mono text-muted-foreground">
        {endpoint.path || endpoint.name}
      </span>
    </div>
  )
}
