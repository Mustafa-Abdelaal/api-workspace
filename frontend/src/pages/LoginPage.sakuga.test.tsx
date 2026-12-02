import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { LoginPage } from './LoginPage'
import { mockToken } from '@/test/handlers'
import { useAuthStore } from '@/lib/authStore'
import { renderWithProviders } from '@/test/renderWithProviders'
import { playEffect } from '@/lib/sakuga'
import { coverWithLoginLight } from '@/lib/loginLight'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))
vi.mock('@/lib/loginLight', () => ({
  coverWithLoginLight: vi.fn(() => Promise.resolve()),
  fadeLoginLight: vi.fn(),
  farthestCorner: vi.fn(() => 0),
  DIVE_MS: 0,
}))

function renderLoginPage() {
  return renderWithProviders(
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/workspace" element={<div>Workspace</div>} />
    </Routes>,
    { routerProps: { initialEntries: ['/login'] } },
  )
}

async function signIn(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Email'), 'test@example.com')
  await user.type(screen.getByLabelText('Password'), 'password123')
  await user.click(screen.getByRole('button', { name: 'Sign in' }))
}

describe('LoginPage anime effects', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: null, user: null })
    localStorage.clear()
    vi.mocked(playEffect).mockClear()
    vi.mocked(coverWithLoginLight).mockReset()
    vi.mocked(coverWithLoginLight).mockResolvedValue(undefined)
  })

  it('plays sign-in on the card with first: true for the first sign-in of the session', async () => {
    const user = userEvent.setup()
    renderLoginPage()
    const card = screen.getByTestId('auth-card')
    await signIn(user)
    await waitFor(() => expect(screen.getByText('Workspace')).toBeInTheDocument())
    expect(playEffect).toHaveBeenCalledTimes(1)
    expect(playEffect).toHaveBeenCalledWith(card, 'sign-in', { first: true })
  })

  it('plays sign-in on the Token tab too', async () => {
    const user = userEvent.setup()
    renderLoginPage()
    await user.click(screen.getByRole('tab', { name: 'Token' }))
    await user.type(screen.getByLabelText('Access Token'), mockToken)
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(screen.getByText('Workspace')).toBeInTheDocument())
    expect(playEffect).toHaveBeenCalledWith(expect.any(HTMLElement), 'sign-in', { first: true })
  })

  it('passes first: false for a later sign-in of the same session', async () => {
    const user = userEvent.setup()
    const { unmount } = renderLoginPage()
    await signIn(user)
    await waitFor(() => expect(screen.getByText('Workspace')).toBeInTheDocument())
    unmount()

    useAuthStore.setState({ token: null, user: null })
    renderLoginPage()
    await signIn(user)
    await waitFor(() => expect(screen.getByText('Workspace')).toBeInTheDocument())
    expect(vi.mocked(playEffect).mock.calls.map((call) => call[2])).toEqual([{ first: true }, { first: false }])
  })

  it('plays after the stage light has covered the screen, not before or during it', async () => {
    let cover: () => void = () => undefined
    vi.mocked(coverWithLoginLight).mockReturnValue(new Promise<void>((resolve) => { cover = resolve }))
    const user = userEvent.setup()
    renderLoginPage()
    await signIn(user)
    await waitFor(() => expect(coverWithLoginLight).toHaveBeenCalled())
    expect(playEffect).not.toHaveBeenCalled()
    expect(useAuthStore.getState().token).toBeNull()

    await act(async () => cover())
    await waitFor(() => expect(playEffect).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.getByText('Workspace')).toBeInTheDocument())
  })

  it('plays nothing for a failed sign-in', async () => {
    const user = userEvent.setup()
    renderLoginPage()
    await user.type(screen.getByLabelText('Email'), 'test@example.com')
    await user.type(screen.getByLabelText('Password'), 'wrongpassword')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('The provided credentials are incorrect.')).toBeInTheDocument()
    expect(playEffect).not.toHaveBeenCalled()
  })
})
