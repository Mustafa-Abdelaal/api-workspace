import { beforeEach, describe, it, expect } from 'vitest'
import { useState } from 'react'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { renderWithProviders } from '@/test/renderWithProviders'
import { server } from '@/test/server'
import { useAuthStore } from '@/lib/authStore'
import { API, mockUser, mockEndpoints, mockVariableOverrides, setMockVariableOverrides } from '@/test/handlers'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'
import type { QueryClient } from '@tanstack/react-query'
import { globalVariableQueryKey, variableOverrideQueryKey } from '@/features/variables/queries/usePersonalVariables'
import { projectVariableQueryKey } from '@/features/variables/queries/useProjectVariables'
import { SharedSecretField } from './SharedSecretField'

const PROJECT_ID = mockEndpoints[0].project_id

beforeEach(() => {
  useAuthStore.setState({ token: 'valid-token', user: mockUser })
  setMockVariableOverrides(PROJECT_ID, [])
})

/** Feeds typed values back into the field, like AuthPanel's draft does in the live app. */
function ControlledField({
  initialValue = '',
  suggestions,
}: { initialValue?: string; suggestions?: VariableSuggestion[] }) {
  const [value, setValue] = useState(initialValue)
  return (
    <SharedSecretField
      projectId={PROJECT_ID}
      value={value}
      onChange={setValue}
      suggestions={suggestions ?? []}
      label="Bearer token"
      nameBase="bearer_token"
    />
  )
}

const NO_VALUE_MARKER = /^No value for \{\{bearer_token\}\}/

/** Waits until the variable lists the no-value marker depends on have answered, so a missing
 *  marker is a real "says nothing", not a marker still waiting on them. */
async function waitForVariableLists(queryClient: QueryClient) {
  await waitFor(() => {
    expect(queryClient.getQueryData(variableOverrideQueryKey(PROJECT_ID))).toBeDefined()
    expect(queryClient.getQueryData(projectVariableQueryKey(PROJECT_ID))).toBeDefined()
    expect(queryClient.getQueryData(globalVariableQueryKey)).toBeDefined()
  })
}

