import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/renderWithProviders'
import { StepAuthFields } from './StepAuthFields'

describe('StepAuthFields — Inherit', () => {
  it('names the login the step inherits, or the one it runs as when picked (ADR 039 §7)', () => {
    const { rerender } = render(<StepAuthFields authType="inherit" authConfig={null} onChange={vi.fn()} suggestions={[]} projectId="proj-1" inheritedLabel="Tenant API · Seller" />)
    expect(screen.getByText(/the login this step's area sends/)).toHaveTextContent('Inherits Tenant API · Seller')

    rerender(<StepAuthFields authType="inherit" authConfig={null} onChange={vi.fn()} suggestions={[]} projectId="proj-1" inheritedLabel="Tenant API · Buyer" runAsPinned />)
    expect(screen.getByText(/whichever login is active/)).toHaveTextContent('Runs as Tenant API · Buyer')
  })
})

describe('StepAuthFields', () => {
  it('renders the type selector with No Auth active by default', () => {
    render(<StepAuthFields authType="none" authConfig={null} onChange={vi.fn()} suggestions={[]} projectId="proj-1" />)
    expect(screen.getByRole('button', { name: 'No Auth' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Bearer token')).not.toBeInTheDocument()
  })

  it('exposes the selected primary auth type via aria-pressed, not color alone', () => {
    render(<StepAuthFields authType="bearer" authConfig={{ type: 'bearer' }} onChange={vi.fn()} suggestions={[]} projectId="proj-1" />)
    expect(screen.getByRole('button', { name: 'No Auth' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Bearer Token' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('shows bearer token field when authType is bearer', () => {
    render(<StepAuthFields authType="bearer" authConfig={{ type: 'bearer', token: '{{authToken}}' }} onChange={vi.fn()} suggestions={[]} projectId="proj-1" />)
    expect(screen.getByLabelText('Bearer token')).toHaveValue('{{authToken}}')
  })

  it('shows a {{variable}} in the bearer token as a chip, green when it resolves and red when not (WF-07)', () => {
    render(
      <StepAuthFields
        authType="bearer"
        authConfig={{ type: 'bearer', token: '{{authToken}} {{missing}}' }}
        onChange={vi.fn()}
        suggestions={[{ key: 'authToken', value: 'abc123', scope: 'env' }]}
        projectId="proj-1"
      />,
    )
    expect(screen.getByText('{{authToken}}')).toHaveClass('text-green-800')
    expect(screen.getByText('{{missing}}')).toHaveClass('text-red-700')
  })

  it('chips a {{variable}} in the basic auth and API key fields too (WF-07)', () => {
    const { unmount } = render(
      <StepAuthFields authType="basic" authConfig={{ type: 'basic', username: '{{user}}', password: '{{pass}}' }} onChange={vi.fn()} suggestions={[]} projectId="proj-1" />,
    )
    expect(screen.getByText('{{user}}')).toBeInTheDocument()
    expect(screen.getByText('{{pass}}')).toBeInTheDocument()
    unmount()
    render(
      <StepAuthFields authType="api_key" authConfig={{ type: 'api_key', keyVariable: '{{api_key}}', keyHeader: '{{header}}' }} onChange={vi.fn()} suggestions={[]} projectId="proj-1" />,
    )
    expect(screen.getByText('{{api_key}}')).toBeInTheDocument()
    expect(screen.getByText('{{header}}')).toBeInTheDocument()
  })

  it('shows basic auth username/password fields when authType is basic', () => {
    render(
      <StepAuthFields
        authType="basic"
        authConfig={{ type: 'basic', username: 'alice', password: 'secret' }}
        onChange={vi.fn()}
        suggestions={[]}
        projectId="proj-1"
      />,
    )
    expect(screen.getByLabelText('Basic auth username')).toHaveValue('alice')
    expect(screen.getByLabelText('Basic auth password')).toHaveValue('secret')
  })

  it('shows api key fields when authType is api_key', () => {
    render(
      <StepAuthFields
        authType="api_key"
        authConfig={{ type: 'api_key', keyVariable: 'api_key', keyHeader: 'X-API-Key' }}
        onChange={vi.fn()}
        suggestions={[]}
        projectId="proj-1"
      />,
    )
    expect(screen.getByLabelText('API key variable name')).toHaveValue('api_key')
    expect(screen.getByLabelText('API key header name')).toHaveValue('X-API-Key')
  })

  it('shows an inherit hint and no fields when authType is inherit', () => {
    render(<StepAuthFields authType="inherit" authConfig={null} onChange={vi.fn()} suggestions={[]} projectId="proj-1" />)
    expect(screen.getByText(/project's default auth configuration/i)).toBeInTheDocument()
  })

  it("names the area's login inherit sends once the project has more than one login (ADR 039)", () => {
    render(
      <StepAuthFields authType="inherit" authConfig={null} onChange={vi.fn()} suggestions={[]} projectId="proj-1" inheritedLabel="Tenant API · Seller" />,
    )
    expect(screen.getByText('Tenant API · Seller')).toBeInTheDocument()
    expect(screen.queryByText(/project's default auth configuration/i)).not.toBeInTheDocument()
  })

  it('calls onChange with the new type and a cleared config when switching to bearer', () => {
    const onChange = vi.fn()
    render(<StepAuthFields authType="none" authConfig={null} onChange={onChange} suggestions={[]} projectId="proj-1" />)
    fireEvent.click(screen.getByRole('button', { name: 'Bearer Token' }))
    expect(onChange).toHaveBeenCalledWith({ authType: 'bearer', authConfig: { type: 'bearer' } })
  })

  it('calls onChange with a null config when switching to none', () => {
    const onChange = vi.fn()
    render(<StepAuthFields authType="bearer" authConfig={{ type: 'bearer', token: 'x' }} onChange={onChange} suggestions={[]} projectId="proj-1" />)
    fireEvent.click(screen.getByRole('button', { name: 'No Auth' }))
    expect(onChange).toHaveBeenCalledWith({ authType: 'none', authConfig: null })
  })

  it('calls onChange with a null config when switching to inherit', () => {
    const onChange = vi.fn()
    render(<StepAuthFields authType="bearer" authConfig={{ type: 'bearer', token: 'x' }} onChange={onChange} suggestions={[]} projectId="proj-1" />)
    fireEvent.click(screen.getByRole('button', { name: 'Inherit from Project' }))
    expect(onChange).toHaveBeenCalledWith({ authType: 'inherit', authConfig: null })
  })

  it('preserves other config fields when patching one field', () => {
    const onChange = vi.fn()
    render(
      <StepAuthFields
        authType="basic"
        authConfig={{ type: 'basic', username: 'alice', password: 'secret' }}
        onChange={onChange}
        suggestions={[]}
        projectId="proj-1"
      />,
    )
    fireEvent.change(screen.getByLabelText('Basic auth username'), { target: { value: 'bob' } })
    expect(onChange).toHaveBeenCalledWith({
      authType: 'basic',
      authConfig: { type: 'basic', username: 'bob', password: 'secret' },
    })
  })

  it('disables the type selector buttons when disabled', () => {
    render(<StepAuthFields authType="none" authConfig={null} onChange={vi.fn()} suggestions={[]} projectId="proj-1" disabled />)
    expect(screen.getByRole('button', { name: 'Bearer Token' })).toBeDisabled()
  })

  // ── Collapsed long-tail auth types (Phase 6.2 impeccable critique — cognitive load) ──

  it('shows only 3 primary type buttons plus a "More" overflow trigger, not 5 flat options', () => {
    render(<StepAuthFields authType="none" authConfig={null} onChange={vi.fn()} suggestions={[]} projectId="proj-1" />)
    expect(screen.getByRole('button', { name: 'No Auth' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Inherit from Project' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Bearer Token' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Basic Auth' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'API Key' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'More auth types' })).toBeInTheDocument()
  })

  it('selects Basic Auth from the overflow menu and calls onChange', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<StepAuthFields authType="none" authConfig={null} onChange={onChange} suggestions={[]} projectId="proj-1" />)
    await user.click(screen.getByRole('button', { name: 'More auth types' }))
    await user.click(await screen.findByText('Basic Auth'))
    expect(onChange).toHaveBeenCalledWith({ authType: 'basic', authConfig: { type: 'basic' } })
  })

  it('selects API Key from the overflow menu and calls onChange', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<StepAuthFields authType="none" authConfig={null} onChange={onChange} suggestions={[]} projectId="proj-1" />)
    await user.click(screen.getByRole('button', { name: 'More auth types' }))
    await user.click(await screen.findByText('API Key'))
    expect(onChange).toHaveBeenCalledWith({ authType: 'api_key', authConfig: { type: 'api_key' } })
  })

  it('shows the selected overflow type\'s own label on the trigger instead of "More" once active', () => {
    render(
      <StepAuthFields
        authType="basic"
        authConfig={{ type: 'basic', username: 'alice', password: 'secret' }}
        onChange={vi.fn()}
        suggestions={[]}
        projectId="proj-1"
      />,
    )
    expect(screen.getByRole('button', { name: 'More auth types' })).toHaveTextContent('Basic Auth')
  })

  it('selects OAuth 2.0 from the overflow menu and calls onChange', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<StepAuthFields authType="none" authConfig={null} onChange={onChange} suggestions={[]} projectId="proj-1" />)
    await user.click(screen.getByRole('button', { name: 'More auth types' }))
    await user.click(await screen.findByText('OAuth 2.0'))
    expect(onChange).toHaveBeenCalledWith({ authType: 'oauth2', authConfig: { type: 'oauth2' } })
  })

  it('edits an OAuth 2.0 step through the shared OAuth 2.0 fields', () => {
    const onChange = vi.fn()
    renderWithProviders(
      <StepAuthFields authType="oauth2" authConfig={{ type: 'oauth2' }} onChange={onChange} suggestions={[]} projectId="proj-1" />,
    )

    fireEvent.change(screen.getByRole('combobox', { name: 'OAuth2 client ID' }), { target: { value: 'app' } })

    expect(onChange).toHaveBeenLastCalledWith({ authType: 'oauth2', authConfig: { type: 'oauth2', client_id: 'app' } })
    expect(screen.getByRole('button', { name: 'Get new token' })).toBeInTheDocument()
  })

  it("tells the user a Workflow Run fetches the token, not the step's own Send", () => {
    renderWithProviders(
      <StepAuthFields authType="oauth2" authConfig={{ type: 'oauth2' }} onChange={vi.fn()} suggestions={[]} projectId="proj-1" />,
    )
    expect(screen.getByText(/the Workflow Run fetches one before any thread fires \(the step's own Send doesn't\)/)).toBeInTheDocument()
    expect(screen.queryByText(/Send fetches one/)).not.toBeInTheDocument()
  })

  it('disables the OAuth 2.0 toggles and token buttons while the step is saving', () => {
    renderWithProviders(
      <StepAuthFields authType="oauth2" authConfig={{ type: 'oauth2' }} onChange={vi.fn()} suggestions={[]} projectId="proj-1" disabled />,
    )
    expect(screen.getByRole('button', { name: 'In request body' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Get new token' })).toBeDisabled()
    expect(screen.getByRole('textbox', { name: 'OAuth2 header prefix' })).toBeDisabled()
  })

  // ── Shared secret marker (UX-workflow-shared-literal-token) ──────────────

  it('shows Shared marker beside Bearer Token label when token is a literal', () => {
    render(
      <StepAuthFields
        authType="bearer"
        authConfig={{ type: 'bearer', token: 'abc123' }}
        onChange={vi.fn()}
        suggestions={[]}
        projectId="proj-1"
      />,
    )
    const marker = screen.getByRole('button', { name: 'Shared: Saved in clear in this workflow, which the whole team can read. Use a {{variable}} instead.' })
    expect(marker).toHaveTextContent('Shared')
    expect(marker).toHaveClass('text-amber-700')
  })

  it('does not show Shared marker when Bearer token is a {{variable}}', () => {
    render(
      <StepAuthFields
        authType="bearer"
        authConfig={{ type: 'bearer', token: '{{authToken}}' }}
        onChange={vi.fn()}
        suggestions={[]}
        projectId="proj-1"
      />,
    )
    expect(screen.queryByRole('button', { name: 'Shared: Saved in clear in this workflow, which the whole team can read. Use a {{variable}} instead.' })).not.toBeInTheDocument()
  })

  it('does not show Shared marker when Bearer token is empty', () => {
    render(
      <StepAuthFields
        authType="bearer"
        authConfig={{ type: 'bearer', token: '' }}
        onChange={vi.fn()}
        suggestions={[]}
        projectId="proj-1"
      />,
    )
    expect(screen.queryByRole('button', { name: 'Shared: Saved in clear in this workflow, which the whole team can read. Use a {{variable}} instead.' })).not.toBeInTheDocument()
  })

  it('shows Shared marker beside Basic Password label when password is a literal', () => {
    render(
      <StepAuthFields
        authType="basic"
        authConfig={{ type: 'basic', username: 'alice', password: 'secret' }}
        onChange={vi.fn()}
        suggestions={[]}
        projectId="proj-1"
      />,
    )
    const marker = screen.getByRole('button', { name: 'Shared: Saved in clear in this workflow, which the whole team can read. Use a {{variable}} instead.' })
    expect(marker).toHaveTextContent('Shared')
    expect(marker).toHaveClass('text-amber-700')
  })

  it('does not show Shared marker when Basic password is a {{variable}}', () => {
    render(
      <StepAuthFields
        authType="basic"
        authConfig={{ type: 'basic', username: 'alice', password: '{{pass}}' }}
        onChange={vi.fn()}
        suggestions={[]}
        projectId="proj-1"
      />,
    )
    expect(screen.queryByRole('button', { name: 'Shared: Saved in clear in this workflow, which the whole team can read. Use a {{variable}} instead.' })).not.toBeInTheDocument()
  })

  it('never shows Shared marker for Basic username even when literal', () => {
    render(
      <StepAuthFields
        authType="basic"
        authConfig={{ type: 'basic', username: 'alice', password: 'secret' }}
        onChange={vi.fn()}
        suggestions={[]}
        projectId="proj-1"
      />,
    )
    // Username field has no marker, only the password field
    const markers = screen.getAllByRole('button', { name: 'Shared: Saved in clear in this workflow, which the whole team can read. Use a {{variable}} instead.' })
    expect(markers).toHaveLength(1) // only the password marker
  })
})
