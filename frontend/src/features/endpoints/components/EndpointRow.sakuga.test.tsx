import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { useEndpointSelection } from '@/lib/endpointSelectionStore'
import { mockEndpoints, mockUser } from '@/test/handlers'
import { playEffect } from '@/lib/sakuga'
import { EndpointRow } from './EndpointRow'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

const API = 'http://localhost:8000/api'
const endpoint = mockEndpoints[0]

function calls(kind: string) {
  return vi.mocked(playEffect).mock.calls.filter((call) => call[1] === kind)
}

function renderRow(onOpen = vi.fn()) {
  return renderWithProviders(
    <EndpointRow endpoint={endpoint} isActive canEdit onOpen={onOpen} onEdit={vi.fn()} onDeleted={vi.fn()} />,
  )
}

function row(): HTMLElement {
  return screen.getByTestId('endpoint-row')
}

describe('EndpointRow anime effects', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ openTabs: [], activeTabId: null, favoriteEndpoints: [] })
    useEndpointSelection.setState({ ids: [], anchorId: null })
    vi.mocked(playEffect).mockClear()
  })

  it('endpoint-select plays on the row when it is clicked', async () => {
    const user = userEvent.setup()
    const onOpen = vi.fn()
    renderRow(onOpen)
    await user.click(screen.getByRole('button', { name: /^Open GET/ }))
    expect(calls('endpoint-select')).toHaveLength(1)
    expect(calls('endpoint-select')[0][0]).toBe(row())
    expect(onOpen).toHaveBeenCalledOnce()
  })

  it('tree-hover plays on the row for a mouse entering it, never for a touch or a held button', () => {
    renderRow()
    fireEvent.pointerEnter(row(), { pointerType: 'mouse', buttons: 0 })
    expect(calls('tree-hover')).toHaveLength(1)
    expect(calls('tree-hover')[0][0]).toBe(row())
    fireEvent.pointerEnter(row(), { pointerType: 'touch', buttons: 0 })
    fireEvent.pointerEnter(row(), { pointerType: 'mouse', buttons: 1 })
    expect(calls('tree-hover')).toHaveLength(1)
  })

  it('asks for a tree-hover on every one of 20 row entries (the sound is never rate limited)', () => {
    renderRow()
    for (let i = 0; i < 20; i++) fireEvent.pointerEnter(row(), { pointerType: 'mouse', buttons: 0 })
    expect(calls('tree-hover')).toHaveLength(20)
  })

  it('delete plays on the row once the delete went through, while the row is still on screen', async () => {
    const user = userEvent.setup()
    const connected: boolean[] = []
    vi.mocked(playEffect).mockImplementation((target, kind) => {
      if (kind === 'delete') connected.push(target instanceof Element && target.isConnected)
      return Promise.resolve()
    })
    renderRow()
    await user.click(screen.getByRole('button', { name: `Delete ${endpoint.path}` }))
    expect(calls('delete')).toHaveLength(0)
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /^delete$/i }))
    await waitFor(() => expect(calls('delete')).toHaveLength(1))
    expect(calls('delete')[0][0]).toBe(row())
    expect(connected).toEqual([true])
    vi.mocked(playEffect).mockImplementation(() => Promise.resolve())
  })

  it('a failed delete plays nothing', async () => {
    const user = userEvent.setup()
    server.use(http.delete(`${API}/endpoints/:id`, () => HttpResponse.json({ message: 'no' }, { status: 500 })))
    renderRow()
    await user.click(screen.getByRole('button', { name: `Delete ${endpoint.path}` }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /^delete$/i }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(calls('delete')).toHaveLength(0)
  })

  it('the Undo on the delete toast plays undo on the pressed button', async () => {
    const user = userEvent.setup()
    const toastSuccessSpy = vi.spyOn(toast, 'success')
    server.use(http.post(`${API}/projects/${endpoint.project_id}/endpoints`, () => HttpResponse.json({ data: endpoint }, { status: 201 })))
    renderRow()
    await user.click(screen.getByRole('button', { name: `Delete ${endpoint.path}` }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /^delete$/i }))
    await waitFor(() => expect(toastSuccessSpy).toHaveBeenCalled())
    const [, options] = toastSuccessSpy.mock.calls[0] as Parameters<typeof toast.success>
    const pressed = document.createElement('button')
    ;(options?.action as unknown as { onClick: (e: unknown) => void }).onClick({ currentTarget: pressed })
    expect(calls('undo')).toHaveLength(1)
    expect(calls('undo')[0][0]).toBe(pressed)
    toastSuccessSpy.mockRestore()
  })

  it('the Undo on the move toast plays undo too', async () => {
    const user = userEvent.setup()
    const toastSuccessSpy = vi.spyOn(toast, 'success')
    server.use(http.patch(`${API}/endpoints/${endpoint.id}`, () => HttpResponse.json({ data: endpoint })))
    renderRow()
    await user.click(screen.getByRole('button', { name: `Move ${endpoint.path}` }))
    await user.click(await screen.findByRole('option', { name: 'Users' }))
    await waitFor(() => expect(toastSuccessSpy).toHaveBeenCalled())
    const [, options] = toastSuccessSpy.mock.calls[0] as Parameters<typeof toast.success>
    const pressed = document.createElement('button')
    ;(options?.action as unknown as { onClick: (e: unknown) => void }).onClick({ currentTarget: pressed })
    expect(calls('undo')).toHaveLength(1)
    expect(calls('undo')[0][0]).toBe(pressed)
    toastSuccessSpy.mockRestore()
  })

  it('rename plays on the input once the new name is saved, and not for a cancelled or unchanged rename', async () => {
    const user = userEvent.setup()
    server.use(
      http.patch(`${API}/endpoints/${endpoint.id}`, async ({ request }) => {
        const body = (await request.json()) as { name: string }
        return HttpResponse.json({ data: { ...endpoint, name: body.name } })
      }),
    )
    renderRow()
    screen.getByRole('button', { name: /^Open GET/ }).focus()
    await user.keyboard('{F2}')
    const input = screen.getByRole('textbox', { name: 'Rename endpoint' })
    await user.keyboard('{Escape}')
    expect(calls('rename')).toHaveLength(0)

    screen.getByRole('button', { name: /^Open GET/ }).focus()
    await user.keyboard('{F2}')
    const second = screen.getByRole('textbox', { name: 'Rename endpoint' })
    expect(second).not.toBe(input)
    await user.type(second, 'Fetch users')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(calls('rename')).toHaveLength(1))
    expect(calls('rename')[0][0]).toBe(second)
  })
})
