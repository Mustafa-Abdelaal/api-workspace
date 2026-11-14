import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { StepDivergenceNotice } from './StepDivergenceNotice'

describe('StepDivergenceNotice', () => {
  it('names the differing fields inline', () => {
    renderWithProviders(<StepDivergenceNotice fields={['method', 'URL']} disabled={false} onUpdate={vi.fn()} />)
    expect(screen.getByText('method, URL')).toBeInTheDocument()
  })

  it('calls onUpdate when Update from endpoint is clicked', () => {
    const onUpdate = vi.fn()
    renderWithProviders(<StepDivergenceNotice fields={['method']} disabled={false} onUpdate={onUpdate} />)
    fireEvent.click(screen.getByRole('button', { name: 'Update from endpoint' }))
    expect(onUpdate).toHaveBeenCalledTimes(1)
  })

  it('disables the button while disabled', () => {
    const onUpdate = vi.fn()
    renderWithProviders(<StepDivergenceNotice fields={['method']} disabled={true} onUpdate={onUpdate} />)
    const button = screen.getByRole('button', { name: 'Update from endpoint' })
    expect(button).toBeDisabled()
    fireEvent.click(button)
    expect(onUpdate).not.toHaveBeenCalled()
  })
})