describe('SharedSecretField', () => {
  it('masks a saved literal: bullets, not the value, plus the marker and Move to my variable', () => {
    renderWithProviders(
      <ControlledField initialValue="abc123" />,
    )
    expect(screen.queryByText('abc123')).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Bearer token' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Move to my variable' })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Everyone on this project can read this' }),
    ).toBeInTheDocument()
  })

  it('reveals the value on Show and hides it again on Hide', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ControlledField initialValue="abc123" />)

    await user.click(screen.getByRole('button', { name: 'Show bearer token' }))
    expect(screen.getByRole('combobox', { name: 'Bearer token' })).toHaveValue('abc123')
    expect(screen.getByRole('button', { name: 'Hide bearer token' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Hide bearer token' }))
    expect(screen.queryByRole('combobox', { name: 'Bearer token' })).not.toBeInTheDocument()
    expect(screen.queryByText('abc123')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show bearer token' })).toBeInTheDocument()
  })

  it('shows a {{variable}} reference unmasked, with no marker and no Move button', () => {
    renderWithProviders(<ControlledField initialValue="{{access_token}}" />)

    expect(screen.getByRole('combobox', { name: 'Bearer token' })).toHaveValue('{{access_token}}')
    expect(screen.queryByRole('button', { name: 'Move to my variable' })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Everyone on this project can read this' }),
    ).not.toBeInTheDocument()
  })

  it('shows a whitespace-only value plainly, with no marker and no Move button', () => {
    renderWithProviders(<ControlledField initialValue="   " />)

    expect(screen.getByRole('combobox', { name: 'Bearer token' })).toHaveValue('   ')
    expect(screen.queryByRole('button', { name: 'Move to my variable' })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Everyone on this project can read this' }),
    ).not.toBeInTheDocument()
  })

  it('keeps the literal and does not rewrite the field when the override save fails', async () => {
    const user = userEvent.setup()
    server.use(
      http.post(`${API}/projects/:projectId/variable-overrides`, () =>
        HttpResponse.json({ message: 'Server error' }, { status: 500 }),
      ),
    )
    renderWithProviders(<ControlledField initialValue="abc123" />)

    await user.click(screen.getByRole('button', { name: 'Move to my variable' }))
    // Let the rejected 500 mutation settle.
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(mockVariableOverrides).toEqual([])
    // The literal is kept: Move is still offered and the field was never rewritten to {{bearer_token}}.
    expect(screen.getByRole('button', { name: 'Move to my variable' })).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Bearer token' })).not.toBeInTheDocument()
  })

  it('disables Move to my variable while the override save is pending', async () => {
    const user = userEvent.setup()
    let releasePending: () => void = () => {}
    const pending = new Promise<void>((resolve) => { releasePending = resolve })
    server.use(
      http.post(`${API}/projects/:projectId/variable-overrides`, async () => {
        await pending
        const created = { id: 'x', project_id: PROJECT_ID, environment_id: null, key: 'bearer_token', value: 'abc123', is_secret: null, created_at: '', updated_at: '' }
        setMockVariableOverrides(PROJECT_ID, [created])
        return HttpResponse.json({ data: created }, { status: 201 })
      }),
    )
    renderWithProviders(<ControlledField initialValue="abc123" />)

    await user.click(screen.getByRole('button', { name: 'Move to my variable' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Move to my variable' })).toBeDisabled(),
    )

    releasePending()
    await waitFor(() =>
      expect(
        mockVariableOverrides.map(({ key, value, environment_id }) => ({ key, value, environment_id })),
      ).toEqual([{ key: 'bearer_token', value: 'abc123', environment_id: null }]),
    )
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Bearer token' })).toHaveValue('{{bearer_token}}'),
    )
  })

  it('moves the literal to a personal override and rewrites the field to {{bearer_token}}', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ControlledField initialValue="abc123" />)

    await user.click(screen.getByRole('button', { name: 'Move to my variable' }))

    await waitFor(() =>
      expect(
        mockVariableOverrides.map(({ key, value, environment_id }) => ({ key, value, environment_id })),
      ).toEqual([{ key: 'bearer_token', value: 'abc123', environment_id: null }]),
    )
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Bearer token' })).toHaveValue('{{bearer_token}}'),
    )
  })

  it('suffixes the variable name when bearer_token is already taken', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <ControlledField initialValue="abc123" suggestions={[{ key: 'bearer_token', value: 'x', scope: 'override' }]} />,
    )

    await user.click(screen.getByRole('button', { name: 'Move to my variable' }))

    await waitFor(() =>
      expect(
        mockVariableOverrides.map(({ key, value, environment_id }) => ({ key, value, environment_id })),
      ).toEqual([{ key: 'bearer_token_2', value: 'abc123', environment_id: null }]),
    )
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Bearer token' })).toHaveValue('{{bearer_token_2}}'),
    )
  })

  it('keeps typed text visible and shows the marker once it becomes a literal', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ControlledField initialValue="" />)

    await user.type(screen.getByRole('combobox', { name: 'Bearer token' }), 'abc123')

    expect(screen.getByRole('combobox', { name: 'Bearer token' })).toHaveValue('abc123')
    expect(screen.getByRole('button', { name: 'Move to my variable' })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Everyone on this project can read this' }),
    ).toBeInTheDocument()
  })

  describe('a {{variable}} the user has no value for', () => {
    it('shows a short No value marker, explained on hover, and offers Add my value', async () => {
      renderWithProviders(<ControlledField initialValue="{{bearer_token}}" />)

      const marker = await screen.findByRole('button', { name: NO_VALUE_MARKER })
      expect(marker).toHaveAccessibleName(
        "No value for {{bearer_token}}. Send can't fill it in, so the server will likely refuse. A teammate may keep their own value.",
      )
      expect(screen.getByText('{{bearer_token}}', { selector: 'code' })).toBeInTheDocument()
      // The explanation lives in the tooltip, not on screen.
      expect(screen.queryByText(/You have no value for/)).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Add my value' })).toBeInTheDocument()
    })

    it('treats an empty value as no value', async () => {
      renderWithProviders(
        <ControlledField initialValue="{{bearer_token}}" suggestions={[{ key: 'bearer_token', value: '', scope: 'project' }]} />,
      )

      expect(await screen.findByRole('button', { name: NO_VALUE_MARKER })).toBeInTheDocument()
    })

    it('says nothing when the user has a value for it', async () => {
      const { queryClient } = renderWithProviders(
        <ControlledField initialValue="{{bearer_token}}" suggestions={[{ key: 'bearer_token', value: 'mine', scope: 'override' }]} />,
      )
      await waitForVariableLists(queryClient)

      expect(screen.queryByRole('button', { name: /^No value/ })).not.toBeInTheDocument()
    })

    it('says nothing about a literal', async () => {
      const { queryClient } = renderWithProviders(<ControlledField initialValue="abc123" />)
      await waitForVariableLists(queryClient)

      expect(screen.queryByRole('button', { name: /^No value/ })).not.toBeInTheDocument()
    })

    it("saves the typed value as the user's own override for that name", async () => {
      const user = userEvent.setup()
      renderWithProviders(<ControlledField initialValue="{{bearer_token}}" />)

      await user.click(await screen.findByRole('button', { name: 'Add my value' }))
      await user.type(screen.getByLabelText('Your value for bearer_token'), 'secret-1')
      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() =>
        expect(
          mockVariableOverrides.map(({ key, value, environment_id }) => ({ key, value, environment_id })),
        ).toEqual([{ key: 'bearer_token', value: 'secret-1', environment_id: null }]),
      )
      // The shared endpoint still points at the variable; only the user's own value was added.
      expect(screen.getByRole('combobox', { name: 'Bearer token' })).toHaveValue('{{bearer_token}}')
      expect(screen.queryByLabelText('Your value for bearer_token')).not.toBeInTheDocument()
    })
  })
})
