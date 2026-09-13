import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { VerifiedBadge } from '@/components/VerifiedBadge'
import { ROLE_COLORS, ROLE_LABELS } from '@/features/projects/constants'
import type { AdminProjectMembership } from '@/types/auth'
import type { ProjectRole } from '@/types/project'

interface AdminUserProjectsDialogProps {
  userName: string
  projects: AdminProjectMembership[]
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function AdminUserProjectsDialog({
  userName,
  projects,
  open,
  onOpenChange,
}: AdminUserProjectsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Projects — {userName}</DialogTitle>
        </DialogHeader>
        {projects.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4">No projects.</p>
        ) : (
          <div className="divide-y divide-border max-h-80 overflow-y-auto">
            {projects.map((project) => (
              <div key={project.id} className="flex items-center gap-2 py-2">
                <span className="flex-1 min-w-0 truncate text-xs font-medium">{project.name}</span>
                {project.is_verified && <VerifiedBadge />}
                <span className={`text-xs font-medium shrink-0 ${ROLE_COLORS[project.role as ProjectRole]}`}>
                  {ROLE_LABELS[project.role as ProjectRole] ?? project.role}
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
