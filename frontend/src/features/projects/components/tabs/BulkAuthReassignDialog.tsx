import { useEffect, useMemo, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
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
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Label } from '@/components/ui/label'
import { PostmanImportTree } from '@/components/workspace/PostmanImportTree'
import { toImportPlanFolders, toImportPlanEndpoints } from '@/lib/endpointAuthTree'
import { useFolderList } from '@/features/folders/queries/useFolderList'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useBulkUpdateEndpointAuth } from '@/features/endpoints/queries/useEndpointMutations'
import type { EndpointAuthType } from '@/types/endpoint'

interface BulkAuthReassignDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  projectId: string
}

// The two realistic bulk targets — setting many endpoints to the *same* literal
// bearer token/username/password in one shot is rarely correct (that's exactly the
// footgun centralizing auth under Project Settings + 'inherit' exists to avoid), so
// this tool deliberately doesn't offer a config-bearing auth type as a bulk target.
const TARGET_LABELS: Record<'inherit' | 'none', string> = {
  inherit: 'Inherit from Project',
  none: 'No Auth',
}

// Restates what each target actually does — the only place this dialog explains it, since
// the Auth tab's own copy (which says the same thing about "Inherit") sits behind the dialog,
// invisible once it's open (worse still once maximized).
const TARGET_HINTS: Record<'inherit' | 'none', string> = {
  inherit: 'Endpoints will send the login set on this tab (for now, the Default login, in every area).',
  none: 'Endpoints will send no Authorization header at all.',
}

// This mutates live auth config on every selected endpoint in one shot — for a handful of
// endpoints that's an easy-to-undo, low-stakes edit (just reopen the dialog), but for a large
// fraction of a real 100-300-endpoint project it's the kind of change worth a second look
// before it fires. 20 is small enough that the default "select all, deselect the login
// endpoint" flow on a typical small project still submits in one click (2026-09-15 design
// review, P1).
const CONFIRM_THRESHOLD = 20

/**
 * "Select endpoints, reassign their auth" — reuses the Postman-import picker
 * (tri-state folder tree, select-all-then-deselect) against the project's real
 * folders/endpoints via `endpointAuthTree.ts`'s adapter. Defaults to selecting every
 * endpoint and targeting 'inherit', matching the primary use case: centralize most
 * of a project's endpoints under Project Auth Config, keeping a couple (e.g. the
 * login endpoint itself) deselected.
 */
export function BulkAuthReassignDialog({ open, onOpenChange, projectId }: BulkAuthReassignDialogProps) {
  const { data: folders = [] } = useFolderList(projectId)
  const { data: endpoints = [] } = useEndpointList(projectId)
  const bulkUpdateAuth = useBulkUpdateEndpointAuth(projectId)

  const planFolders = useMemo(() => toImportPlanFolders(folders), [folders])
  const planEndpoints = useMemo(() => toImportPlanEndpoints(endpoints), [endpoints])

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set(endpoints.map((e) => e.id)))
  const [target, setTarget] = useState<'inherit' | 'none'>('inherit')
  const [confirmOpen, setConfirmOpen] = useState(false)

  // Reseed selection to "everything" once per dialog open — matches the import
  // picker's own default (select all, then deselect a couple). Waits for the
  // endpoint list to actually have data before seeding (it's `[]` for an instant
  // while `useEndpointList` is still loading), then seeds exactly once so an
  // unrelated refetch afterwards doesn't clobber the user's in-progress
  // deselections.
  const [hasSeeded, setHasSeeded] = useState(false)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot seed on dialog open (or once endpoints finish loading), guarded by hasSeeded: no cascading-render risk
    if (!open) { setHasSeeded(false); return }
    if (!hasSeeded && endpoints.length > 0) {
      setSelectedIds(new Set(endpoints.map((e) => e.id)))
      setHasSeeded(true)
    }
  }, [open, endpoints, hasSeeded])

  function performUpdate() {
    if (selectedIds.size === 0) return
    const authType: EndpointAuthType = target
    bulkUpdateAuth.mutate(
      { endpointIds: [...selectedIds], authType, authConfig: null },
      { onSuccess: () => onOpenChange(false) },
    )
  }

  function handleSubmitClick() {
    if (selectedIds.size === 0) return
    if (selectedIds.size > CONFIRM_THRESHOLD) { setConfirmOpen(true); return }
    performUpdate()
  }

  function handleConfirm() {
    setConfirmOpen(false)
    performUpdate()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* `inert` while the confirm below is open: Base UI's Dialog backdrop only ever dims
          the *page* behind the first dialog it opens for — a second (nested) dialog stacks
          its own card on top but does not re-cover or block the first dialog's still-mounted
          content underneath, so without this, a real click still lands on this dialog's own
          Cancel/Update buttons (and its still-live Select/search/tree) right through the
          confirmation (found via a real, non-programmatic click during the 2026-09-15 polish
          pass — this app's own `Checkbox`/`Select` hidden-input suppression already
          establishes `inert` as the fix for exactly this "block interaction with what's
          visually covered" class of bug). */}
      <DialogContent
        className="sm:max-w-md max-h-[85vh] overflow-y-auto overflow-x-hidden"
        resizable
        maximizable
        inert={confirmOpen}
      >
        <DialogHeader>
          <DialogTitle>Reassign Endpoint Auth</DialogTitle>
        </DialogHeader>

        {/* `min-w-0` is load-bearing: this is a grid item of DialogContent, whose default
            "automatic minimum size" is its content's min-content width — without it, a long
            endpoint URL deep in the tree (nothing here wraps) refuses to shrink and forces
            the whole dialog into a horizontal scroll (visible once DialogContent itself
            became a scroll container above; found testing against a 5-level-deep, long-URL
            fixture project, 2026-09-15). */}
        <div className="flex flex-col gap-3 min-w-0">
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Set selected endpoints to</Label>
            <Select value={target} onValueChange={(v) => setTarget(v as 'inherit' | 'none')}>
              <SelectTrigger className="h-8 text-xs w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {(Object.entries(TARGET_LABELS) as ['inherit' | 'none', string][]).map(([value, label]) => (
                  <SelectItem key={value} value={value} className="text-xs">{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[11px] text-muted-foreground">{TARGET_HINTS[target]}</p>
          </div>

          <PostmanImportTree
            folders={planFolders}
            endpoints={planEndpoints}
            selectedIds={selectedIds}
            onChange={setSelectedIds}
          />
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            className="h-8 text-xs"
            onClick={handleSubmitClick}
            disabled={selectedIds.size === 0 || bulkUpdateAuth.isPending}
          >
            {bulkUpdateAuth.isPending
              ? 'Updating…'
              : `Update ${selectedIds.size} endpoint${selectedIds.size === 1 ? '' : 's'}`}
          </Button>
        </DialogFooter>
      </DialogContent>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Update {selectedIds.size} endpoints?</AlertDialogTitle>
            <AlertDialogDescription>
              This sets auth to &ldquo;{TARGET_LABELS[target]}&rdquo; on {selectedIds.size} endpoints right away —
              there&rsquo;s no bulk undo, though each endpoint can still be changed back individually.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setConfirmOpen(false)}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirm}>
              Update {selectedIds.size} endpoints
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  )
}
