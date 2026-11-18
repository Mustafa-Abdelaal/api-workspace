import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { JsonBlock, ReadableJson } from './ReadableJson'
import { humanizeKey, parseJsonContainer } from '@/lib/readableJson'

describe('humanizeKey', () => {
  it('turns snake_case, camelCase and kebab-case keys into sentence-case labels', () => {
    expect(humanizeKey('created_at')).toBe('Created at')
    expect(humanizeKey('firstName')).toBe('First name')
    expect(humanizeKey('x-request-id')).toBe('X request ID')
  })

  it('upper-cases common acronyms', () => {
    expect(humanizeKey('id')).toBe('ID')
    expect(humanizeKey('userId')).toBe('User ID')
    expect(humanizeKey('avatar_url')).toBe('Avatar URL')
  })

  it('falls back to the raw key when it has no word characters to split', () => {
    expect(humanizeKey('__')).toBe('__')
  })
})

describe('parseJsonContainer', () => {
  it('accepts objects and arrays only', () => {
    expect(parseJsonContainer('{"a":1}')).toEqual({ ok: true, value: { a: 1 } })
    expect(parseJsonContainer(' [1,2] ')).toEqual({ ok: true, value: [1, 2] })
    expect(parseJsonContainer('"text"')).toEqual({ ok: false })
    expect(parseJsonContainer('42')).toEqual({ ok: false })
    expect(parseJsonContainer('<html/>')).toEqual({ ok: false })
    expect(parseJsonContainer('{broken')).toEqual({ ok: false })
  })
})

describe('ReadableJson', () => {
  it('renders object fields as labelled rows with plain-language values', () => {
    render(<ReadableJson value={{ first_name: 'Ada', is_admin: true, verified: false, age: 36, nickname: null, bio: '' }} />)
    expect(screen.getByText('First name')).toHaveAttribute('title', 'first_name')
    expect(screen.getByText('Ada')).toBeInTheDocument()
    expect(screen.getByText('Yes')).toBeInTheDocument()
    expect(screen.getByText('No')).toBeInTheDocument()
    expect(screen.getByText('36')).toBeInTheDocument()
    expect(screen.getByText('None')).toBeInTheDocument()
    expect(screen.getByText('(empty)')).toBeInTheDocument()
    // No JSON syntax leaks into the readable view.
    expect(screen.queryByText(/"Ada"/)).not.toBeInTheDocument()
  })

  it('renders nested objects as sections and lists of objects as unnumbered items in order', () => {
    render(<ReadableJson value={{ data: { items: [{ name: 'One' }, { name: 'Two' }] }, tags: ['a', 'b'] }} />)
    expect(screen.getByText('Data')).toBeInTheDocument()
    // Postman doesn't number list items (WF-03); the list itself carries each one's place.
    expect(screen.queryByText(/item \d/i)).not.toBeInTheDocument()
    const objectList = screen.getByText('Items').nextElementSibling?.querySelector('ol') as HTMLElement
    expect(within(objectList).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByText('One')).toBeInTheDocument()
    expect(screen.getByText('Two')).toBeInTheDocument()
    const tags = screen.getByText('Tags').nextElementSibling as HTMLElement
    expect(within(tags).getByText('a')).toBeInTheDocument()
    expect(within(tags).getByText('b')).toBeInTheDocument()
  })

  it('says so when an object or list is empty', () => {
    render(<ReadableJson value={{ meta: {}, errors: [] }} />)
    expect(screen.getByText('No fields')).toBeInTheDocument()
    expect(screen.getByText('None')).toBeInTheDocument()
  })
})

describe('JsonBlock', () => {
  it('opens JSON bodies in the readable view and toggles to the exact JSON', () => {
    render(<JsonBlock text='{"user_id":"01J","active":true}' label="Response body" />)
    const toggle = screen.getByRole('tablist', { name: 'Response body view' })
    expect(within(toggle).getByRole('tab', { name: 'Readable' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByLabelText('Response tree')).toBeInTheDocument()
    expect(screen.getByText((_, el) => el?.textContent === '"user_id":')).toBeInTheDocument()

    fireEvent.click(within(toggle).getByRole('tab', { name: 'JSON' }))
    expect(within(toggle).getByRole('tab', { name: 'JSON' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByLabelText('Response tree')).not.toBeInTheDocument()
    expect(screen.getByText('{"user_id":"01J","active":true}')).toBeInTheDocument()
  })

  it('fills its area when fill is set', () => {
    const { container } = render(<JsonBlock text='{"user_id":"01J"}' label="Response body" fill />)
    const root = container.firstChild as HTMLElement
    expect(root.className).toContain('flex-1')
    expect(root.className).not.toContain('max-h-32')

    const toggle = screen.getByRole('tablist', { name: 'Response body view' })
    fireEvent.click(within(toggle).getByRole('tab', { name: 'JSON' }))
    const pre = container.querySelector('pre') as HTMLElement
    expect(pre.className).toContain('flex-1')
  })

  it('shows the body exactly as received in the JSON view, never re-serialized', () => {
    // JSON.parse → stringify would round the ID past 2^53 and drop the trailing zero.
    const text = '{"id":12345678901234567890,"price":1.50}'
    render(<JsonBlock text={text} label="Response body" />)
    fireEvent.click(screen.getByRole('tab', { name: 'JSON' }))
    expect(screen.getByText(text)).toBeInTheDocument()
  })

  it('renders non-JSON text verbatim with no toggle', () => {
    render(<JsonBlock text="<html>oops</html>" label="Response body" />)
    expect(screen.getByText('<html>oops</html>')).toBeInTheDocument()
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
  })

  it('opens a very large body in the JSON view to avoid a slow render', () => {
    const big = JSON.stringify({ blob: 'x'.repeat(310_000) })
    render(<JsonBlock text={big} label="Response body" />)
    expect(screen.getByRole('tab', { name: 'JSON' })).toHaveAttribute('aria-selected', 'true')
  })
})
