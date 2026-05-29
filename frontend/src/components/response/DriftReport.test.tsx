import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { DriftReport } from './DriftReport'
import type { DriftViolation } from '@/types/drift'

describe('DriftReport', () => {
  // ── Empty / hidden ────────────────────────────────────────────────────────────

  it('renders nothing when violations array is empty', () => {
    const { container } = render(<DriftReport violations={[]} />)
    expect(container.firstChild).toBeNull()
  })

  // ── Summary count ─────────────────────────────────────────────────────────────

  it('shows singular "violation" for exactly one violation', () => {
    const violations: DriftViolation[] = [{ key: 'id', type: 'missing_required' }]
    render(<DriftReport violations={violations} />)
    expect(screen.getByText('1 drift violation')).toBeInTheDocument()
  })

  it('shows plural "violations" for more than one violation', () => {
    const violations: DriftViolation[] = [
      { key: 'id', type: 'missing_required' },
      { key: 'name', type: 'type_mismatch', expected: 'string', actual: 'number' },
    ]
    render(<DriftReport violations={violations} />)
    expect(screen.getByText('2 drift violations')).toBeInTheDocument()
  })

  it('has the drift violations aria-label for accessibility', () => {
    render(<DriftReport violations={[{ key: 'id', type: 'missing_required' }]} />)
    expect(screen.getByLabelText('Drift violations')).toBeInTheDocument()
  })

  // ── Violation type labels ─────────────────────────────────────────────────────

  it('displays "Missing Required" for missing_required type', () => {
    render(<DriftReport violations={[{ key: 'id', type: 'missing_required' }]} />)
    expect(screen.getByText('Missing Required')).toBeInTheDocument()
  })

  it('displays "Type Mismatch" for type_mismatch type', () => {
    render(
      <DriftReport
        violations={[{ key: 'score', type: 'type_mismatch', expected: 'number', actual: 'string' }]}
      />,
    )
    expect(screen.getByText('Type Mismatch')).toBeInTheDocument()
  })

  it('displays "Nullable Violation" for nullable_violation type', () => {
    render(
      <DriftReport
        violations={[{ key: 'name', type: 'nullable_violation', expected: 'non-null', actual: 'null' }]}
      />,
    )
    expect(screen.getByText('Nullable Violation')).toBeInTheDocument()
  })

  it('displays "Enum Breach" for enum_breach type', () => {
    render(
      <DriftReport
        violations={[{ key: 'role', type: 'enum_breach', expected: 'admin | user', actual: 'superuser' }]}
      />,
    )
    expect(screen.getByText('Enum Breach')).toBeInTheDocument()
  })

  // ── Field key and expected/actual ─────────────────────────────────────────────

  it('renders the field key name', () => {
    render(<DriftReport violations={[{ key: 'email', type: 'missing_required' }]} />)
    expect(screen.getByText('email')).toBeInTheDocument()
  })

  it('renders expected and actual when both are present', () => {
    render(
      <DriftReport
        violations={[{ key: 'score', type: 'type_mismatch', expected: 'number', actual: 'string' }]}
      />,
    )
    expect(screen.getByText('number')).toBeInTheDocument()
    expect(screen.getByText('string')).toBeInTheDocument()
  })

  it('omits expected/actual line when they are undefined', () => {
    render(<DriftReport violations={[{ key: 'id', type: 'missing_required' }]} />)
    expect(screen.queryByText('expected')).not.toBeInTheDocument()
  })

  // ── Multiple violations ───────────────────────────────────────────────────────

  it('renders all violation rows', () => {
    const violations: DriftViolation[] = [
      { key: 'id', type: 'missing_required' },
      { key: 'role', type: 'enum_breach', expected: 'admin | user', actual: 'superuser' },
      { key: 'count', type: 'type_mismatch', expected: 'integer', actual: 'string' },
    ]
    render(<DriftReport violations={violations} />)
    expect(screen.getByText('id')).toBeInTheDocument()
    expect(screen.getByText('role')).toBeInTheDocument()
    expect(screen.getByText('count')).toBeInTheDocument()
  })
})
