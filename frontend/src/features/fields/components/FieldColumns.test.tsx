import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FieldTable } from './FieldTable'
import { FieldName } from './FieldColumns'
import { resetUIStore, useUIStore } from '@/lib/store'
import type { Field } from '@/types/field'

const makeField = (id: string, name: string): Field => ({
  id,
  fieldable_id: 'dto-1',
  fieldable_type: 'dto',
  name,
  type: 'string',
  required: false,
  nullable: false,
  default_value: null,
  example: null,
  description: null,
  enum_values: null,
  enum_labels: null, sample_value: null, alternatives: null,
  resource_id: null,
  created_at: '2026-01-01T00:00:00.000000Z',
  updated_at: '2026-01-01T00:00:00.000000Z',
})

function renderTable(side: 'request' | 'response' = 'request') {
  return render(
    <FieldTable side={side} label="Fields" fields={[makeField('f1', 'bypass_recommendation_plan_id')]} isLoading={false}
      canEdit={false} onCreateBatch={vi.fn()} onUpdate={vi.fn()} onDelete={vi.fn()} />,
  )
}

/** jsdom lays nothing out; give a column header (and so its default track) a width. */
function stubHeaderWidth(name: 'Field' | 'Type', defaultWidth: number) {
  const column = name === 'Field' ? 'name' : 'type'
  vi.spyOn(screen.getByRole('columnheader', { name }), 'getBoundingClientRect').mockImplementation(
    () => ({ width: useUIStore.getState().fieldColumnWidths.request[column] ?? defaultWidth }) as DOMRect,
  )
}

describe('Field table column resizing', () => {
  beforeEach(() => resetUIStore())

  it('resizes the Field column from the keyboard, persists it per side, and Home resets it', async () => {
    const user = userEvent.setup()
    const { container } = renderTable()
    const root = container.querySelector<HTMLElement>('[data-field-columns="request"]')!
    stubHeaderWidth('Field', 224)
    const handle = screen.getByRole('separator', { name: 'Resize Field column' })
    expect(handle).toHaveAttribute('aria-valuetext', 'Default width')

    act(() => handle.focus())
    // The default width is measured on focus, so the separator always has a value.
    expect(handle).toHaveAttribute('aria-valuenow', '224')
    await user.keyboard('{Shift>}{ArrowRight}{/Shift}')
    expect(useUIStore.getState().fieldColumnWidths.request.name).toBe(288)
    expect(handle).toHaveAttribute('aria-valuenow', '288')
    // Capped against the table's own width, so the details column keeps room in a narrower window.
    expect(root.style.getPropertyValue('--field-name-col')).toBe('min(288px, 40cqw)')
    expect(JSON.parse(localStorage.getItem('postboy:field-column-widths')!)).toEqual({ request: { name: 288 }, response: {} })

    await user.keyboard('{ArrowLeft}')
    expect(useUIStore.getState().fieldColumnWidths.request.name).toBe(272)

    await user.keyboard('{Home}')
    expect(useUIStore.getState().fieldColumnWidths.request.name).toBeUndefined()
    expect(root.style.getPropertyValue('--field-name-col')).toBe('')
  })

  it('keeps request and response widths apart', async () => {
    const user = userEvent.setup()
    renderTable('response')
    screen.getByRole('separator', { name: 'Resize Type column' }).focus()
    await user.keyboard('{ArrowRight}')
    expect(useUIStore.getState().fieldColumnWidths.response.type).toBeDefined()
    expect(useUIStore.getState().fieldColumnWidths.request).toEqual({})
  })

  it('names the column headers by their label alone, not by the resize handle inside them', () => {
    renderTable()
    expect(screen.getByRole('columnheader', { name: 'Field' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Type' })).toBeInTheDocument()
  })

  it('Enter fits the column to its widest cell and leaves no measuring track behind', async () => {
    const user = userEvent.setup()
    const { container } = renderTable()
    const cell = container.querySelector<HTMLElement>('[data-field-col="name"]')!
    const root = container.querySelector<HTMLElement>('[data-field-columns="request"]')!
    let trackDuringMeasure = ''
    vi.spyOn(cell, 'getBoundingClientRect').mockImplementation(() => {
      trackDuringMeasure = root.style.getPropertyValue('--field-name-col')
      return { width: 233.4 } as DOMRect
    })

    screen.getByRole('separator', { name: 'Resize Field column' }).focus()
    await user.keyboard('{Enter}')

    expect(trackDuringMeasure).toBe('max-content')
    expect(useUIStore.getState().fieldColumnWidths.request.name).toBe(236)
    expect(root.style.getPropertyValue('--field-name-col')).toBe('min(236px, 40cqw)')
  })

  it('drags the track live and commits the width to the store only on release', () => {
    const { container } = renderTable()
    const handle = screen.getByRole('separator', { name: 'Resize Type column' })
    const root = container.querySelector<HTMLElement>('[data-field-columns="request"]')!
    handle.setPointerCapture = vi.fn()
    handle.releasePointerCapture = vi.fn()
    stubHeaderWidth('Type', 160)

    fireEvent.pointerDown(handle, { button: 0, clientX: 100, pointerId: 1 })
    fireEvent.pointerMove(handle, { clientX: 180, pointerId: 1 })
    expect(root.style.getPropertyValue('--field-type-col')).toBe('min(240px, 18cqw)')
    expect(useUIStore.getState().fieldColumnWidths.request.type).toBeUndefined()

    fireEvent.pointerUp(handle, { clientX: 180, pointerId: 1 })
    expect(useUIStore.getState().fieldColumnWidths.request.type).toBe(240)
  })

  it('clamps a width to the column bounds', async () => {
    const user = userEvent.setup()
    renderTable()
    useUIStore.getState().setFieldColumnWidth('request', 'name', 630)
    screen.getByRole('separator', { name: 'Resize Field column' }).focus()
    await user.keyboard('{Shift>}{ArrowRight}{/Shift}')
    expect(useUIStore.getState().fieldColumnWidths.request.name).toBe(640)
  })
})

describe('FieldName', () => {
  it('keeps the full name readable and offers a line break after each word boundary', () => {
    const { container } = render(<FieldName name="contracted_category.landlordId" />)
    expect(screen.getByText('contracted_category.landlordId')).toBeInTheDocument()
    // contracted_ · category. · landlord · Id
    expect(container.querySelectorAll('wbr')).toHaveLength(3)
  })
})
