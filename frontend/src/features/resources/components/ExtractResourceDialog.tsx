import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { useExecutionStore } from '@/stores/executionStore'
import { useResourceList } from '@/features/resources/queries/useResourceList'
import { useCreateResourceWithFields } from '@/features/resources/queries/useCreateResourceWithFields'
import { useCreateResourceWithOwnFields } from '@/features/resources/queries/useCreateResourceWithOwnFields'
import { useDeleteResource } from '@/features/resources/queries/useResourceMutations'
import { inferJsonTree, type JsonTreeNode } from '@/lib/inferJsonTypes'
import { detectPaginatedListWithExtras, detectWrappedList } from '@/lib/wrappedList'
import { FieldFlags } from '@/features/fields/components/FieldFlags'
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
import { playUndo } from '@/lib/sakuga/playUndo'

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
  status: 'extracted' | 'linked' | 'skipped'
  resourceId?: string
  resourceName?: string
}

const EMPTY_TREE: JsonTreeNode = { fields: [], branches: [], opaque: [] }

const OPAQUE_EXPLANATION =
  'Kept as a plain field on the resource, without breaking its inner shape into its own resource — extract it later if needed.'

// Human-readable Title Case, e.g. "Get User" — no camelCase, no "Resource" suffix.
// Kept in sync with importPostman.ts's defaultResourceName (same input shape/output).
function toTitleCase(words: string): string {
  return words
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ')
}

function defaultName(endpointName: string | null): string {
  if (!endpointName) return 'New Resource'
  const cleaned = endpointName.replace(/[^a-zA-Z0-9\s]/g, ' ').trim()
  return cleaned.length > 0 ? toTitleCase(cleaned) : 'New Resource'
}

function itemDefaultName(endpointName: string | null): string {
  const stripped = (endpointName ?? '').replace(/^((list|get|all|fetch|index)\s+)+/i, '').trim()
  if (stripped.length === 0) return 'Item'
  return branchDefaultName(stripped, 'array')
}

function branchDefaultName(key: string, kind: 'object' | 'array'): string {
  let base = key
  if (kind === 'array' && base.length > 1 && base.toLowerCase().endsWith('s') && !base.toLowerCase().endsWith('ss')) {
    base = base.slice(0, -1)
  }
  // Split camelCase/snake_case/kebab-case keys into separate words before Title Casing.
  const cleaned = base
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
  return cleaned.length > 0 ? toTitleCase(cleaned) : 'Nested'
}

function joinPath(parent: PathKey, key: string): PathKey {
  return parent ? `${parent}.${key}` : key
}

const PREVIEW_FIELD_LIMIT = 6

// Compact "N field(s): a, b, c, +N more" summary — the diff-style preview named in
// the 2026-08-20 UX audit's §19-1 remainder ("show a compact diff-style preview of
// the Resource it will create"). Reuses buildFieldPayloads's own output, so the
// preview always matches exactly what Create will actually submit.
function summarizeFieldNames(payloads: CreateFieldPayload[]): string {
  if (payloads.length === 0) return 'no fields'
  const names = payloads.map((p) => p.name)
  if (names.length <= PREVIEW_FIELD_LIMIT) return names.join(', ')
  const shown = names.slice(0, PREVIEW_FIELD_LIMIT).join(', ')
  return `${shown}, +${names.length - PREVIEW_FIELD_LIMIT} more`
}

