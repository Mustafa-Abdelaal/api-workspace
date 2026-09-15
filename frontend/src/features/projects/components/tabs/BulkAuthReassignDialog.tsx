import { useEffect, useMemo, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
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
  inherit: 'Endpoints will follow this project’s Default Auth Type and Token, set on this tab.',
  none: 'Endpoints will send no Authorization header at all.',
}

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

  function handleSubmit() {
    if (selectedIds.size === 0) return
    const authType: EndpointAuthType = target
    bulkUpdateAuth.mutate(
      { endpointIds: [...selectedIds], authType, authConfig: null },
      { onSuccess: () => onOpenChange(false) },
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[85vh] overflow-y-auto" resizable maximizable>
        <DialogHeader>
          <DialogTitle>Reassign Endpoint Auth</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-3">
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
            onClick={handleSubmit}
            disabled={selectedIds.size === 0 || bulkUpdateAuth.isPending}
          >
            {bulkUpdateAuth.isPending
              ? 'Updating…'
              : `Update ${selectedIds.size} endpoint${selectedIds.size === 1 ? '' : 's'}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
