import { useState } from 'react'
import { useExecutionStore } from '@/stores/executionStore'
import { useResourceList } from '@/features/resources/queries/useResourceList'
import { useCreateResourceWithFields } from '@/features/resources/queries/useCreateResourceWithFields'
import { useCreateResourceWithOwnFields } from '@/features/resources/queries/useCreateResourceWithOwnFields'
import { inferJsonTree, type JsonTreeNode } from '@/lib/inferJsonTypes'
import { FIELD_TYPE_COLOR } from '@/lib/constants'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ChevronRight, ChevronDown } from 'lucide-react'
import type { CreateFieldPayload } from '@/types/field'

interface ExtractResourceDialogProps {
  open: boolean
  onClose: () => void
  tabId: string
  endpointId: string
  endpointName: string | null
  projectId: string
}

type PathKey = string

interface BranchState {
  status: 'extracted' | 'skipped'
  resourceId?: string
  resourceName?: string
}

const EMPTY_TREE: JsonTreeNode = { fields: [], branches: [], opaque: [] }

function defaultName(endpointName: string | null): string {
  if (!endpointName) return 'NewResource'
  const base = endpointName
    .replace(/[^a-zA-Z0-9\s]/g, '')
    .trim()
    .replace(/\s+(.)/g, (_, c: string) => (c as string).toUpperCase())
  return base.charAt(0).toUpperCase() + base.slice(1) + 'Resource'
}

function branchDefaultName(key: string, kind: 'object' | 'array'): string {
  let base = key
  if (kind === 'array' && base.length > 1 && base.toLowerCase().endsWith('s') && !base.toLowerCase().endsWith('ss')) {
    base = base.slice(0, -1)
  }
  const cleaned = base.replace(/[^a-zA-Z0-9\s_-]/g, ' ').trim()
  const camel = cleaned.replace(/[\s_-]+(.)/g, (_, c: string) => (c as string).toUpperCase())
  const pascal = camel.length > 0 ? camel.charAt(0).toUpperCase() + camel.slice(1) : 'Nested'
  return pascal + 'Resource'
}

function joinPath(parent: PathKey, key: string): PathKey {
  return parent ? `${parent}.${key}` : key
}

