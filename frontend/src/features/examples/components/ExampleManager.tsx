import { useState } from 'react'
import { AlertTriangle, BookOpen, BookmarkPlus, Lock, Plus, Sparkles, X, Pencil, Trash2, ChevronDown, ChevronRight } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useUIStore } from '@/lib/store'
import { useExecutionStore } from '@/stores/executionStore'
import { authInjectionKeys } from '@/lib/authInjector'
import { useInheritedAuth } from '@/hooks/useInheritedAuth'
import { SaveAsExampleModal } from '@/features/request/components/SaveAsExampleModal'
import { useExampleList } from '@/features/examples/queries/useExampleList'
import { useCreateExample, useDeleteExample } from '@/features/examples/queries/useExampleMutations'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useIsSourceManaged } from '@/features/projects/queries/useProjectIntegrations'
import { useDTOQuery } from '@/features/dtos/queries/useDTOQuery'
import { useResourceList } from '@/features/resources/queries/useResourceList'
import { useFieldListForDTO, useFieldListForEndpoint, useFieldListForResource } from '@/features/fields/queries/useFieldList'
import { computeExampleContractDrift, responseSnapshotOf } from '@/lib/exampleContractDrift'
import { exampleTabId } from '@/lib/exampleDraftSeed'
import { methodColorClass, formatTimestamp } from '@/components/journal/journalUtils'
import { JsonBlock } from '@/components/ReadableJson'
import { ExampleFormModal } from './ExampleFormModal'
import type { WorkspaceTab } from '@/lib/store'
import type { EndpointExample, ExampleContractSnapshot } from '@/types/example'
import { playUndo } from '@/lib/sakuga/playUndo'

interface ExampleManagerProps {
  tab: WorkspaceTab
}

function statusCodeColor(code: number): string {
  if (code >= 500) return 'text-red-500'
  if (code >= 400) return 'text-yellow-700 dark:text-yellow-400'
  if (code >= 300) return 'text-blue-700 dark:text-blue-400'
  return 'text-green-700 dark:text-green-400'
}

