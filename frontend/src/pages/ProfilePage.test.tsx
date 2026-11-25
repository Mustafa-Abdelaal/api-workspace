import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { ProfilePage } from './ProfilePage'
import { server } from '@/test/server'
import { mockUser, mockToken, mockAccessToken } from '@/test/handlers'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { renderWithProviders } from '@/test/renderWithProviders'
import { stopEffects } from '@/lib/sakuga'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(), stopEffects: vi.fn() }))

const API = 'http://localhost:8000/api'

function renderProfilePage() {
  return renderWithProviders(
    <Routes>
      <Route path="/profile" element={<ProfilePage />} />
      <Route path="/workspace" element={<div>Workspace</div>} />
    </Routes>,
    { routerProps: { initialEntries: ['/profile'] } },
  )
}

describe('ProfilePage', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: mockToken, accessToken: mockAccessToken, user: mockUser })
  })

  // ── Rendering ─────────────────────────────────────────────────────────────

  it('renders profile sections with current user data', () => {
    renderProfilePage()
    expect(screen.getByLabelText('Name')).toHaveValue(mockUser.name)
    expect(screen.getByLabelText('Email')).toHaveValue(mockUser.email)
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Change Password' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Regenerate Token/i })).toBeInTheDocument()
  })

  it('shows the masked token in the Access Token section', () => {
    renderProfilePage()
    // ProfilePage masks as: first 8 chars + 24 bullet chars
    const codeEl = document.querySelector('code')
    expect(codeEl).not.toBeNull()
    expect(codeEl!.textContent).toContain(mockAccessToken.slice(0, 8))
  })

  it('toggles token visibility when the show/hide button is clicked', async () => {
    const user = userEvent.setup()
    renderProfilePage()
    await user.click(screen.getByRole('button', { name: 'Show token' }))
    expect(screen.getByText(mockAccessToken)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Hide token' }))
    expect(screen.queryByText(mockAccessToken)).not.toBeInTheDocument()
  })

  // ── Account section ───────────────────────────────────────────────────────

  it('shows "Profile updated." after a successful profile save', async () => {
    const user = userEvent.setup()
    renderProfilePage()
    await user.clear(screen.getByLabelText('Name'))
    await user.type(screen.getByLabelText('Name'), 'New Name')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(screen.getByText('Profile updated.')).toBeInTheDocument(),
    )
  })

  it('shows field-level errors from a 422 profile update response', async () => {
    server.use(
      http.put(`${API}/auth/profile`, () =>
        HttpResponse.json(
          { message: 'Validation error.', errors: { email: ['The email has already been taken.'] } },
          { status: 422 },
        ),
      ),
    )
    const user = userEvent.setup()
    renderProfilePage()
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(screen.getByText('The email has already been taken.')).toBeInTheDocument(),
    )
  })

  // ── Change Password section ───────────────────────────────────────────────

  it('shows "Password changed successfully." after a successful password change', async () => {
    const user = userEvent.setup()
    renderProfilePage()
    await user.type(screen.getByLabelText('Current Password'), 'correctpass')
    await user.type(screen.getByLabelText('New Password'), 'newpassword1')
    await user.type(screen.getByLabelText('Confirm Password'), 'newpassword1')
    await user.click(screen.getByRole('button', { name: 'Change Password' }))
    await waitFor(() =>
      expect(screen.getByText('Password changed successfully.')).toBeInTheDocument(),
    )
  })

  it('shows field-level error when current password is wrong (422)', async () => {
    server.use(
      http.put(`${API}/auth/password`, () =>
        HttpResponse.json(
          {
            message: 'The current password is incorrect.',
            errors: { current_password: ['The current password is incorrect.'] },
          },
          { status: 422 },
        ),
      ),
    )
    const user = userEvent.setup()
    renderProfilePage()
    await user.type(screen.getByLabelText('Current Password'), 'wrongpassword')
    await user.type(screen.getByLabelText('New Password'), 'newpass')
    await user.type(screen.getByLabelText('Confirm Password'), 'newpass')
    await user.click(screen.getByRole('button', { name: 'Change Password' }))
    await waitFor(() =>
      expect(screen.getByText('The current password is incorrect.')).toBeInTheDocument(),
    )
  })

  // ── Access Token section ───────────────────────────────────────────────────

  it('shows "Token regenerated." after regenerating the token', async () => {
    const user = userEvent.setup()
    renderProfilePage()
    await user.click(screen.getByRole('button', { name: /Regenerate Token/i }))
    await waitFor(() =>
      expect(screen.getByText(/Token regenerated/i)).toBeInTheDocument(),
    )
  })

  // ── Copy token button ──────────────────────────────────────────────────────

  it('copies the token to clipboard without revealing it when Copy button is clicked', async () => {
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)

    const user = userEvent.setup()
    renderProfilePage()

    await user.click(screen.getByRole('button', { name: 'Copy token' }))

    expect(writeText).toHaveBeenCalledWith(mockAccessToken)
    // Token must not be revealed visually
    expect(screen.queryByText(mockAccessToken)).not.toBeInTheDocument()

    writeText.mockRestore()
  })

  // ── My Projects section ────────────────────────────────────────────────────

  it('shows "No projects yet." when the project list is empty', async () => {
    server.use(
      http.get(`${API}/projects`, () => HttpResponse.json({ data: [] })),
    )
    renderProfilePage()
    await waitFor(() =>
      expect(screen.getByText('No projects yet.')).toBeInTheDocument(),
    )
  })

  // ── Header chrome (2026-08-20 UX audit P2-12) ─────────────────────────────

  it('toggles the theme when the header theme button is clicked', async () => {
    const before = useUIStore.getState().theme
    const user = userEvent.setup()
    renderProfilePage()
    await user.click(screen.getByRole('button', { name: 'Toggle theme' }))
    expect(useUIStore.getState().theme).not.toBe(before)
    useUIStore.setState({ theme: before })
  })

  it('the header Anime effects button flips the same flag and off stops effects', async () => {
    useUIStore.setState({ animeEffects: false })
    vi.mocked(stopEffects).mockClear()
    const user = userEvent.setup()
    renderProfilePage()
    const button = screen.getByRole('button', { name: 'Anime effects' })
    await user.click(button)
    expect(useUIStore.getState().animeEffects).toBe(true)
    expect(button).toHaveAttribute('aria-pressed', 'true')
    await user.click(button)
    expect(useUIStore.getState().animeEffects).toBe(false)
    expect(stopEffects).toHaveBeenCalledTimes(1)
    useUIStore.setState({ animeEffects: false })
  })

  it('opens the keyboard shortcuts dialog from the header', async () => {
    const user = userEvent.setup()
    renderProfilePage()
    await user.click(screen.getByRole('button', { name: 'Keyboard shortcuts' }))
    expect(screen.getByText('Keyboard Shortcuts')).toBeInTheDocument()
  })

  it('renders a Log out button in the header', () => {
    renderProfilePage()
    expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument()
  })
})
