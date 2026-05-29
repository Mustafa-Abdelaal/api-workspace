import { useState } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { useUIStore } from '@/lib/store'
import { useExampleList } from '@/features/examples/queries/useExampleList'
import { useDeleteExample } from '@/features/examples/queries/useExampleMutations'
import { ExampleFormModal } from './ExampleFormModal'
import type { WorkspaceTab } from '@/lib/store'
import type { EndpointExample } from '@/types/example'

interface ExampleManagerProps {
  tab: WorkspaceTab
  onExampleLoaded: () => void
}

export function ExampleManager({ tab, onExampleLoaded }: ExampleManagerProps) {
  const { data: examples, isLoading, isError } = useExampleList(tab.endpointId)
  const loadExampleIntoDraft = useUIStore((s) => s.loadExampleIntoDraft)
  const deleteExample = useDeleteExample(tab.endpointId)

  const [modalOpen, setModalOpen] = useState(false)
  const [editingExample, setEditingExample] = useState<EndpointExample | undefined>(undefined)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const sorted = examples ? [...examples].sort((a, b) => a.order - b.order) : []

  function handleLoad(example: EndpointExample) {
    const headers = Object.entries(example.request_headers ?? {}).map(([key, value]) => ({
      id: crypto.randomUUID(),
      key,
      value,
      enabled: true,
    }))
    const body = example.request_body != null
      ? JSON.stringify(example.request_body, null, 2)
      : ''
    loadExampleIntoDraft(tab.id, headers, body)
    onExampleLoaded()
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
    await deleteExample.mutateAsync(id)
    setDeletingId(null)
  }

  return (
    <div className="flex flex-col">
      {/* Header */}
      <div className="h-8 px-3 flex items-center justify-between shrink-0 border-b border-border">
        <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
          Examples
        </span>
        <button
          className="text-muted-foreground hover:text-foreground text-xs leading-none"
          onClick={handleNew}
          aria-label="New example"
          title="New example"
        >
          +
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
          <p className="px-1 py-2 text-xs text-muted-foreground">No examples yet.</p>
        )}

        {!isLoading &&
          !isError &&
          sorted.map((example) => (
            <div
              key={example.id}
              className="group flex items-center gap-2 px-2 h-8 rounded hover:bg-muted/40 transition-colors"
            >
              {/* Order badge */}
              <span className="shrink-0 text-[10px] font-mono text-muted-foreground w-4 text-right">
                {example.order}
              </span>

              {/* Name */}
              <span className="flex-1 truncate text-xs text-foreground" title={example.name}>
                {example.name}
              </span>

              {/* Response status hint */}
              {example.response_status_code != null && (
                <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                  {example.response_status_code}
                </span>
              )}

              {/* Actions — visible on hover */}
              <div className="shrink-0 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                <button
                  className="h-6 px-2 text-[10px] font-medium text-blue-400 hover:text-blue-300 border border-blue-400/30 hover:border-blue-400/60 rounded transition-colors"
                  onClick={() => handleLoad(example)}
                  aria-label={`Load ${example.name}`}
                  title="Load into request panel"
                >
                  Load
                </button>
                <button
                  className="h-6 px-1.5 text-[10px] text-muted-foreground hover:text-foreground border border-border rounded transition-colors"
                  onClick={() => handleEdit(example)}
                  aria-label={`Edit ${example.name}`}
                  title="Edit example"
                >
                  Edit
                </button>
                {deletingId === example.id ? (
                  <>
                    <button
                      className="h-6 px-1.5 text-[10px] text-red-400 hover:text-red-300 border border-red-400/30 rounded transition-colors"
                      onClick={() => { void handleConfirmDelete(example.id) }}
                      aria-label="Confirm delete"
                    >
                      Confirm
                    </button>
                    <button
                      className="h-6 px-1.5 text-[10px] text-muted-foreground hover:text-foreground border border-border rounded transition-colors"
                      onClick={() => setDeletingId(null)}
                      aria-label="Cancel delete"
                    >
                      ✕
                    </button>
                  </>
                ) : (
                  <button
                    className="h-6 px-1.5 text-[10px] text-muted-foreground hover:text-red-400 border border-border hover:border-red-400/30 rounded transition-colors"
                    onClick={() => setDeletingId(example.id)}
                    aria-label={`Delete ${example.name}`}
                    title="Delete example"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>
          ))}
      </div>

      <ExampleFormModal
        key={modalOpen ? (editingExample?.id ?? 'new') : 'closed'}
        endpointId={tab.endpointId}
        example={editingExample}
        open={modalOpen}
        onOpenChange={setModalOpen}
        onSaved={handleSaved}
      />
    </div>
  )
}
