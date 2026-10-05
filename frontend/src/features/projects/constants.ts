import type { ProjectRole } from '@/types/project'

export const ROLE_LABELS: Record<ProjectRole, string> = {
  owner: 'Owner',
  backend: 'Backend',
  frontend: 'Frontend',
  qa: 'QA',
}

export const ROLE_COLORS: Record<ProjectRole, string> = {
  owner: 'text-yellow-700 dark:text-yellow-400',
  backend: 'text-blue-700 dark:text-blue-400',
  frontend: 'text-purple-700 dark:text-purple-400',
  qa: 'text-green-700 dark:text-green-400',
}

/** Avatar initials sit on the `bg-muted` tint, where the `-700` label steps fall below 4.5:1
 * in Wanderer (2026-10-05 UX audit UX-settings-members-prose), so light mode goes one step darker. */
export const ROLE_AVATAR_COLORS: Record<ProjectRole, string> = {
  owner: 'text-yellow-800 dark:text-yellow-400',
  backend: 'text-blue-800 dark:text-blue-400',
  frontend: 'text-purple-800 dark:text-purple-400',
  qa: 'text-green-800 dark:text-green-400',
}

/** One line per role for the Members tab — defaults per ADR 025 (`edit_override ?? role default`). */
export const ROLE_DESCRIPTIONS: Record<ProjectRole, string> = {
  owner: 'manages members and always edits.',
  backend: 'edits endpoints, contracts and variables by default.',
  frontend: 'views everything, sends requests and runs workflows; read-only by default.',
  qa: 'views everything, sends requests and runs workflows; read-only by default.',
}

export const ASSIGNABLE_ROLES: ProjectRole[] = ['backend', 'frontend', 'qa']