export function ExtractResourceDialog({
  open,
  onClose,
  tabId,
  endpointId,
  endpointName,
  projectId,
}: ExtractResourceDialogProps) {
  const response = useExecutionStore((s) => s.tabs[tabId]?.response ?? null)
  const { data: resources = [] } = useResourceList(projectId)
  const { mutate: createRoot, isPending: isCreatingRoot } = useCreateResourceWithFields(projectId)
  const { mutate: createChild, isPending: isCreatingChild } = useCreateResourceWithOwnFields(projectId)

  const [rootName, setRootName] = useState(() => defaultName(endpointName))
  const [parentId, setParentId] = useState<string>('none')
  const [selections, setSelections] = useState<Record<PathKey, Set<string>>>({})
  const [branchNames, setBranchNames] = useState<Record<PathKey, string>>({})
  const [branchState, setBranchState] = useState<Record<PathKey, BranchState>>({})
  const [collapsedPaths, setCollapsedPaths] = useState<Set<PathKey>>(() => new Set())

  let tree: JsonTreeNode = EMPTY_TREE
  if (response?.body) {
    try {
      tree = inferJsonTree(JSON.parse(response.body) as unknown)
    } catch {
      tree = EMPTY_TREE
    }
  }

  function resetSession() {
    setRootName(defaultName(endpointName))
    setParentId('none')
    setSelections({})
    setBranchNames({})
    setBranchState({})
    setCollapsedPaths(new Set())
  }

  function handleOpenChange(isOpen: boolean) {
    if (!isOpen) {
      resetSession()
      onClose()
    }
  }

  function getSelection(path: PathKey, node: JsonTreeNode): Set<string> {
    return selections[path] ?? new Set(node.fields.map((f) => f.key))
  }

  function toggleField(path: PathKey, node: JsonTreeNode, key: string) {
    setSelections((prev) => {
      const current = prev[path] ?? new Set(node.fields.map((f) => f.key))
      const next = new Set(current)
      if (next.has(key)) {
        next.delete(key)
      } else {
        next.add(key)
      }
      return { ...prev, [path]: next }
    })
  }

  function selectAll(path: PathKey, node: JsonTreeNode) {
    setSelections((prev) => ({ ...prev, [path]: new Set(node.fields.map((f) => f.key)) }))
  }

  function selectNone(path: PathKey) {
    setSelections((prev) => ({ ...prev, [path]: new Set() }))
  }

  function getBranchName(path: PathKey, key: string, kind: 'object' | 'array'): string {
    return branchNames[path] ?? branchDefaultName(key, kind)
  }

  function toggleCollapsed(path: PathKey) {
    setCollapsedPaths((prev) => {
      const next = new Set(prev)
      if (next.has(path)) {
        next.delete(path)
      } else {
        next.add(path)
      }
      return next
    })
  }

  // A branch can only be extracted once every branch nested inside it has
  // itself been extracted or explicitly left opaque — bottom-up creation order.
  function canExtractBranch(node: JsonTreeNode, path: PathKey): boolean {
    return node.branches.every((b) => branchState[joinPath(path, b.key)] !== undefined)
  }

  function buildFieldPayloads(path: PathKey, node: JsonTreeNode): CreateFieldPayload[] {
    const selection = getSelection(path, node)
    const scalarPayloads: CreateFieldPayload[] = node.fields
      .filter((f) => selection.has(f.key))
      .map((f) => ({ name: f.key, type: f.type, nullable: f.nullable, required: !f.nullable }))

    const branchPayloads: CreateFieldPayload[] = node.branches.flatMap((b) => {
      const childPath = joinPath(path, b.key)
      const state = branchState[childPath]
      if (state?.status === 'extracted' && state.resourceId) {
        return [{
          name: b.key,
          type: b.kind === 'array' ? 'array' : 'object',
          resource_id: state.resourceId,
          required: true,
          nullable: false,
        } satisfies CreateFieldPayload]
      }
      return []
    })

    return [...scalarPayloads, ...branchPayloads]
  }

  function handleExtractBranch(path: PathKey, key: string, kind: 'object' | 'array', node: JsonTreeNode) {
    const name = getBranchName(path, key, kind).trim()
    if (!name) return

    createChild(
      { resource: { name }, fields: buildFieldPayloads(path, node) },
      {
        onSuccess: (created) => {
          setBranchState((prev) => ({
            ...prev,
            [path]: { status: 'extracted', resourceId: created.id, resourceName: name },
          }))
        },
      },
    )
  }

  function handleSkipBranch(path: PathKey) {
    setBranchState((prev) => ({ ...prev, [path]: { status: 'skipped' } }))
  }

  function handleUndoSkip(path: PathKey) {
    setBranchState((prev) => {
      const next = { ...prev }
      delete next[path]
      return next
    })
  }

  function handleCreateRoot() {
    const trimmedName = rootName.trim()
    if (!trimmedName) return

    createRoot(
      {
        endpointId,
        resource: { name: trimmedName, parent_id: parentId === 'none' ? null : parentId },
        fields: buildFieldPayloads('', tree),
      },
      { onSuccess: () => handleOpenChange(false) },
    )
  }

  const rootSelection = getSelection('', tree)
  const rootHasExtractedBranch = tree.branches.some(
    (b) => branchState[joinPath('', b.key)]?.status === 'extracted',
  )
  const canCreateRoot = rootName.trim().length > 0 && (rootSelection.size > 0 || rootHasExtractedBranch)
  const isEmpty = tree.fields.length === 0 && tree.branches.length === 0 && tree.opaque.length === 0

  function renderNode(path: PathKey, node: JsonTreeNode) {
    const selection = getSelection(path, node)

    return (
      <div className="flex flex-col gap-1">
        {node.fields.length > 0 && (
          <>
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
                Fields to include
              </span>
              <span className="text-[10px] text-muted-foreground">
                {selection.size} of {node.fields.length} selected
              </span>
            </div>
            <div className="flex items-center gap-2 -mt-0.5">
              <button
                type="button"
                className="text-[10px] text-muted-foreground hover:text-foreground underline-offset-2 hover:underline"
                onClick={() => selectAll(path, node)}
              >
                Select all
              </button>
              <button
                type="button"
                className="text-[10px] text-muted-foreground hover:text-foreground underline-offset-2 hover:underline"
                onClick={() => selectNone(path)}
              >
                Select none
              </button>
            </div>
            <div className="flex flex-col gap-0.5 max-h-40 overflow-y-auto rounded border border-border/50 p-1.5">
              {node.fields.map((field) => (
                <label
                  key={field.key}
                  className="flex items-center gap-2 h-7 px-1 rounded cursor-pointer hover:bg-muted/40 transition-colors"
                >
                  <Checkbox
                    id={`field-${path}-${field.key}`}
                    checked={selection.has(field.key)}
                    onCheckedChange={() => toggleField(path, node, field.key)}
                    className="h-3.5 w-3.5"
                  />
                  <span className="text-xs font-mono flex-1 truncate">{field.key}</span>
                  <span className={`text-[10px] font-mono shrink-0 ${FIELD_TYPE_COLOR[field.type] ?? 'text-muted-foreground'}`}>
                    {field.type}
                    {field.nullable && <span className="text-muted-foreground ml-0.5">?</span>}
                  </span>
                </label>
              ))}
            </div>
          </>
        )}

        {node.branches.length > 0 && (
          <div className="flex flex-col gap-1.5 mt-1">
            <span className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
              Nested objects
            </span>
            {node.branches.map((branch) => {
              const childPath = joinPath(path, branch.key)
              const state = branchState[childPath]
              const collapsed = collapsedPaths.has(childPath)
              const hasNestedContent = branch.node.fields.length > 0 || branch.node.branches.length > 0
              const extractable = canExtractBranch(branch.node, childPath)

              return (
                <div key={childPath} className="rounded border border-border/50">
                  <div className="flex flex-wrap items-center gap-1.5 px-1.5 py-1">
                    {hasNestedContent ? (
                      <button
                        type="button"
                        onClick={() => toggleCollapsed(childPath)}
                        className="text-muted-foreground hover:text-foreground shrink-0"
                        aria-label={collapsed ? `Expand ${branch.key}` : `Collapse ${branch.key}`}
                      >
                        {collapsed ? <ChevronRight className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                      </button>
                    ) : (
                      <div className="w-3 shrink-0" />
                    )}
                    <span className="text-xs font-mono flex-1 truncate min-w-16">{branch.key}</span>
                    <span className="text-[10px] font-mono text-purple-400 shrink-0">
                      {branch.kind === 'array' ? `[…${branch.arrayLength ?? ''}]` : '{…}'}
                    </span>

                    {state?.status === 'extracted' && (
                      <span className="text-[10px] font-mono text-emerald-500 shrink-0">
                        → {state.resourceName}
                      </span>
                    )}
                    {state?.status === 'skipped' && (
                      <>
                        <span className="text-[10px] text-muted-foreground/60 shrink-0">left opaque</span>
                        <button
                          type="button"
                          className="text-[10px] text-muted-foreground hover:text-foreground underline-offset-2 hover:underline shrink-0"
                          onClick={() => handleUndoSkip(childPath)}
                        >
                          Undo
                        </button>
                      </>
                    )}
                    {!state && (
                      <>
                        <Input
                          className="h-6 w-32 text-[10px] font-mono"
                          aria-label={`Resource name for ${branch.key}`}
                          value={getBranchName(childPath, branch.key, branch.kind)}
                          onChange={(e) =>
                            setBranchNames((prev) => ({ ...prev, [childPath]: e.target.value }))
                          }
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="h-6 px-2 text-[10px]"
                          disabled={!extractable || isCreatingChild}
                          title={
                            extractable
                              ? undefined
                              : "Resolve this branch's own nested objects/arrays first"
                          }
                          onClick={() => handleExtractBranch(childPath, branch.key, branch.kind, branch.node)}
                        >
                          Extract as Resource →
                        </Button>
                        <button
                          type="button"
                          className="text-[10px] text-muted-foreground hover:text-foreground underline-offset-2 hover:underline shrink-0"
                          onClick={() => handleSkipBranch(childPath)}
                        >
                          Leave opaque
                        </button>
                      </>
                    )}
                  </div>

                  {!collapsed && hasNestedContent && (
                    <div className="ml-4 border-l border-border/50 pl-3 pb-2 pr-1.5">
                      {renderNode(childPath, branch.node)}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {node.opaque.length > 0 && (
          <div className="flex flex-col gap-0.5 mt-1">
            {node.opaque.map((sk) => (
              <div
                key={sk.key}
                className="flex items-center gap-2 h-7 px-1 opacity-50"
                title="Arrays of scalars are not expanded"
              >
                <div className="h-3.5 w-3.5 shrink-0" />
                <span className="text-xs font-mono flex-1 truncate text-muted-foreground">
                  {sk.key}
                </span>
                <span className="text-[10px] font-mono text-purple-400 shrink-0">
                  {sk.kind === 'array' ? `[…${sk.arrayLength ?? ''}]` : '{…}'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-sm">Extract Response Resource</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-4 py-1">
          {/* Name */}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="resource-name" className="text-xs">
              Resource name
            </Label>
            <Input
              id="resource-name"
              className="h-8 text-xs font-mono"
              value={rootName}
              onChange={(e) => setRootName(e.target.value)}
              autoFocus
            />
          </div>

          {isEmpty ? (
            <p className="text-xs text-muted-foreground">
              No top-level fields detected. Send a request that returns a JSON object.
            </p>
          ) : (
            renderNode('', tree)
          )}

          {/* Parent resource */}
          {resources.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs">Parent resource (optional)</Label>
              <Select value={parentId} onValueChange={(value) => setParentId(value ?? 'none')}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="None" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none" className="text-xs">
                    None
                  </SelectItem>
                  {resources.map((r) => (
                    <SelectItem key={r.id} value={r.id} className="text-xs font-mono">
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-3 text-xs"
            onClick={() => handleOpenChange(false)}
            disabled={isCreatingRoot}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-7 px-3 text-xs"
            disabled={!canCreateRoot || isCreatingRoot}
            onClick={handleCreateRoot}
            aria-label="Create resource"
          >
            {isCreatingRoot ? 'Creating…' : 'Create'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
