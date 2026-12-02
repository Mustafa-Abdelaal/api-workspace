import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore, setChosenNoEnvironment } from '@/lib/store'
import { mockUser } from '@/test/handlers'
import { playEffect } from '@/lib/sakuga'
import type { Environment } from '@/types/variable'
import { TopBar } from './TopBar'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

const API = 'http://localhost:8000/api'

function makeEnv(id: string, name: string): Environment {
  return { id, project_id: 'proj-1', name, is_active: false, is_local: false, expires_at: null, created_at: '', updated_at: '' }
}

function callsFor(kind: string) {
  return vi.mocked(playEffect).mock.calls.filter((call) => call[1] === kind)
}

async function pickEnvironment(user: ReturnType<typeof userEvent.setup>, name: string | RegExp) {
  await user.click(screen.getByRole('combobox', { name: 'Active environment' }))
  await user.click(await screen.findByRole('option', { name }))
}

describe('TopBar anime effects', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'test-token', user: mockUser })
    vi.mocked(playEffect).mockClear()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Staging'), makeEnv('env-2', 'Production'), makeEnv('env-3', 'pre-prod')] }),
      ),
      http.post(`${API}/environments/:id/activate`, () => HttpResponse.json({ data: makeEnv('env-1', 'Staging') })),
      http.post(`${API}/projects/proj-1/environments/deselect`, () => HttpResponse.json({ data: [] })),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: null })
    setChosenNoEnvironment('proj-1', true)
  })

  describe('menu-toggle', () => {
    it('plays on the account button when the menu opens, with the open menu to sweep', async () => {
      const user = userEvent.setup()
      renderWithProviders(<TopBar />)
      const trigger = screen.getByRole('button', { name: 'Account menu' })
      await user.click(trigger)
      await waitFor(() => expect(callsFor('menu-toggle')).toHaveLength(1))
      const [target, , options] = callsFor('menu-toggle')[0]
      expect(target).toBe(trigger)
      expect(options?.open).toBe(true)
      expect(options?.menu).toBe(await screen.findByRole('menu'))
    })

    it('plays again, closing, when the menu is dismissed', async () => {
      const user = userEvent.setup()
      renderWithProviders(<TopBar />)
      await user.click(screen.getByRole('button', { name: 'Account menu' }))
      await waitFor(() => expect(callsFor('menu-toggle')).toHaveLength(1))
      await user.keyboard('{Escape}')
      await waitFor(() => expect(callsFor('menu-toggle')).toHaveLength(2))
      expect(callsFor('menu-toggle')[1][2]?.open).toBe(false)
    })

    it('plays for the environment picker too, on its own button', async () => {
      const user = userEvent.setup()
      renderWithProviders(<TopBar />)
      const picker = screen.getByRole('combobox', { name: 'Active environment' })
      await user.click(picker)
      await waitFor(() => expect(callsFor('menu-toggle')).toHaveLength(1))
      expect(callsFor('menu-toggle')[0][0]).toBe(picker)
      expect(callsFor('menu-toggle')[0][2]?.open).toBe(true)
    })

    it('stays quiet on the close that follows choosing an environment, and plays for a plain dismiss', async () => {
      const user = userEvent.setup()
      renderWithProviders(<TopBar />)
      await pickEnvironment(user, 'Staging')
      await waitFor(() => expect(callsFor('env-switch')).toHaveLength(1))
      expect(callsFor('menu-toggle').map((call) => call[2]?.open)).toEqual([true])

      await user.click(screen.getByRole('combobox', { name: 'Active environment' }))
      await waitFor(() => expect(callsFor('menu-toggle')).toHaveLength(2))
      await user.keyboard('{Escape}')
      await waitFor(() => expect(callsFor('menu-toggle')).toHaveLength(3))
      expect(callsFor('menu-toggle')[2][2]?.open).toBe(false)
    })
  })

  describe('env-switch', () => {
    it('plays on the picker with the environment colour, its name and the top bar, without prod', async () => {
      const user = userEvent.setup()
      renderWithProviders(<TopBar />)
      await pickEnvironment(user, 'Staging')
      await waitFor(() => expect(callsFor('env-switch')).toHaveLength(1))
      const [target, , options] = callsFor('env-switch')[0]
      expect(target).toBe(screen.getByRole('combobox', { name: 'Active environment' }))
      expect(options).toEqual({ colour: '#4ade80', name: 'Staging', prod: false, bar: screen.getByRole('banner'), shake: undefined })
    })

    it('passes prod: true for a production-like environment, in the danger colour', async () => {
      const user = userEvent.setup()
      renderWithProviders(<TopBar />)
      // The list tags a production-like name with PROD, so the option's name carries it.
      await pickEnvironment(user, /^Production/)
      await waitFor(() => expect(callsFor('env-switch')).toHaveLength(1))
      expect(callsFor('env-switch')[0][2]).toMatchObject({ colour: '#ef4444', name: 'Production', prod: true })
    })

    it('shakes the top bar itself, and only for a production-like environment', async () => {
      const user = userEvent.setup()
      renderWithProviders(<TopBar />)
      await pickEnvironment(user, /^Production/)
      await waitFor(() => expect(callsFor('env-switch')).toHaveLength(1))
      expect(callsFor('env-switch')[0][2]?.shake).toBe(screen.getByRole('banner'))
      await pickEnvironment(user, 'Staging')
      await waitFor(() => expect(callsFor('env-switch')).toHaveLength(2))
      expect(callsFor('env-switch')[1][2]?.shake).toBeUndefined()
    })

    it('plays once for a pick from the picker (the watcher is the only caller)', async () => {
      const user = userEvent.setup()
      renderWithProviders(<TopBar />)
      await pickEnvironment(user, 'Staging')
      await waitFor(() => expect(callsFor('env-switch')).toHaveLength(1))
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 100)) })
      expect(callsFor('env-switch')).toHaveLength(1)
    })

    it('plays when another path changes the active environment (Search everywhere, the Variables panel)', async () => {
      renderWithProviders(<TopBar />)
      await waitFor(() => expect(screen.getByRole('combobox', { name: 'Active environment' })).toBeInTheDocument())
      await waitFor(() => expect(useUIStore.getState().selectedProjectId).toBe('proj-1'))
      act(() => useUIStore.getState().setActiveEnvironment('env-2'))
      await waitFor(() => expect(callsFor('env-switch')).toHaveLength(1))
      expect(callsFor('env-switch')[0][2]).toMatchObject({ name: 'Production', prod: true })
      expect(callsFor('env-switch')[0][0]).toBe(screen.getByRole('combobox', { name: 'Active environment' }))
    })

    it('waits for the environment list when the project changed with the switch', async () => {
      renderWithProviders(<TopBar />)
      await waitFor(() => expect(screen.getByRole('combobox', { name: 'Active environment' })).toBeInTheDocument())
      act(() => {
        useUIStore.getState().setSelectedProject('proj-1')
        useUIStore.getState().setActiveEnvironment('env-1')
      })
      await waitFor(() => expect(callsFor('env-switch')).toHaveLength(1))
      expect(callsFor('env-switch')[0][2]).toMatchObject({ name: 'Staging' })
    })

    it('stays quiet for the first load, a remount with an environment already active, and a first-run pick', async () => {
      useUIStore.setState({ activeEnvironmentId: 'env-1' })
      const { unmount } = renderWithProviders(<TopBar />)
      await waitFor(() => expect(screen.getByRole('combobox', { name: 'Active environment' })).toHaveTextContent('Staging'))
      unmount()
      renderWithProviders(<TopBar />)
      await waitFor(() => expect(screen.getByRole('combobox', { name: 'Active environment' })).toHaveTextContent('Staging'))
      expect(callsFor('env-switch')).toHaveLength(0)
    })

    it('stays quiet when the environment is adopted on the first visit to a project', async () => {
      setChosenNoEnvironment('proj-1', false)
      useUIStore.setState({ activeEnvironmentId: null })
      renderWithProviders(<TopBar />)
      await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBe('env-1'))
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 100)) })
      expect(callsFor('env-switch')).toHaveLength(0)
    })

    it('always plays on arriving at Production, even when it is a quick switch back (Production, Staging, Production)', async () => {
      const user = userEvent.setup()
      useUIStore.setState({ activeEnvironmentId: 'env-2' })
      renderWithProviders(<TopBar />)
      await waitFor(() => expect(screen.getByRole('combobox', { name: 'Active environment' })).toHaveTextContent('Production'))
      await pickEnvironment(user, 'Staging')
      await waitFor(() => expect(callsFor('env-switch')).toHaveLength(1))
      await pickEnvironment(user, /^Production/)
      await waitFor(() => expect(callsFor('env-switch')).toHaveLength(2))
      expect(callsFor('env-switch')[1][2]).toMatchObject({ name: 'Production', prod: true, colour: '#ef4444' })
      expect(callsFor('env-switch')[1][2]?.shake).toBe(screen.getByRole('banner'))
    })

    it('stays quiet when the server rejects the pick and it is undone', async () => {
      const user = userEvent.setup()
      server.use(http.post(`${API}/environments/env-2/activate`, () => HttpResponse.json({ message: 'no' }, { status: 403 })))
      useUIStore.setState({ activeEnvironmentId: 'env-1' })
      renderWithProviders(<TopBar />)
      await waitFor(() => expect(screen.getByRole('combobox', { name: 'Active environment' })).toHaveTextContent('Staging'))
      await pickEnvironment(user, /^Production/)
      await waitFor(() => expect(callsFor('env-switch')).toHaveLength(1))
      await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBe('env-1'))
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 100)) })
      expect(callsFor('env-switch')).toHaveLength(1)
    })

    it('does not treat pre-prod as production', async () => {
      const user = userEvent.setup()
      renderWithProviders(<TopBar />)
      await pickEnvironment(user, 'pre-prod')
      await waitFor(() => expect(callsFor('env-switch')).toHaveLength(1))
      expect(callsFor('env-switch')[0][2]).toMatchObject({ name: 'pre-prod', prod: false })
    })

    it('plays nothing when No Environment is chosen', async () => {
      const user = userEvent.setup()
      useUIStore.setState({ activeEnvironmentId: 'env-1' })
      renderWithProviders(<TopBar />)
      await waitFor(() => expect(screen.getByRole('combobox', { name: 'Active environment' })).toHaveTextContent('Staging'))
      await pickEnvironment(user, 'No Environment')
      await waitFor(() => expect(callsFor('menu-toggle').length).toBeGreaterThan(0))
      expect(callsFor('env-switch')).toHaveLength(0)
    })
  })

  describe('sign-out', () => {
    it('plays from the account button and still logs out', async () => {
      const user = userEvent.setup()
      renderWithProviders(<TopBar />)
      const trigger = screen.getByRole('button', { name: 'Account menu' })
      await user.click(trigger)
      await user.click(await screen.findByRole('menuitem', { name: 'Log out' }))
      await waitFor(() => expect(useAuthStore.getState().token).toBeNull())
      expect(callsFor('sign-out')).toHaveLength(1)
      expect(callsFor('sign-out')[0][0]).toBe(trigger)
    })

    it('plays nothing while the unsaved-changes question is open, and once when the user discards', async () => {
      const user = userEvent.setup()
      useUIStore.setState({
        openTabs: [{ type: 'scenario', id: 'suite-1', endpointId: '', projectId: 'proj-1' }],
        saveStatus: { 'suite-1': 'unsaved' },
      })
      renderWithProviders(<TopBar />)
      await user.click(screen.getByRole('button', { name: 'Account menu' }))
      await user.click(await screen.findByRole('menuitem', { name: 'Log out' }))
      await user.click(await screen.findByRole('button', { name: 'Cancel' }))
      expect(callsFor('sign-out')).toHaveLength(0)
      expect(useAuthStore.getState().token).toBe('test-token')

      await user.click(screen.getByRole('button', { name: 'Account menu' }))
      await user.click(await screen.findByRole('menuitem', { name: 'Log out' }))
      await user.click(await screen.findByRole('button', { name: 'Discard and log out' }))
      await waitFor(() => expect(useAuthStore.getState().token).toBeNull())
      expect(callsFor('sign-out')).toHaveLength(1)
    })
  })
})
