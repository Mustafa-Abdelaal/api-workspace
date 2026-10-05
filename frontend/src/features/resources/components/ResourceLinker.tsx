import { useState } from 'react'
import { Layers, Link2Off, Pencil, Plus } from 'lucide-react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { ResourceFormModal } from './ResourceFormModal'
import { useLinkResource } from '@/features/endpoints/queries/useLinkResource'
import { useUIStore } from '@/lib/store'
import type { Endpoint } from '@/types/endpoint'
import type { Resource } from '@/types/resource'

const CREATE_NEW = '__create_new__'

interface ResourceLinkerProps {
  endpoint: Endpoint
  resources: Resource[]
  canEdit: boolean
}

export function ResourceLinker({ endpoint, resources, canEdit }: ResourceLinkerProps) {
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showUnlinkAlert, setShowUnlinkAlert] = useState(false)
  const linkResource = useLinkResource(endpoint.project_id)
  const openResourceFieldManager = useUIStore((s) => s.openResourceFieldManager)

  const linkedResource = endpoint.resource_id
    ? (resources.find((r) => r.id === endpoint.resource_id) ?? null)
    : null

  function handleSelect(value: string) {
    if (value === CREATE_NEW) {
      setShowCreateModal(true)
      return
    }
    linkResource.mutate({ endpointId: endpoint.id, resourceId: value })
  }

  function handleUnlink() {
    setShowUnlinkAlert(false)
    linkResource.mutate({ endpointId: endpoint.id, resourceId: null })
  }

  function handleCreated(resource: Resource) {
    linkResource.mutate({ endpointId: endpoint.id, resourceId: resource.id })
  }

  return (
    <>
      {/* The linked Resource as one object with its own actions — sits in the Response header
          (2026-10-04 redesign; replaced a labelled block with a bare "Unlink" text button). */}
      {linkedResource ? (
        <span className="inline-flex items-center gap-1 h-7 min-w-0 max-w-full pl-2 pr-0.5 rounded-md bg-muted/60">
          <Layers size={12} className="shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="text-xs font-mono text-foreground truncate" title={linkedResource.name}>{linkedResource.name}</span>
          <button
            type="button"
            className="h-6 w-6 shrink-0 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted"
            onClick={() => openResourceFieldManager(linkedResource.id)}
            aria-label={`Edit ${linkedResource.name}`}
            title="Edit Resource"
          >
            <Pencil size={12} />
          </button>
          {canEdit && (
            <button
              type="button"
              className="h-6 w-6 shrink-0 flex items-center justify-center rounded-md text-muted-foreground hover:text-destructive hover:bg-muted disabled:opacity-50"
              onClick={() => setShowUnlinkAlert(true)}
              disabled={linkResource.isPending}
              aria-label={`Unlink ${linkedResource.name}`}
              title="Unlink"
            >
              <Link2Off size={12} />
            </button>
          )}
        </span>
      ) : !canEdit ? (
        <span className="text-xs text-muted-foreground">No Resource linked</span>
      ) : (
        <Select onValueChange={(value) => { if (typeof value === 'string') handleSelect(value) }} disabled={linkResource.isPending}>
          <SelectTrigger className="h-7 text-xs w-72 max-w-full" aria-label="Select or create resource">
            <SelectValue placeholder="Link a Resource…" />
          </SelectTrigger>
          <SelectContent>
            {resources.map((r) => (
              <SelectItem key={r.id} value={r.id} className="text-xs font-mono">
                {r.name}
              </SelectItem>
            ))}
            <SelectItem value={CREATE_NEW} className="text-xs text-muted-foreground gap-1.5">
              <Plus size={12} aria-hidden="true" />
              Create new…
            </SelectItem>
          </SelectContent>
        </Select>
      )}

      <ResourceFormModal
        projectId={endpoint.project_id}
        allResources={resources}
        open={showCreateModal}
        onOpenChange={setShowCreateModal}
        onSaved={handleCreated}
      />

      <AlertDialog open={showUnlinkAlert} onOpenChange={setShowUnlinkAlert}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-sm font-medium">Unlink resource?</AlertDialogTitle>
            <AlertDialogDescription className="text-xs">
              Drift detection will be disabled for this endpoint.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setShowUnlinkAlert(false)}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleUnlink}>Unlink</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
