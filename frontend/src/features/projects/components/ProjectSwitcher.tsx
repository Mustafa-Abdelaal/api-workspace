import type { Ref } from 'react'
import { Check, ChevronDown, Plus } from 'lucide-react'
import { VerifiedBadge } from '@/components/VerifiedBadge'
import { OfficialBadge } from '@/components/OfficialBadge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { Project } from '@/types/project'
import { ProjectLetter } from './ProjectLetter'

interface ProjectSwitcherProps {
  /** The project the sidebar shows; none yet when the member has several and hasn't picked one. */
  current: Project | undefined
  /** Every project the member can open, view-only ones included. */
  projects: Project[]
  /** Same-name disambiguation hints (`lib/projectDisambiguation.ts`), keyed by project id. */
  hints: Map<string, string>
  onSelect: (id: string) => void
  onCreate: () => void
  createDisabled?: boolean
  triggerRef?: Ref<HTMLButtonElement>
}

/** The sidebar's project header: the current project's letter and name, opening the list of every project plus New project. */
export function ProjectSwitcher({ current, projects, hints, onSelect, onCreate, createDisabled, triggerRef }: ProjectSwitcherProps) {
  const currentHint = current ? hints.get(current.id) : undefined
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        ref={triggerRef}
        className="flex-1 min-w-0 h-7 px-1 flex items-center gap-1.5 rounded-sm text-left text-sm font-medium hover:bg-accent hover:text-accent-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={current ? `Switch project, current ${current.name}${currentHint ? ` (${currentHint})` : ''}${current.is_official ? ' (Official)' : ''}` : 'Switch project'}
        title={current ? (currentHint ? `${current.name} — ${currentHint}` : current.name) : 'Switch project'}
      >
        {current ? (
          <>
            <ProjectLetter project={current} />
            <span className="min-w-0 truncate">{current.name}</span>
            {current.is_verified && <VerifiedBadge title="Verified project — this is the canonical version" />}
            {current.is_official && <OfficialBadge />}
            {currentHint && <span className="min-w-0 max-w-[50%] truncate whitespace-nowrap font-normal text-muted-foreground" aria-hidden>{currentHint}</span>}
          </>
        ) : (
          <span className="min-w-0 truncate text-muted-foreground">Choose project</span>
        )}
        <ChevronDown size={12} className="shrink-0 text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 overflow-y-auto min-w-56">
        {projects.map((project) => {
          const hint = hints.get(project.id)
          const isCurrent = project.id === current?.id
          return (
            <DropdownMenuItem
              key={project.id}
              onClick={() => onSelect(project.id)}
              aria-label={hint ? `${project.name} (${hint})` : project.name}
              aria-current={isCurrent || undefined}
            >
              <ProjectLetter project={project} />
              <span className="min-w-0 truncate">{project.name}</span>
              {hint && <span className="min-w-0 truncate text-muted-foreground">{hint}</span>}
              {isCurrent && <Check size={12} className="ml-auto shrink-0" aria-hidden />}
            </DropdownMenuItem>
          )
        })}
        {projects.length > 0 && <DropdownMenuSeparator />}
        <DropdownMenuItem disabled={createDisabled} onClick={onCreate}>
          <Plus size={12} className="shrink-0" />
          New project
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
