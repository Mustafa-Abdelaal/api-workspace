import { useMemo, useState } from 'react'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
} from '@/components/ui/alert-dialog'
import { InfoTip } from '@/components/InfoTip'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useRemoveStringFromEndpoints } from '@/features/endpoints/queries/useEndpointMutations'
import { stripStringFromEndpoint } from '@/features/endpoints/lib/stripEndpointString'
import { useProjectHasIntegration, useTreatSourcedAsManaged } from '@/features/projects/queries/useProjectIntegrations'

interface BulkRemoveEndpointStringProps {
  projectId: string
}

export function BulkRemoveEndpointString({ projectId }: BulkRemoveEndpointStringProps) {
  const [search, setSearch] = useState('')
  const [showConfirm, setShowConfirm] = useState(false)
  const { data: endpoints } = useEndpointList(projectId)
  const removeString = useRemoveStringFromEndpoints(projectId)
  // Source-managed endpoints (ADR 038 §1) are skipped and counted (F24-RUN), like the mutation:
  // until the integrations list has loaded (or when it failed), every imported endpoint is.
  const treatSourcedAsManaged = useTreatSourcedAsManaged(projectId)
  const hasIntegration = useProjectHasIntegration(projectId)

  const trimmed = search.trim()
  const { affectedCount, managedCount } = useMemo(() => {
    if (!trimmed || !endpoints) return { affectedCount: 0, managedCount: 0 }
    const matching = endpoints.filter((endpoint) => stripStringFromEndpoint(endpoint, trimmed) !== null)
    const managed = treatSourcedAsManaged ? matching.filter((endpoint) => endpoint.source).length : 0
    return { affectedCount: matching.length - managed, managedCount: managed }
  }, [trimmed, endpoints, treatSourcedAsManaged])
  const skipNote = managedCount > 0
    ? `Skips ${managedCount} endpoint${managedCount === 1 ? '' : 's'} managed by sync that contain${managedCount === 1 ? 's' : ''} it: sync owns ${managedCount === 1 ? 'its' : 'their'} path and query keys.`
    : null

  function handleConfirm() {
    removeString.mutate(trimmed, {
      onSuccess: () => {
        setShowConfirm(false)
        setSearch('')
      },
    })
  }

  return (
    <div className="flex flex-col gap-1.5 max-w-sm">
      <div className="flex items-center gap-1">
        <Label htmlFor="bulk-remove-string" className="text-xs text-muted-foreground">
          Remove string from all endpoints
        </Label>
        <InfoTip label="remove string">
          Removes this exact text (not a pattern) from every endpoint&apos;s path, query params, headers,
          and auth. Handy after a messy import.{' '}
          {hasIntegration && 'Endpoints managed by sync are skipped.'}
        </InfoTip>
      </div>
      <Input
        id="bulk-remove-string"
        className="h-8 text-xs font-mono"
        placeholder="{{tenant.url}}"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        disabled={removeString.isPending}
      />
      <div>
        <Button
          size="sm"
          variant="outline"
          className="h-7 px-3 text-xs"
          onClick={() => setShowConfirm(true)}
          disabled={!trimmed || affectedCount === 0 || removeString.isPending}
          aria-describedby={skipNote ? 'bulk-remove-string-skipped' : undefined}
        >
          {trimmed
            ? `Remove from ${affectedCount} endpoint${affectedCount === 1 ? '' : 's'}`
            : 'Remove from endpoints'}
        </Button>
      </div>
      {skipNote && (
        <p id="bulk-remove-string-skipped" className="text-[11px] text-muted-foreground">
          {skipNote}
        </p>
      )}

      <AlertDialog open={showConfirm} onOpenChange={setShowConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove string from all endpoints</AlertDialogTitle>
            <AlertDialogDescription>
              This will remove every occurrence of <code className="font-mono">{trimmed}</code>{' '}
              from {affectedCount} endpoint{affectedCount === 1 ? '' : 's'} in this project. This
              cannot be undone.{skipNote && ` ${skipNote}`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setShowConfirm(false)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleConfirm}
              disabled={removeString.isPending}
            >
              {removeString.isPending ? 'Removing…' : 'Remove'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
