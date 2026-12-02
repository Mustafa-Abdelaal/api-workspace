import { cn } from '@/lib/utils'
import { projectLetter, projectLetterColor } from '@/lib/projectLetter'

interface ProjectLetterProps {
  project: { id: string; name: string }
  className?: string
}

/** The project's coloured letter square (sidebar switcher, its list, and tabs from another project). Decorative: the name is always said next to it. */
export function ProjectLetter({ project, className }: ProjectLetterProps) {
  return (
    <span
      data-testid="project-letter"
      className={cn(
        'shrink-0 w-4 h-4 rounded-sm flex items-center justify-center text-[10px] font-bold text-white select-none',
        projectLetterColor(project.id),
        className,
      )}
      aria-hidden
    >
      {projectLetter(project.name)}
    </span>
  )
}
