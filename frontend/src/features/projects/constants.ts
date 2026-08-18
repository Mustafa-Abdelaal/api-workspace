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

export const ASSIGNABLE_ROLES: ProjectRole[] = ['backend', 'frontend', 'qa']
