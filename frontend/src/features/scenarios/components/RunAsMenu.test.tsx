import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { makeAuthArea, makeAuthLogin } from '@/test/handlers'
import { RunAsMenu } from './RunAsMenu'

const seller = makeAuthLogin('proj-1', { id: 'login-seller', name: 'Seller', auth_type: 'bearer' })
const buyer = makeAuthLogin('proj-1', { id: 'login-buyer', name: 'Buyer', position: 1, auth_type: 'bearer' })
const areas = [makeAuthArea('proj-1', { name: 'Sales', logins: [seller, buyer] })]

describe('RunAsMenu', () => {
  it('shows `Run as` and lists Active login, then each area\'s logins under the area name', async () => {
    const user = userEvent.setup()
    renderWithProviders(<RunAsMenu areas={areas} value={null} onChange={vi.fn()} disabled={false} />)
    await user.click(screen.getByRole('button', { name: 'Run as' }))
    expect(await screen.findByRole('menuitemradio', { name: 'Active login' })).toBeInTheDocument()
    expect(screen.getByRole('menuitemradio', { name: 'Seller' })).toBeInTheDocument()
    expect(screen.getByRole('menuitemradio', { name: 'Buyer' })).toBeInTheDocument()
    expect(screen.getByText('Sales')).toBeInTheDocument()
  })

  it('names the stock default area All endpoints', async () => {
    const user = userEvent.setup()
    const defaultArea = makeAuthArea('proj-1', { logins: [seller, buyer] })
    renderWithProviders(<RunAsMenu areas={[defaultArea]} value={null} onChange={vi.fn()} disabled={false} />)
    await user.click(screen.getByRole('button', { name: 'Run as' }))
    expect(await screen.findByText('All endpoints')).toBeInTheDocument()
    expect(screen.queryByText('Everything else')).not.toBeInTheDocument()
  })

  it('picking a login calls `onChange` with its id; picking Active login calls it with null', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    renderWithProviders(<RunAsMenu areas={areas} value="login-buyer" onChange={onChange} disabled={false} />)
    expect(screen.getByRole('button', { name: 'Run as Buyer' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Run as Buyer' }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Seller' }))
    expect(onChange).toHaveBeenCalledWith('login-seller')

    await user.click(screen.getByRole('button', { name: 'Run as Buyer' }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Active login' }))
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it('is disabled while `disabled`', () => {
    renderWithProviders(<RunAsMenu areas={areas} value={null} onChange={vi.fn()} disabled={true} />)
    expect(screen.getByRole('button', { name: 'Run as' })).toBeDisabled()
  })
})