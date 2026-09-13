import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AdminUserProjectsDialog } from './AdminUserProjectsDialog'
import type { AdminProjectMembership } from '@/types/auth'

const projects: AdminProjectMembership[] = [
  { id: 'p1', name: 'Verified Project', role: 'owner', is_verified: true },
  { id: 'p2', name: 'Unverified Project', role: 'qa', is_verified: false },
]

describe('AdminUserProjectsDialog', () => {
  it('renders each project with its role', () => {
    render(
      <AdminUserProjectsDialog
        userName="Alice"
        projects={projects}
        open={true}
        onOpenChange={vi.fn()}
      />,
    )
    expect(screen.getByText('Projects — Alice')).toBeInTheDocument()
    expect(screen.getByText('Verified Project')).toBeInTheDocument()
    expect(screen.getByText('Owner')).toBeInTheDocument()
    expect(screen.getByText('Unverified Project')).toBeInTheDocument()
    expect(screen.getByText('QA')).toBeInTheDocument()
  })

  it('shows a verified badge only for verified projects', () => {
    render(
      <AdminUserProjectsDialog
        userName="Alice"
        projects={projects}
        open={true}
        onOpenChange={vi.fn()}
      />,
    )
    expect(screen.getByTitle('Verified project')).toBeInTheDocument()
    expect(screen.getAllByTitle('Verified project')).toHaveLength(1)
  })

  it('shows an empty state when the user has no projects', () => {
    render(
      <AdminUserProjectsDialog userName="Alice" projects={[]} open={true} onOpenChange={vi.fn()} />,
    )
    expect(screen.getByText('No projects.')).toBeInTheDocument()
  })
})
