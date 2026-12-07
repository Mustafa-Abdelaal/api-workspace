import { describe, it, expect, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { Slider } from './slider'

describe('Slider', () => {
  it('renders a slider named by aria-label with the given value, min and max', () => {
    renderWithProviders(<Slider aria-label="Volume" value={40} min={0} max={100} step={5} onValueChange={() => {}} />)

    const slider = screen.getByRole('slider', { name: 'Volume' })
    expect(slider).toHaveValue('40')
    expect(slider).toHaveAttribute('min', '0')
    expect(slider).toHaveAttribute('max', '100')
  })

  it('calls onValueChange once with the number when the value changes', () => {
    const onValueChange = vi.fn()
    renderWithProviders(<Slider aria-label="Volume" value={40} min={0} max={100} step={5} onValueChange={onValueChange} />)

    const slider = screen.getByRole('slider', { name: 'Volume' })
    fireEvent.change(slider, { target: { value: '60' } })

    expect(onValueChange).toHaveBeenCalledTimes(1)
    expect(onValueChange).toHaveBeenCalledWith(60, expect.anything())
  })

  it('shows getAriaValueText on the slider as aria-valuetext', () => {
    renderWithProviders(
      <Slider
        aria-label="Volume"
        value={60}
        min={0}
        max={100}
        step={5}
        onValueChange={() => {}}
        getAriaValueText={(v) => `${v} percent`}
      />,
    )

    expect(screen.getByRole('slider', { name: 'Volume' })).toHaveAttribute('aria-valuetext', '60 percent')
  })

  it('is disabled and does not call onValueChange when disabled', () => {
    const onValueChange = vi.fn()
    renderWithProviders(
      <Slider aria-label="Volume" value={40} min={0} max={100} step={5} disabled onValueChange={onValueChange} />,
    )

    const slider = screen.getByRole('slider', { name: 'Volume' })
    expect(slider).toBeDisabled()

    fireEvent.change(slider, { target: { value: '60' } })
    expect(onValueChange).not.toHaveBeenCalled()
  })
})