import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Check, FilePlus, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { executeImport, filterImportPlan } from '@/lib/importPostman'
import type { ImportPlan } from '@/lib/importPostman'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { folderListQueryKey } from '@/features/folders/queries/useFolderMutations'
import type { LeftOutRequest } from '@/lib/enrichPostman'

interface EnrichLeftOutStepProps {
  plan: ImportPlan
  leftOut: LeftOutRequest[]
  projectId: string
}

/** Offers the enrich import's left-out requests (no synced twin) as hand-made endpoints,
 *  in the collection's folders. Synced rows are never touched: executeImport only creates. */
export function EnrichLeftOutStep({ plan, leftOut, projectId }: EnrichLeftOutStepProps) {
  const queryClient = useQueryClient()
  const qualifying = leftOut.filter((r) => r.reason !== 'Unticked')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [added, setAdded] = useState(0)
  const [skipped, setSkipped] = useState(0)
  const [error, setError] = useState<string | null>(null)

  if (qualifying.length === 0) return null

  async function handleAdd() {
    setError(null)
    setBusy(true)
    try {
      // Nothing about the project's settings changes: the enrich already added the variables,
      // and this step only creates endpoints in the project's folders.
      const addPlan = {
        ...plan,
        collectionVariables: [],
        environments: [],
        globalVariables: [],
        collectionAuth: null,
        baseUrl: null,
        hostVariable: null,
      }
      const result = await executeImport(
        filterImportPlan(addPlan, new Set(qualifying.map((req) => req.planId))),
        { mode: 'existing', projectId },
        () => {},
        { createResources: false, skipDuplicateEndpoints: true },
      )
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: endpointListQueryKey(projectId) }),
        queryClient.invalidateQueries({ queryKey: folderListQueryKey(projectId) }),
      ])
      setBusy(false)
      setDone(true)
      setAdded(result.endpointCount ?? 0)
      setSkipped(result.skippedEndpointCount ?? 0)
    } catch (err) {
      setBusy(false)
      setError(err instanceof Error ? err.message : 'Import failed')
    }
  }

  return (
    <section className="rounded-md border border-border bg-muted/20 p-3 flex flex-col gap-1.5" aria-label="Left-out requests">
      {done && (
        <div role="status" className="flex flex-col gap-1.5">
          {added > 0 && (
            <div className="flex items-center gap-2 text-green-700 dark:text-green-400">
              <Check size={14} aria-hidden="true" />
              <span className="text-xs font-medium">Added {added}</span>
            </div>
          )}
          {skipped > 0 && (
            <span
              className="text-[10px] text-muted-foreground"
              title="Already in this project under the same folder and name; not added again."
            >
              {skipped} already there
            </span>
          )}
        </div>
      )}
      {error && <p className="text-[10px] text-red-700 dark:text-red-400">{error}</p>}
      {!done && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 text-xs"
          disabled={busy}
          onClick={() => void handleAdd()}
          title="Creates them in this project as hand-made endpoints, in the collection's folders. Synced endpoints are not touched."
        >
          {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <FilePlus size={14} aria-hidden="true" />}
          {busy ? 'Adding…' : `Add ${qualifying.length} as endpoints`}
        </Button>
      )}
    </section>
  )
}
