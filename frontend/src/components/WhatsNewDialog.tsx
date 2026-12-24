import { useId } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Megaphone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useUIStore, type ProjectSettingsSubTab } from '@/lib/store'
import { WHATS_NEW, type WhatsNewEntry } from '@/lib/whatsNew'
import type { Project } from '@/types/project'

interface WhatsNewDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** The dated list of shipped features. A child of DialogContent, so the project list (which
 *  Show me needs for the two rows that open a project) is fetched only while the dialog is open. */
function WhatsNewList({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const baseId = useId()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { data: projects, isPending, isError } = useProjectList()
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const setSelectedProject = useUIStore((s) => s.setSelectedProject)
  const openTab = useUIStore((s) => s.openTab)
  const setProjectSettingsSubTab = useUIStore((s) => s.setProjectSettingsSubTab)

  // Every Show me closes the list and lands on the workspace. A navigation is only asked for
  // from another page (Profile, Admin): on the workspace itself it would remount the page.
  function toWorkspace() {
    onOpenChange(false)
    if (pathname !== '/workspace') navigate('/workspace')
  }

  function openProject(project: Project, subTab?: ProjectSettingsSubTab) {
    setSelectedProject(project.id)
    openTab({ type: 'project', id: project.id, endpointId: '', projectId: project.id, label: project.name })
    if (subTab) setProjectSettingsSubTab(project.id, subTab)
  }

  function show(entry: WhatsNewEntry) {
    if (entry.action === 'place') {
      toWorkspace()
      toast.info(entry.place)
      return
    }
    if (!projects && isError) {
      toWorkspace()
      toast.info("Couldn't load projects")
      return
    }
    const list = projects ?? []
    if (entry.action === 'integrations') {
      // Integrations belong to a project: the selected one, else the first one that isn't Postboy's own.
      const project = list.find((p) => p.id === selectedProjectId && !p.is_official) ?? list.find((p) => !p.is_official) ?? list[0]
      toWorkspace()
      if (!project) toast.info('No project yet')
      else openProject(project, 'integrations')
      return
    }
    const official = list.find((p) => p.is_official)
    toWorkspace()
    if (official) openProject(official)
    else toast.info('Project switcher')
  }

  return (
    <div className="max-h-[60vh] overflow-y-auto">
      <ul className="text-xs">
        {WHATS_NEW.map((entry) => {
          const descriptionId = `${baseId}-${entry.id}`
          return (
            <li
              key={entry.id}
              className="flex items-center gap-2 border-b border-border/40 py-1.5 last:border-0"
              title={entry.tooltip}>
              <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{entry.date}</span>
              <span className="min-w-0 flex-1 text-foreground">{entry.title}</span>
              {/* The row's title only reaches mouse users; the same text is repeated here for
                  keyboard and screen-reader users, pointed at by the button's aria-describedby. */}
              <span id={descriptionId} className="sr-only">{entry.tooltip}</span>
              <Button
                type="button"
                variant="outline"
                size="xs"
                aria-label={`Show me: ${entry.title}`}
                aria-describedby={descriptionId}
                disabled={entry.action !== 'place' && isPending}
                onClick={() => show(entry)}>
                Show me
              </Button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** What's new: shipped features from the account menu, newest first, each with Show me. */
export function WhatsNewDialog({ open, onOpenChange }: WhatsNewDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-sm font-semibold">
            <Megaphone size={14} className="text-muted-foreground" />
            What's new
          </DialogTitle>
        </DialogHeader>
        <WhatsNewList onOpenChange={onOpenChange} />
      </DialogContent>
    </Dialog>
  )
}
