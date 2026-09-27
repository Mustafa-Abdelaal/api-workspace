import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Button } from './button'

describe('Button', () => {
  it('renders the destructive variant at a light-theme-passing text contrast (audit P0-5, text-destructive on bg-destructive/10 measured 3.88:1)', () => {
    render(<Button variant="destructive">Delete</Button>)
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveClass('text-red-800', 'dark:text-destructive')
  })

  it('gives the primary variant the dark-mode chamfer with an inset focus ring the clip-path cannot cut off', () => {
    render(<Button>New Endpoint</Button>)
    expect(screen.getByRole('button', { name: 'New Endpoint' })).toHaveClass(
      'dark:rounded-none',
      'dark:[clip-path:polygon(8px_0,100%_0,100%_calc(100%-8px),calc(100%-8px)_100%,0_100%,0_8px)]',
      'dark:focus-visible:ring-inset',
      'dark:focus-visible:ring-primary-foreground',
    )
  })

  it('keeps secondary variants rounded, without the chamfer', () => {
    render(<Button variant="ghost">Cancel</Button>)
    expect(screen.getByRole('button', { name: 'Cancel' }).className).not.toContain('clip-path')
  })
})
