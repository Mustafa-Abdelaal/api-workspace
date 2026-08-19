import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Button } from './button'

describe('Button', () => {
  it('renders the destructive variant at a light-theme-passing text contrast (audit P0-5, text-destructive on bg-destructive/10 measured 3.88:1)', () => {
    render(<Button variant="destructive">Delete</Button>)
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveClass('text-red-800', 'dark:text-destructive')
  })
})
