import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore } from '@/lib/store'
import { mockUser, mockProjects } from '@/test/handlers'
import { playEffect } from '@/lib/sakuga'
import { ProjectNavItem } from './ProjectNavItem'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

const project = mockProjects[0]
const API = 'http://localhost:8000/api'

function calls(kind: string) {
  return vi.mocked(playEffect).mock.calls.filter((call) => call[1] === kind)
}

async function typeNewName(name: string) {
  const user = userEvent.setup()
  renderWithProviders(<ProjectNavItem project={project} projects={[project]} hints={new Map()} onSelect={vi.fn()} onCreate={vi.fn()} onDeleted={vi.fn()} />)
  await user.click(screen.getByRole('button', { name: `More actions for ${project.name}` }))
  await user.click(await screen.findByRole('menuitem', { name: 'Rename' }))
  const input = screen.getByRole('textbox', { name: 'Project name' })
  await user.clear(input)
  await user.type(input, `${name}{Enter}`)
  return input
}

describe('ProjectNavItem anime effects', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
    vi.mocked(playEffect).mockClear()
  })

  it('rename plays on the input once the server has saved the new name', async () => {
    let requested = false
    let release: () => void = () => undefined
    server.use(
      http.patch(`${API}/projects/${project.id}`, async ({ request }) => {
        requested = true
        await new Promise<void>((resolve) => { release = resolve })
        const body = (await request.json()) as { name: string }
        return HttpResponse.json({ data: { ...project, name: body.name } })
      }),
    )
    const input = await typeNewName('Renamed Project')
    // The request is still out: nothing plays before the answer.
    await waitFor(() => expect(requested).toBe(true))
    expect(calls('rename')).toHaveLength(0)
    release()
    await waitFor(() => expect(calls('rename')).toHaveLength(1))
    expect(calls('rename')[0][0]).toBe(input)
  })

  it('a failed rename plays nothing', async () => {
    server.use(http.patch(`${API}/projects/${project.id}`, () => HttpResponse.json({ message: 'no' }, { status: 500 })))
    await typeNewName('Renamed Project')
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Project name' })).not.toBeInTheDocument())
    expect(calls('rename')).toHaveLength(0)
  })

  it('an unchanged name plays nothing', async () => {
    await typeNewName(project.name)
    expect(calls('rename')).toHaveLength(0)
  })
})
