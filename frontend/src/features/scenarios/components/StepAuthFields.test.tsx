import { render, screen, fireEvent } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { StepAuthFields } from './StepAuthFields'

describe('StepAuthFields', () => {
  it('renders the type selector with No Auth active by default', () => {
    render(<StepAuthFields authType="none" authConfig={null} onChange={vi.fn()} suggestions={[]} />)
    expect(screen.getByRole('button', { name: 'No Auth' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Bearer token')).not.toBeInTheDocument()
  })

  it('shows bearer token field when authType is bearer', () => {
    render(<StepAuthFields authType="bearer" authConfig={{ type: 'bearer', token: '{{authToken}}' }} onChange={vi.fn()} suggestions={[]} />)
    expect(screen.getByLabelText('Bearer token')).toHaveValue('{{authToken}}')
  })

  it('shows basic auth username/password fields when authType is basic', () => {
    render(
      <StepAuthFields
        authType="basic"
        authConfig={{ type: 'basic', username: 'alice', password: 'secret' }}
        onChange={vi.fn()}
        suggestions={[]}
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
      />,
    )
    expect(screen.getByLabelText('API key variable name')).toHaveValue('api_key')
    expect(screen.getByLabelText('API key header name')).toHaveValue('X-API-Key')
  })

  it('shows an inherit hint and no fields when authType is inherit', () => {
    render(<StepAuthFields authType="inherit" authConfig={null} onChange={vi.fn()} suggestions={[]} />)
    expect(screen.getByText(/project's default auth configuration/i)).toBeInTheDocument()
  })

  it('calls onChange with the new type and a cleared config when switching to bearer', () => {
    const onChange = vi.fn()
    render(<StepAuthFields authType="none" authConfig={null} onChange={onChange} suggestions={[]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Bearer Token' }))
    expect(onChange).toHaveBeenCalledWith({ authType: 'bearer', authConfig: { type: 'bearer' } })
  })

  it('calls onChange with a null config when switching to none', () => {
    const onChange = vi.fn()
    render(<StepAuthFields authType="bearer" authConfig={{ type: 'bearer', token: 'x' }} onChange={onChange} suggestions={[]} />)
    fireEvent.click(screen.getByRole('button', { name: 'No Auth' }))
    expect(onChange).toHaveBeenCalledWith({ authType: 'none', authConfig: null })
  })

  it('calls onChange with a null config when switching to inherit', () => {
    const onChange = vi.fn()
    render(<StepAuthFields authType="bearer" authConfig={{ type: 'bearer', token: 'x' }} onChange={onChange} suggestions={[]} />)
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
      />,
    )
    fireEvent.change(screen.getByLabelText('Basic auth username'), { target: { value: 'bob' } })
    expect(onChange).toHaveBeenCalledWith({
      authType: 'basic',
      authConfig: { type: 'basic', username: 'bob', password: 'secret' },
    })
  })

  it('disables the type selector buttons when disabled', () => {
    render(<StepAuthFields authType="none" authConfig={null} onChange={vi.fn()} suggestions={[]} disabled />)
    expect(screen.getByRole('button', { name: 'Bearer Token' })).toBeDisabled()
  })
})
