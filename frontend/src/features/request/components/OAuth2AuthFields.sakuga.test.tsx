import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { resetUIStore } from '@/lib/store'
import { useAuthStore } from '@/lib/authStore'
import { mockToken, mockUser, setMockVariableOverrides } from '@/test/handlers'
import { playEffect } from '@/lib/sakuga'
import { OAuth2AuthFields } from './OAuth2AuthFields'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

const PROJECT_ID = 'proj-oauth2-sakuga'
const TOKEN_URL = 'https://auth.example.com/token'

function renderFields() {
  return renderWithProviders(
    <OAuth2AuthFields
      config={{ type: 'oauth2', token_url: TOKEN_URL, client_id: 'app', client_secret: '{{secret}}' }}
      onPatch={vi.fn()}
      suggestions={[]}
      projectId={PROJECT_ID}
      endpointId={null}
      fieldClassName="h-7"
    />,
  )
}

describe('OAuth2AuthFields anime effects', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: mockToken, user: mockUser })
    setMockVariableOverrides(PROJECT_ID, [{ key: 'secret', value: 's' }])
    vi.mocked(playEffect).mockClear()
  })

  it('token-refresh plays on Get new token once the token is stored', async () => {
    server.use(http.post(TOKEN_URL, () => HttpResponse.json({ access_token: 'at-1' })))
    const user = userEvent.setup()
    renderFields()
    const button = await screen.findByRole('button', { name: 'Get new token' })
    await user.click(button)
    await waitFor(() => expect(playEffect).toHaveBeenCalledWith(button, 'token-refresh'))
    expect(playEffect).toHaveBeenCalledTimes(1)
  })

  it('token-refresh stays silent when the provider refuses', async () => {
    server.use(http.post(TOKEN_URL, () => HttpResponse.json({ error: 'invalid_client' }, { status: 400 })))
    const user = userEvent.setup()
    renderFields()
    await user.click(await screen.findByRole('button', { name: 'Get new token' }))
    await screen.findByRole('alert')
    expect(playEffect).not.toHaveBeenCalled()
  })
})
