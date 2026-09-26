import type { Project } from '@/types/project'

/** Whether the viewer may edit a project's endpoints/folders/contracts/environments/
 *  variables/auth/headers. Reads the server's effective right (`my_can_edit` — the
 *  role default, or the owner's per-member override, ADR 025), so the frontend never
 *  re-derives it from the role. */
export function canEditProject(project: Pick<Project, 'my_can_edit'> | null | undefined): boolean {
  return project?.my_can_edit ?? false
}
