import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AuthLayout } from './AuthLayout'
import { useUIStore, resetUIStore } from '@/lib/store'

describe('AuthLayout', () => {
  beforeEach(() => {
    resetUIStore()
  })

  afterEach(() => {
    resetUIStore()
  })

  it('renders the wrapped children (the login/register form) unchanged', () => {
    render(
      <AuthLayout>
        <div>form content</div>
      </AuthLayout>,
    )
    expect(screen.getByText('form content')).toBeInTheDocument()
  })

  it('renders the Duelist backdrop in dark theme', () => {
    useUIStore.setState({ theme: 'dark' })
    render(
      <AuthLayout>
        <div>form content</div>
      </AuthLayout>,
    )
    expect(screen.getByTestId('duelist-backdrop')).toBeInTheDocument()
    expect(screen.queryByTestId('wanderer-backdrop')).not.toBeInTheDocument()
  })

  it('renders the Wanderer backdrop in light theme', () => {
    useUIStore.setState({ theme: 'light' })
    render(
      <AuthLayout>
        <div>form content</div>
      </AuthLayout>,
    )
    expect(screen.getByTestId('wanderer-backdrop')).toBeInTheDocument()
    expect(screen.queryByTestId('duelist-backdrop')).not.toBeInTheDocument()
  })

  it('shows the wordmark "POS BOY" text content around the bolt glyph', () => {
    render(
      <AuthLayout>
        <div>form content</div>
      </AuthLayout>,
    )
    expect(screen.getByText(/POS/)).toBeInTheDocument()
    expect(screen.getByText(/BOY/)).toBeInTheDocument()
  })

  it('shows the unchanged tagline', () => {
    render(
      <AuthLayout>
        <div>form content</div>
      </AuthLayout>,
    )
    expect(screen.getByText('Contract-first API workspace')).toBeInTheDocument()
  })

  it("clicking the disc toggles the theme via the existing useUIStore action (no new state)", async () => {
    const user = userEvent.setup()
    useUIStore.setState({ theme: 'dark' })
    render(
      <AuthLayout>
        <div>form content</div>
      </AuthLayout>,
    )
    await user.click(screen.getByRole('button', { name: 'Toggle theme' }))
    expect(useUIStore.getState().theme).toBe('light')
  })
})
