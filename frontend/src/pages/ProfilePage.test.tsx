import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { ProfilePage } from './ProfilePage'
import { server } from '@/test/server'
import { mockUser, mockToken, mockAccessToken } from '@/test/handlers'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore, useUIStore } from '@/lib/store'
import { renderWithProviders } from '@/test/renderWithProviders'
import { playEffect, stopEffects } from '@/lib/sakuga'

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

  // ── iSupply session ───────────────────────────────────────────────────────

  it('never shows the access token of an iSupply session, and keeps it one after signing out other devices', async () => {
    useAuthStore.setState({ isIamSession: true })
    const user = userEvent.setup()
    renderProfilePage()

    expect(screen.queryByRole('button', { name: 'Show token' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Copy token' })).not.toBeInTheDocument()
    expect(document.body.textContent).not.toContain(mockAccessToken.slice(0, 8))

    const signOut = screen.getByRole('button', { name: 'Sign out other devices' })
    expect(signOut).toHaveAccessibleDescription(
      'Signed in with iSupply: no access token to copy. Signs out every other device.',
    )
    await user.click(signOut)

    expect(await screen.findByText('Your other devices are signed out.')).toBeInTheDocument()
    expect(useAuthStore.getState().isIamSession).toBe(true)
  })

  // ── Change Password section ───────────────────────────────────────────────

  it('offers no password change to an account with no password', () => {
    useAuthStore.setState({ user: { ...mockUser, has_password: false } })
    renderProfilePage()
    expect(screen.queryByRole('button', { name: 'Change Password' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Current Password')).not.toBeVisible()
  })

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

    const copy = screen.getByRole('button', { name: 'Copy token' })
    await user.click(copy)

    expect(writeText).toHaveBeenCalledWith(mockAccessToken)
    expect(playEffect).toHaveBeenCalledWith(copy, 'copy-pop')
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

  it('toggles the theme from the account menu', async () => {
    const before = useUIStore.getState().theme
    const user = userEvent.setup()
    renderProfilePage()
    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Toggle theme' }))
    expect(useUIStore.getState().theme).not.toBe(before)
    useUIStore.setState({ theme: before })
  })

  it('the account menu Anime effects item flips the same flag and off stops effects', async () => {
    useUIStore.setState({ animeLevel: 'off' })
    vi.mocked(stopEffects).mockClear()
    const user = userEvent.setup()
    renderProfilePage()
    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Subtle' }))
    expect(useUIStore.getState().animeLevel).toBe('subtle')
    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Off' }))
    expect(useUIStore.getState().animeLevel).toBe('off')
    expect(stopEffects).toHaveBeenCalledTimes(1)
    useUIStore.setState({ animeLevel: 'off' })
  })

  describe('Anime effects section', () => {
    beforeEach(() => {
      resetUIStore()
      vi.mocked(stopEffects).mockClear()
    })

    afterEach(() => {
      vi.unstubAllGlobals()
    })

    it('shows the level picker with Off picked, the Sound switch and the volume', () => {
      renderProfilePage()
      const group = screen.getByRole('radiogroup', { name: 'Anime effects level' })
      const radios = within(group).getAllByRole('radio')
      // Native radios: each level's name is its wrapping label's text.
      expect(radios.map((r) => r.closest('label')?.textContent)).toEqual(['Off', 'Subtle', 'Bold', 'Go crazy', 'Anime opening'])
      expect(within(group).getByRole('radio', { name: 'Off' })).toBeChecked()
      expect(screen.getByRole('checkbox', { name: 'Sound' })).not.toBeChecked()
      expect(screen.getByRole('slider', { name: 'Volume' })).toHaveValue('25')
    })

    it('the Volume slider is the shared themed one and still reads 25', () => {
      renderProfilePage()
      const volume = screen.getByRole('slider', { name: 'Volume' })
      expect(volume).toHaveValue('25')
      expect(volume.closest('[data-slot="slider"]')).not.toBeNull()
    })

    it.each([
      ['Subtle', 'subtle'],
      ['Bold', 'bold'],
      ['Go crazy', 'crazy'],
      ['Anime opening', 'anime'],
    ])('picking %s stores it', async (label, level) => {
      const user = userEvent.setup()
      renderProfilePage()

      await user.click(screen.getByRole('radio', { name: label }))

      expect(useUIStore.getState().animeLevel).toBe(level)
      expect(localStorage.getItem('animeEffects')).toBe(level)
      expect(screen.getByRole('radio', { name: label })).toBeChecked()
    })

    it('the arrow keys move the level, because the picker is made of native radio buttons', async () => {
      const user = userEvent.setup()
      renderProfilePage()

      await user.click(screen.getByRole('radio', { name: 'Off' }))
      await user.keyboard('{ArrowRight}')

      expect(useUIStore.getState().animeLevel).toBe('subtle')
    })

    it('picking Off stops effects', async () => {
      useUIStore.setState({ animeLevel: 'crazy' })
      const user = userEvent.setup()
      renderProfilePage()

      await user.click(screen.getByRole('radio', { name: 'Off' }))

      expect(useUIStore.getState().animeLevel).toBe('off')
      expect(stopEffects).toHaveBeenCalledTimes(1)
    })

    it('the Sound switch and the volume are stored; the volume is locked while Sound is off', async () => {
      const user = userEvent.setup()
      renderProfilePage()
      const volume = screen.getByRole('slider', { name: 'Volume' })
      expect(volume).toBeDisabled()

      await user.click(screen.getByRole('checkbox', { name: 'Sound' }))
      expect(useUIStore.getState().animeSound).toBe(true)
      expect(localStorage.getItem('animeSound')).toBe('on')

      expect(volume).toBeEnabled()
      fireEvent.change(volume, { target: { value: '60' } })
      expect(useUIStore.getState().animeVolume).toBe(60)
      expect(localStorage.getItem('animeSoundVolume')).toBe('60')
    })

    it('Tune it is collapsed until opened, then shows the panel, and closing hides it again', async () => {
      const user = userEvent.setup()
      renderProfilePage()
      const toggle = screen.getByRole('button', { name: 'Tune it' })
      expect(toggle).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByRole('button', { name: 'Export settings' })).not.toBeInTheDocument()

      await user.click(toggle)

      expect(toggle).toHaveAttribute('aria-expanded', 'true')
      expect(await screen.findByRole('button', { name: 'Export settings' })).toBeVisible()

      await user.click(toggle)

      expect(toggle).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByRole('button', { name: 'Export settings' })).not.toBeInTheDocument()
    })

    it('under reduced motion the picker is disabled and says why, and the Sound switch still works', async () => {
      vi.stubGlobal(
        'matchMedia',
        vi.fn().mockReturnValue({
          matches: true,
          media: '',
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          addListener: vi.fn(),
          removeListener: vi.fn(),
        }),
      )
      const user = userEvent.setup()
      renderProfilePage()

      for (const radio of screen.getAllByRole('radio')) expect(radio).toBeDisabled()
      expect(screen.getByRole('radiogroup', { name: 'Anime effects level' })).toHaveAccessibleDescription(
        'Unavailable: your device is set to reduce motion.',
      )
      await user.click(screen.getByRole('checkbox', { name: 'Sound' }))
      expect(useUIStore.getState().animeSound).toBe(true)
    })
  })

  it('opens the keyboard shortcuts dialog from the account menu', async () => {
    const user = userEvent.setup()
    renderProfilePage()
    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Keyboard shortcuts' }))
    expect(screen.getByText('Keyboard Shortcuts')).toBeInTheDocument()
  })

  it('offers Log out in the account menu and no loose header buttons for it', async () => {
    const user = userEvent.setup()
    renderProfilePage()
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Toggle theme' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    expect(await screen.findByRole('menuitem', { name: 'Log out' })).toBeInTheDocument()
  })
})