// A single computed string, not JSX text spread across lines/spans — JSX's line-based
// whitespace collapsing makes hand-authored multi-node text unpredictable to assert on.
function buildRootPreviewText(name: string, payloads: CreateFieldPayload[]): string {
  const trimmedName = name.trim() || 'Untitled'
  const count = payloads.length
  return `Will create "${trimmedName}" — ${count} field${count === 1 ? '' : 's'}: ${summarizeFieldNames(payloads)}`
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
  const { mutate: deleteExtractedResource, isPending: isUndoingExtracted } = useDeleteResource(projectId)

  const [rootNameEdit, setRootNameEdit] = useState<string | null>(null)
  const nameInputRef = useRef<HTMLInputElement>(null)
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

  const wrapped = detectWrappedList(tree)
  const paginatedResult = wrapped ? null : detectPaginatedListWithExtras(tree)
  const paginated = paginatedResult?.branch ?? null
  const listBranch = wrapped ?? paginated
  const rootNode = listBranch ? listBranch.node : tree
  const rootPath: PathKey = listBranch ? 'data' : ''

  const rootName = rootNameEdit ?? (listBranch ? itemDefaultName(endpointName) : defaultName(endpointName))

  function resetSession() {
    setRootNameEdit(null)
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

    // Branches left opaque still become a field on the resource — just an untyped
    // object/array with no resource_id link, instead of vanishing entirely.
    const branchPayloads: CreateFieldPayload[] = node.branches.flatMap((b) => {
      const childPath = joinPath(path, b.key)
      const state = branchState[childPath]
      const type = b.kind === 'array' ? 'array' : 'object'
      if ((state?.status === 'extracted' || state?.status === 'linked') && state.resourceId) {
        return [{
          name: b.key,
          type,
          resource_id: state.resourceId,
          required: true,
          nullable: false,
        } satisfies CreateFieldPayload]
      }
      if (state?.status === 'skipped') {
        return [{ name: b.key, type, required: true, nullable: false } satisfies CreateFieldPayload]
      }
      return []
    })

    // Arrays of scalars (e.g. tags: ["a","b"]) are never expanded into a resource
    // shape, but still belong on the resource as a plain array field.
    const opaquePayloads: CreateFieldPayload[] = node.opaque.map((sk) => ({
      name: sk.key,
      type: sk.kind === 'array' ? 'array' : 'object',
      required: true,
      nullable: false,
    }))

    return [...scalarPayloads, ...branchPayloads, ...opaquePayloads]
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

  // Points this branch at an already-existing project Resource (e.g. the same
  // UnitResource nested 3× under large_unit/avg_unit/small_unit) instead of forcing
  // either a brand-new extraction or an opaque plain field — the field-level
  // `resource_id` reference this writes is exactly what "Save as its own Resource" and
  // manual field editing already use, so no new data model was needed here.
  function handleLinkExisting(path: PathKey, resourceId: string) {
    const resource = resources.find((r) => r.id === resourceId)
    if (!resource) return
    setBranchState((prev) => ({ ...prev, [path]: { status: 'linked', resourceId, resourceName: resource.name } }))
  }

  // Unlike Undo on an extraction, this never deletes anything — the resource
  // existed before this dialog touched it and is very likely used elsewhere too.
  function handleUndoLinked(path: PathKey) {
    setBranchState((prev) => {
      const next = { ...prev }
      delete next[path]
      return next
    })
  }

  // "Save as its own Resource →" writes immediately — there's no staged/deferred commit for
  // nested branches. This is the recourse: delete the resource it created and reopen
  // the branch for a fresh decision. Fails with a clear toast (via useDeleteResource's
  // onError) if a since-extracted parent branch already references it.
  function handleUndoExtracted(path: PathKey) {
    const state = branchState[path]
    if (state?.status !== 'extracted' || !state.resourceId) return
    deleteExtractedResource(state.resourceId, {
      onSuccess: () => {
        setBranchState((prev) => {
          const next = { ...prev }
          delete next[path]
          return next
        })
      },
    })
  }

  function handleCreateRoot() {
    const trimmedName = rootName.trim()
    if (!trimmedName) return

    createRoot(
      {
        endpointId,
        resource: { name: trimmedName, parent_id: parentId === 'none' ? null : parentId },
        fields: buildFieldPayloads(rootPath, rootNode),
        ...(paginated
          ? { response_shape: 'paginated' as const, response_wrapped: true }
          : wrapped
            ? { response_shape: 'list' as const, response_wrapped: true }
            : {}),
        ...(paginatedResult && paginatedResult.extras.length > 0
          ? { extraFields: paginatedResult.extras }
          : {}),
      },
      {
        onSuccess: (created) => {
          // Names the auto-link explicitly (2026-08-20 UX audit §19-1: the prior toast
          // never said the endpoint got linked) and offers the same undo primitive
          // `handleUndoExtracted` already uses for a nested branch's resource, matching
          // the existing `toast.success(..., { action: { label: 'Undo', ... } })`
          // convention (FolderTreePanel.tsx/FolderRow.tsx's move-undo toasts).
          toast.success(`Created "${trimmedName}" and linked it to this endpoint`, {
            action: {
              label: 'Undo',
              onClick: (event) => {
                playUndo(event)
                deleteExtractedResource(created.id)
              },
            },
          })
          handleOpenChange(false)
        },
      },
    )
  }

  const rootSelection = getSelection(rootPath, rootNode)
  const rootHasExtractedBranch = rootNode.branches.some(
    (b) => branchState[joinPath(rootPath, b.key)]?.status === 'extracted',
  )
  const canCreateRoot = rootName.trim().length > 0 && (rootSelection.size > 0 || rootHasExtractedBranch)
  const isEmpty = rootNode.fields.length === 0 && rootNode.branches.length === 0 && rootNode.opaque.length === 0
  const rootFieldPayloads = buildFieldPayloads(rootPath, rootNode)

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
                  <span className="flex items-center gap-1.5 text-[11px] font-mono shrink-0 text-muted-foreground">
                    {field.type}
                    <FieldFlags required={!field.nullable} nullable={field.nullable} side="response" />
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
            {node.branches.some((b) => b.node.branches.length > 0) && (
              <p className="text-[10px] text-muted-foreground leading-snug -mt-1">
                Branches with their own nested content must be resolved first — expand
                one to extract or leave opaque what's inside it before extracting it.
              </p>
            )}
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
                        className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground shrink-0"
                        aria-label={collapsed ? `Expand ${branch.key}` : `Collapse ${branch.key}`}
                      >
                        {collapsed ? <ChevronRight className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                      </button>
                    ) : (
                      <div className="w-6 shrink-0" />
                    )}
                    <span className="text-xs font-mono flex-1 truncate min-w-16">{branch.key}</span>
                    <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                      {branch.kind === 'array' ? `[…${branch.arrayLength ?? ''}]` : '{…}'}
                    </span>

                    {state?.status === 'extracted' && (
                      <>
                        <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-500 shrink-0">
                          → {state.resourceName}
                        </span>
                        <button
                          type="button"
                          className="text-[10px] text-muted-foreground hover:text-foreground underline-offset-2 hover:underline shrink-0 disabled:opacity-50"
                          disabled={isUndoingExtracted}
                          title="Deletes the resource this created and reopens this branch"
                          onClick={() => handleUndoExtracted(childPath)}
                        >
                          Undo
                        </button>
                      </>
                    )}
                    {state?.status === 'linked' && (
                      <>
                        <span className="text-[10px] font-mono text-sky-600 dark:text-sky-400 shrink-0">
                          = {state.resourceName}
                        </span>
                        <button
                          type="button"
                          className="text-[10px] text-muted-foreground hover:text-foreground underline-offset-2 hover:underline shrink-0"
                          onClick={() => handleUndoLinked(childPath)}
                        >
                          Undo
                        </button>
                      </>
                    )}
                    {state?.status === 'skipped' && (
                      <>
                        <span
                          className="text-[10px] text-muted-foreground shrink-0"
                          title={OPAQUE_EXPLANATION}
                        >
                          kept as plain field
                        </span>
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
                          Save as its own Resource →
                        </Button>
                        {resources.length > 0 && (
                          <Select onValueChange={(v) => { if (typeof v === 'string') handleLinkExisting(childPath, v) }}>
                            <SelectTrigger
                              size="sm"
                              className="h-6 w-32 text-[10px]"
                              aria-label={`Use existing resource for ${branch.key}`}
                            >
                              <SelectValue placeholder="Use existing…" />
                            </SelectTrigger>
                            <SelectContent>
                              {resources.map((r) => (
                                <SelectItem key={r.id} value={r.id} className="text-xs font-mono">
                                  {r.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                        <button
                          type="button"
                          className="text-[10px] text-muted-foreground hover:text-foreground underline-offset-2 hover:underline shrink-0"
                          title={OPAQUE_EXPLANATION}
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
          <div className="flex flex-col gap-1 mt-1">
            <span className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
              Included as plain fields
            </span>
            <p className="text-[10px] text-muted-foreground leading-snug" title={OPAQUE_EXPLANATION}>
              {OPAQUE_EXPLANATION}
            </p>
            {node.opaque.map((sk) => (
              <div key={sk.key} className="flex items-center gap-2 h-7 px-1">
                <div className="h-3.5 w-3.5 shrink-0" />
                <span className="text-xs font-mono flex-1 truncate text-muted-foreground">
                  {sk.key}
                </span>
                <span className="text-[10px] font-mono text-muted-foreground shrink-0">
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
      <DialogContent
        className="sm:max-w-lg max-h-[85vh] overflow-y-auto"
        initialFocus={nameInputRef}
        resizable
        maximizable
      >
        <DialogHeader>
          <DialogTitle className="text-sm">Save Response as Resource</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-4 py-1">
          {/* Name */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <Label htmlFor="resource-name" className="text-xs">
                Resource name
              </Label>
              {wrapped && (
                <span
                  className="text-[10px] font-mono text-muted-foreground"
                  title="Saved as a list of this Resource inside the data key"
                >
                  List in data
                </span>
              )}
              {paginated && (
                <span
                  className="text-[10px] font-mono text-muted-foreground"
                  title={
                    paginatedResult && paginatedResult.extras.length > 0
                      ? "Saved as a paginated list of this Resource: data, links and meta; other root keys become this endpoint's own fields"
                      : 'Saved as a paginated list of this Resource: data, links and meta'
                  }
                >
                  Paginated
                </span>
              )}
            </div>
            <Input
              ref={nameInputRef}
              id="resource-name"
              className="h-8 text-xs font-mono"
              value={rootName}
              onChange={(e) => setRootNameEdit(e.target.value)}
            />
          </div>

          {isEmpty ? (
            <p className="text-xs text-muted-foreground">
              No top-level fields detected. Send a request that returns a JSON object.
            </p>
          ) : (
            renderNode(rootPath, rootNode)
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

          {!isEmpty && (
            <p className="text-[10px] font-mono leading-snug rounded border border-border/50 bg-muted/30 px-2 py-1.5 text-muted-foreground">
              {buildRootPreviewText(rootName, rootFieldPayloads)}
            </p>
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
          <span
            className="inline-flex"
            title={
              isCreatingRoot
                ? undefined
                : !canCreateRoot
                  ? rootName.trim().length === 0
                    ? 'Name the Resource'
                    : 'Tick at least one field'
                  : undefined
            }
          >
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
          </span>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
