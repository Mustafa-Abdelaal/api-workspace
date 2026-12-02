import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { playEffect } from '@/lib/sakuga'
import { ImportEntrypointDialog } from './ImportEntrypointDialog'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))
vi.mock('sonner', () => ({ toast: { warning: vi.fn(), success: vi.fn(), error: vi.fn() } }))

function calls(kind: string) {
  return vi.mocked(playEffect).mock.calls.filter((call) => call[1] === kind)
}

function drop(...names: string[]) {
  const zone = screen.getByRole('region', { name: 'Drop zone' })
  const files = names.map((name) => new File(['{}'], name, { type: 'application/json' }))
  fireEvent.drop(zone, { dataTransfer: { files, items: [], types: ['Files'] } })
  return zone
}

describe('ImportEntrypointDialog anime effects', () => {
  beforeEach(() => {
    vi.mocked(playEffect).mockClear()
    renderWithProviders(<ImportEntrypointDialog open onOpenChange={vi.fn()} onFileSelected={vi.fn()} />)
  })

  it('file-drop plays on the drop zone when a .json file is dropped', () => {
    const zone = drop('collection.json')
    expect(calls('file-drop')).toHaveLength(1)
    expect(calls('file-drop')[0][0]).toBe(zone)
  })

  it('plays once for a drop of several files', () => {
    drop('a.json', 'b.json')
    expect(calls('file-drop')).toHaveLength(1)
  })

  it('stays quiet for a drop with no .json file, which only names what it left out', () => {
    drop('notes.txt')
    expect(calls('file-drop')).toHaveLength(0)
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('stays quiet when the file comes from Browse files', () => {
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(['{}'], 'collection.json')] } })
    expect(calls('file-drop')).toHaveLength(0)
  })
})
