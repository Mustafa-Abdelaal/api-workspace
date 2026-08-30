import type { ProjectRole } from '@/types/project'

/** Project roles that can edit a project's endpoints/DTOs/resources/variables/auth/
 *  headers — `owner` and `backend` today. Single source of truth for the "can edit"
 *  check that was previously copy-pasted as an identical `const CAN_EDIT` in 5
 *  separate files with nothing keeping them in sync (2026-08-24 launch-readiness
 *  audit — flagged as a drift risk even independent of the bigger RBAC gap: `qa`
 *  can never edit in any project today, a hardcoded two-role list rather than
 *  configurable per-project/per-user data). */
export const EDITOR_PROJECT_ROLES: ProjectRole[] = ['owner', 'backend']

export function canEditProject(role: ProjectRole | null | undefined): boolean {
  return role != null && EDITOR_PROJECT_ROLES.includes(role)
}
