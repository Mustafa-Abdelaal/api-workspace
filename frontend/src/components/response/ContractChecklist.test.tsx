import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ContractChecklist } from './ContractChecklist'
import type { FieldChecklistEntry } from '@/types/drift'

function entry(overrides: Partial<FieldChecklistEntry> & Pick<FieldChecklistEntry, 'key' | 'status'>): FieldChecklistEntry {
  return {
    type: 'string',
    required: true,
    ...overrides,
  }
}

describe('ContractChecklist', () => {
  it('renders nothing when there are no entries', () => {
    const { container } = render(<ContractChecklist entries={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows a present, required field as Present', () => {
    render(<ContractChecklist entries={[entry({ key: 'id', status: 'present_valid' })]} />)
    expect(screen.getByText('id')).toBeInTheDocument()
    expect(screen.getByText('Present')).toBeInTheDocument()
  })

  it('shows a missing required field as Missing', () => {
    render(<ContractChecklist entries={[entry({ key: 'name', status: 'missing_required' })]} />)
    expect(screen.getByText('Missing')).toBeInTheDocument()
  })

  it('shows an absent optional field as "Not returned", distinct from a violation', () => {
    render(
      <ContractChecklist
        entries={[entry({ key: 'nickname', status: 'missing_optional', required: false })]}
      />,
    )
    expect(screen.getByText('Not returned')).toBeInTheDocument()
    expect(screen.getByText('optional')).toBeInTheDocument()
  })

  it('shows a present-but-invalid field as "Present — invalid"', () => {
    render(<ContractChecklist entries={[entry({ key: 'id', status: 'present_invalid' })]} />)
    expect(screen.getByText('Present — invalid')).toBeInTheDocument()
  })

  it('renders multiple entries independently (multi-field isolation)', () => {
    render(
      <ContractChecklist
        entries={[
          entry({ key: 'id', status: 'present_valid' }),
          entry({ key: 'nickname', status: 'missing_optional', required: false }),
        ]}
      />,
    )
    expect(screen.getByText('id')).toBeInTheDocument()
    expect(screen.getByText('nickname')).toBeInTheDocument()
    expect(screen.getByText('Present')).toBeInTheDocument()
    expect(screen.getByText('Not returned')).toBeInTheDocument()
  })
})