/** A saved header map as name/value rows. */
function HeaderTable({ headers, label }: { headers: Record<string, string> | null; label: string }) {
  if (!headers || Object.keys(headers).length === 0) return null
  return (
    <table className="w-full text-xs font-mono" aria-label={label}>
      <tbody>
        {Object.entries(headers).map(([k, v]) => (
          <tr key={k} className="leading-5">
            <td className="pr-3 text-muted-foreground whitespace-nowrap align-top">{k}</td>
            <td className="text-foreground break-all">{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function ExampleManager({ tab }: ExampleManagerProps) {
  const { data: examples, isLoading, isError } = useExampleList(tab.endpointId)
  const openTab = useUIStore((s) => s.openTab)
  const closeTab = useUIStore((s) => s.closeTab)
  const deleteExample = useDeleteExample(tab.endpointId)
  const createExample = useCreateExample(tab.endpointId)

  const { data: endpoints } = useEndpointList(tab.projectId)
  const endpoint = endpoints?.find(e => e.id === tab.endpointId)
  // A generated "From contract" example is source layer (ADR 038 §2): every push rewrites it, so on
  // a source-managed endpoint it has no Edit or Delete. Once the project loses its integration it is
  // an ordinary example again.
  const managed = useIsSourceManaged(endpoint)

  // Phase 6.2 P2-7 — same data sources EndpointSummaryCard/ContractView already warm for
  // this tab (docs/rules/frontend.md "EndpointSummaryCard Rules") — a cache hit in the
  // common case, used to flag Examples whose captured contract_snapshot has since diverged.
  const { data: dto } = useDTOQuery(tab.endpointId)
  const { data: dtoFields } = useFieldListForDTO(dto?.id)
  const { data: resources } = useResourceList(tab.projectId)
  const linkedResource = resources?.find((r) => r.id === endpoint?.resource_id)
  const { data: resourceFields } = useFieldListForResource(linkedResource?.id)
  const currentDtoFields = dto ? (dtoFields ?? []).map((f) => ({ name: f.name, type: f.type })) : null
  const currentResourceFields = linkedResource
    ? (resourceFields ?? []).map((f) => ({ name: f.name, type: f.type }))
    : null
  const { data: extraFields } = useFieldListForEndpoint(linkedResource ? endpoint?.id : null)
  const currentResponse = linkedResource ? responseSnapshotOf(endpoint, extraFields) : null
  const contractSnapshot: ExampleContractSnapshot = {
    dto: currentDtoFields,
    resource: currentResourceFields,
    response: currentResponse,
  }

  // Only an endpoint tab that has actually sent and got a response can save its last response.
  // Example tabs hold a seeded response with no request; History tabs use the prefill path.
  const hasLastResponse = useExecutionStore((s) =>
    tab.type === 'endpoint' && !!s.tabs[tab.id]?.response && !!s.tabs[tab.id]?.lastExecutedRequest,
  )
  const inherited = useInheritedAuth(tab.projectId, endpoint?.id)
  const credentialKeys = authInjectionKeys(
    endpoint?.auth_type,
    endpoint?.auth_config,
    inherited.authType,
    inherited.authConfig,
  )

  const [modalOpen, setModalOpen] = useState(false)
  const [saveLastOpen, setSaveLastOpen] = useState(false)
  const [editingExample, setEditingExample] = useState<EndpointExample | undefined>(undefined)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [selectedExampleId, setSelectedExampleId] = useState<string | null>(null)
  const [requestOpen, setRequestOpen] = useState(true)

  // Generated examples first, in the order the import lists them; then the team's own.
  const sorted = examples ? [...examples].sort((a, b) => Number(b.generated) - Number(a.generated) || a.order - b.order) : []

  // Derive from live cache so edits to an example immediately reflect in the preview.
  const selectedExample = sorted.find((e) => e.id === selectedExampleId) ?? null
  const selectedLocked = !!selectedExample?.generated && managed
  const selectedExampleDrift = selectedExample
    ? computeExampleContractDrift(selectedExample.contract_snapshot, currentDtoFields, currentResourceFields, currentResponse)
    : null

  // Opens the example in its own tab (like Postman) instead of overwriting this endpoint
  // tab's draft — so the endpoint never shows the example as unsaved changes. Reopening an
  // already-open example just switches to its tab.
  function handleOpen(example: EndpointExample) {
    openTab({
      type: 'example',
      id: exampleTabId(example.id),
      endpointId: tab.endpointId,
      projectId: tab.projectId,
      exampleId: example.id,
    })
  }

  function handleEdit(example: EndpointExample) {
    setEditingExample(example)
    setModalOpen(true)
  }

  function handleNew() {
    setEditingExample(undefined)
    setModalOpen(true)
  }

  function handleSaved() {
    setModalOpen(false)
  }

  async function handleConfirmDelete(id: string) {
    // Captured before delete so Undo can re-create the same example — reversible by a
    // single re-create, so it gets an Undo toast like FolderRow's move-undo
    // (2026-08-20 UX audit P1-5 remainder).
    const example = sorted.find((e) => e.id === id)
    await deleteExample.mutateAsync(id)
    // Its tab (if open) would otherwise sit in the tab bar on "Loading…" forever.
    closeTab(exampleTabId(id), { remember: false })
    if (selectedExampleId === id) setSelectedExampleId(null)
    setDeletingId(null)
    if (example) {
      toast.success(`Deleted "${example.name}"`, {
        action: {
          label: 'Undo',
          onClick: (event) => {
            playUndo(event)
            createExample.mutate({
              name: example.name,
              request_method: example.request_method,
              request_url: example.request_url,
              request_headers: example.request_headers,
              request_query_params: example.request_query_params,
              request_body: example.request_body,
              response_status_code: example.response_status_code,
              response_body: example.response_body,
              response_headers: example.response_headers,
              response_body_text: example.response_body_text,
              contract_snapshot: example.contract_snapshot,
              order: example.order,
            })
          },
        },
      })
    }
  }

  return (
    <div className="flex flex-col">
      {/* Header */}
      <div className="h-8 px-3 flex items-center justify-between shrink-0 border-b border-border">
        <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
          Examples
        </span>
        <button
          className="h-6 w-6 flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors"
          onClick={handleNew}
          aria-label="New example"
          title="New example"
        >
          <Plus size={12} />
        </button>
      </div>

      {/* List */}
      <div className="px-2 py-2 flex flex-col gap-1">
        {isLoading && (
          <>
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-4/5" />
            <Skeleton className="h-8 w-3/5" />
          </>
        )}

        {isError && (
          <p className="px-1 py-2 text-xs text-muted-foreground">Failed to load examples.</p>
        )}

        {!isLoading && !isError && sorted.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-6 px-3 text-center">
            <BookOpen size={20} className="text-muted-foreground" />
            <p className="text-xs text-muted-foreground">No examples</p>
            <div className="flex items-center gap-2 mt-1">
              <Button
                size="sm"
                className="h-7 px-3 text-xs"
                title="Save a request/response pair here to document expected behavior and reuse it as a regression reference."
                onClick={handleNew}
              >
                <Plus size={11} className="mr-1.5" />
                Add example
              </Button>
              {hasLastResponse && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 px-3 text-xs"
                  title="Save the response this tab last received as an example"
                  onClick={() => setSaveLastOpen(true)}
                >
                  <BookmarkPlus size={11} className="mr-1.5" />
                  Save last response
                </Button>
              )}
            </div>
          </div>
        )}

        {!isLoading &&
          !isError &&
          sorted.map((example) => {
            const method = example.request_method ?? endpoint?.method
            const locked = example.generated && managed
            const drift = computeExampleContractDrift(example.contract_snapshot, currentDtoFields, currentResourceFields, currentResponse)
            return (
            <div
              key={example.id}
              className={cn(
                'group flex items-center gap-2 px-2 h-8 rounded border transition-colors cursor-pointer',
                selectedExampleId === example.id
                  ? 'border-border bg-muted/60'
                  : 'border-border/60 bg-muted/10 hover:border-border hover:bg-muted/30',
              )}
              onClick={() => setSelectedExampleId(selectedExampleId === example.id ? null : example.id)}
            >
              {/* Method */}
              {method && (
                <span className={cn('shrink-0 font-mono text-[10px] font-medium', methodColorClass(method))}>
                  {method}
                </span>
              )}

              {/* Name */}
              <span className="flex-1 truncate text-xs text-foreground" title={example.name}>
                {example.name}
              </span>

              {example.generated && (
                <span
                  className="shrink-0 flex items-center gap-1 text-[10px] text-muted-foreground"
                  title={locked
                    ? 'Generated from the contract with sample values on every push. Managed by sync: read-only.'
                    : 'Generated from the contract with sample values.'}
                >
                  {locked ? <Lock size={10} /> : <Sparkles size={10} />}
                  Generated
                </span>
              )}

              {/* Timestamp */}
              <span className="shrink-0 text-[10px] text-muted-foreground">
                {formatTimestamp(example.updated_at)}
              </span>

              {/* Response status hint */}
              {example.response_status_code != null && (
                <span className={cn('shrink-0 font-mono text-[10px]', statusCodeColor(example.response_status_code))}>
                  {example.response_status_code}
                </span>
              )}

              {/* Contract-drift-since-capture indicator — Phase 6.2 P2-7. Rendered as visible
                  text, not only a `title` tooltip (2026-08-20 UX audit P2-6) — the message
                  is otherwise inaccessible to keyboard/touch users and has no ARIA name. */}
              {drift.stale && (
                <span
                  className="shrink-0 flex items-center gap-1 text-[10px] font-medium text-yellow-700 dark:text-yellow-400"
                  title={`Contract has changed since this was captured: ${drift.changedFields.join(', ')}`}
                >
                  <AlertTriangle size={11} />
                  Contract changed
                </span>
              )}

              {/* Actions — visible on hover */}
              <div className="shrink-0 flex items-center gap-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                <button
                  className="h-6 px-2 text-[10px] font-medium text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 border border-blue-400/30 hover:border-blue-400/60 rounded transition-colors"
                  onClick={(e) => { e.stopPropagation(); handleOpen(example) }}
                  aria-label={`Open ${example.name}`}
                  title="Open in a new tab"
                >
                  Open
                </button>
                {!locked && (
                  <>
                    <button
                      className="h-6 w-6 flex items-center justify-center text-muted-foreground hover:text-foreground border border-border rounded transition-colors"
                      onClick={(e) => { e.stopPropagation(); handleEdit(example) }}
                      aria-label={`Edit ${example.name}`}
                      title="Edit example"
                    >
                      <Pencil size={10} />
                    </button>
                    {deletingId === example.id ? (
                      <>
                        <button
                          className="h-6 px-1.5 text-[10px] text-red-700 dark:text-red-400 hover:text-red-800 dark:hover:text-red-300 border border-red-400/30 rounded transition-colors"
                          onClick={(e) => { e.stopPropagation(); void handleConfirmDelete(example.id) }}
                          aria-label="Confirm delete"
                        >
                          Confirm
                        </button>
                        <button
                          className="h-6 w-6 flex items-center justify-center text-muted-foreground hover:text-foreground border border-border rounded transition-colors"
                          onClick={(e) => { e.stopPropagation(); setDeletingId(null) }}
                          aria-label="Cancel delete"
                        >
                          <X size={10} />
                        </button>
                      </>
                    ) : (
                      <button
                        className="h-6 w-6 flex items-center justify-center text-muted-foreground hover:text-red-700 dark:hover:text-red-400 border border-border hover:border-red-400/30 rounded transition-colors"
                        onClick={(e) => { e.stopPropagation(); setDeletingId(example.id) }}
                        aria-label={`Delete ${example.name}`}
                        title="Delete example"
                      >
                        <Trash2 size={10} />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
            )
          })}
      </div>

      {/* Request + Response preview */}
      {selectedExample && (
        <div className="mx-2 mb-2 flex flex-col gap-1.5">
          {/* Stale-example banner — the row indicator above is easy to miss; naming the
              delta here too closes the gap the audit found (P2-6). */}
          {selectedExampleDrift?.stale && (
            <div className="flex items-start gap-1.5 border border-yellow-400/30 bg-yellow-500/10 rounded p-2 text-[11px] text-yellow-800 dark:text-yellow-300">
              <AlertTriangle size={12} className="shrink-0 mt-0.5" />
              <span>
                Contract has changed since this was captured: {selectedExampleDrift.changedFields.join(', ')}
              </span>
            </div>
          )}
          {selectedLocked && (
            <p className="flex items-start gap-1.5 px-1 text-[11px] text-muted-foreground">
              <Lock size={11} className="shrink-0 mt-0.5" />
              <span>
                <span className="font-medium text-foreground">Generated from the contract, managed by sync.</span>{' '}
                Every push rewrites it with sample values, so it can’t be edited or deleted. Save a real response as an example to keep your own.
              </span>
            </p>
          )}
          {/* REQUEST section */}
          <div className="border border-border rounded p-2 flex flex-col gap-1.5">
            <button
              className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground hover:text-foreground transition-colors w-full text-left"
              onClick={() => setRequestOpen(v => !v)}
            >
              {requestOpen ? <ChevronDown size={10} /> : <ChevronRight size={10} />}
              Request
            </button>
            {requestOpen && (
              <div className="flex flex-col gap-1">
                {(selectedExample.request_method && selectedExample.request_url) ? (
                  <div className="flex gap-2 text-xs font-mono">
                    <span className={methodColorClass(selectedExample.request_method)}>{selectedExample.request_method}</span>
                    <span className="text-foreground/80 break-all">{selectedExample.request_url}</span>
                  </div>
                ) : endpoint && (
                  <div className="flex gap-2 text-xs font-mono">
                    <span className={methodColorClass(endpoint.method)}>{endpoint.method}</span>
                    <span className="text-foreground/80 break-all">{endpoint.path}</span>
                  </div>
                )}
                <HeaderTable headers={selectedExample.request_headers} label="Request headers" />
                {selectedExample.request_body != null ? (
                  <JsonBlock key={selectedExample.id} text={JSON.stringify(selectedExample.request_body, null, 2)} label="Request body" />
                ) : (
                  <p className="text-xs text-muted-foreground italic">No request body.</p>
                )}
              </div>
            )}
          </div>

          {/* RESPONSE PREVIEW section */}
          <div className="border border-border rounded p-2 flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Response Preview
              </span>
              {selectedExample.response_status_code != null && (
                <span className={cn('font-mono text-xs font-medium', statusCodeColor(selectedExample.response_status_code))}>
                  {selectedExample.response_status_code}
                </span>
              )}
            </div>
            <HeaderTable headers={selectedExample.response_headers} label="Response headers" />
            {/* A text body (UX-examples-text-headers) shows as written; JsonBlock still offers Readable if it is JSON. */}
            {selectedExample.response_body != null ? (
              <JsonBlock key={selectedExample.id} text={JSON.stringify(selectedExample.response_body, null, 2)} label="Response body" maxHeightClassName="max-h-40" />
            ) : selectedExample.response_body_text ? (
              <JsonBlock key={selectedExample.id} text={selectedExample.response_body_text} label="Response body" maxHeightClassName="max-h-40" />
            ) : (
              <p className="text-xs text-muted-foreground italic">No response body saved.</p>
            )}
          </div>
        </div>
      )}

      <ExampleFormModal
        key={modalOpen ? (editingExample?.id ?? 'new') : 'closed'}
        endpointId={tab.endpointId}
        example={editingExample}
        open={modalOpen}
        onOpenChange={setModalOpen}
        onSaved={handleSaved}
      />
      <SaveAsExampleModal
        open={saveLastOpen}
        onClose={() => setSaveLastOpen(false)}
        endpointId={tab.endpointId}
        tabId={tab.id}
        contractSnapshot={contractSnapshot}
        credentialKeys={credentialKeys}
      />
    </div>
  )
}
