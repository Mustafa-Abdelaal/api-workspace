import type { ProjectRole } from '@/types/project'

export const ROLE_LABELS: Record<ProjectRole, string> = {
  owner: 'Owner',
  backend: 'Backend',
  frontend: 'Frontend',
  qa: 'QA',
}

export const ROLE_COLORS: Record<ProjectRole, string> = {
  owner: 'text-yellow-500 dark:text-yellow-400',
  backend: 'text-blue-500 dark:text-blue-400',
  frontend: 'text-purple-500 dark:text-purple-400',
  qa: 'text-green-500 dark:text-green-400',
}

export const ASSIGNABLE_ROLES: ProjectRole[] = ['backend', 'frontend', 'qa']
