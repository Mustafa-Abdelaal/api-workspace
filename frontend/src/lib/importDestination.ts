import type { Project } from '@/types/project'
import { canEditProject } from './permissions'

/** Only projects the viewer may edit — a viewer must not be offered a project the first write would refuse (403/404). */
export function editableProjects(projects: Project[]): Project[] {
  return projects.filter((p) => canEditProject(p))
}

/** The sidebar's selected project is preselected for an environment-only import only when it is editable;
 *  when the project list isn't in the cache yet, keep the selection — the sidebar loads that list first,
 *  so this is the rare case. */
export function preselectProject(selectedId: string | null, projects: Project[] | undefined): string {
  if (selectedId === null) return ''
  if (projects === undefined) return selectedId
  return projects.some((p) => p.id === selectedId && canEditProject(p)) ? selectedId : ''
}
