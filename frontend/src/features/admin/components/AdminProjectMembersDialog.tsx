import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { useAdminProjectMembers } from '@/hooks/useAdminProjectMembers'
import { ROLE_COLORS, ROLE_LABELS } from '@/features/projects/constants'
import type { ProjectRole } from '@/types/project'

interface AdminProjectMembersDialogProps {
  projectId: string | null
  projectName: string
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function AdminProjectMembersDialog({
  projectId,
  projectName,
  open,
  onOpenChange,
}: AdminProjectMembersDialogProps) {
  const { data: members, isLoading } = useAdminProjectMembers(projectId)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Members — {projectName}</DialogTitle>
        </DialogHeader>
        {isLoading ? (
          <p className="text-xs text-muted-foreground py-4">Loading…</p>
        ) : !members || members.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4">No members.</p>
        ) : (
          <div className="divide-y divide-border max-h-80 overflow-y-auto">
            {members.map((member) => (
              <div key={member.id} className="flex items-center gap-3 py-2">
                <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-medium bg-muted shrink-0">
                  {member.user.name.charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium truncate">{member.user.name}</p>
                  <p className="text-[11px] text-muted-foreground truncate">{member.user.email}</p>
                </div>
                <span className={`text-xs font-medium shrink-0 ${ROLE_COLORS[member.role as ProjectRole]}`}>
                  {ROLE_LABELS[member.role as ProjectRole] ?? member.role}
                </span>
              </div>
            ))}
          </div>
        )}
        <DialogFooter showCloseButton />
      </DialogContent>
    </Dialog>
  )
}
