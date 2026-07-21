import { useState } from 'react'
import { Layers } from 'lucide-react'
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
import { Button } from '@/components/ui/button'
import { ResourceFormModal } from './ResourceFormModal'
import { useLinkResource } from '@/features/endpoints/queries/useLinkResource'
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
      <div className="flex flex-col gap-0.5">
        <div className="flex items-center gap-1.5">
          <Layers size={12} className="text-muted-foreground" />
          <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
            Response Resource
          </span>
        </div>
        <p className="text-[11px] text-muted-foreground/70">
          The shape your API returns — Postboy checks live responses against it automatically.
        </p>
      </div>

      {linkedResource ? (
        <div className="flex items-center gap-2">
          <span className="text-xs font-mono text-foreground">{linkedResource.name}</span>
          {canEdit && (
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-xs text-muted-foreground hover:text-destructive"
              onClick={() => setShowUnlinkAlert(true)}
              disabled={linkResource.isPending}
            >
              Unlink
            </Button>
          )}
        </div>
      ) : !canEdit ? (
        <span className="text-xs text-muted-foreground">Not set</span>
      ) : (
        <Select onValueChange={(value) => { if (typeof value === 'string') handleSelect(value) }} disabled={linkResource.isPending}>
          <SelectTrigger className="h-7 text-xs w-full" aria-label="Select or create resource">
            <SelectValue placeholder="Select or create resource…" />
          </SelectTrigger>
          <SelectContent>
            {resources.map((r) => (
              <SelectItem key={r.id} value={r.id} className="text-xs font-mono">
                {r.name}
              </SelectItem>
            ))}
            <SelectItem value={CREATE_NEW} className="text-xs text-muted-foreground">
              + Create new…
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
