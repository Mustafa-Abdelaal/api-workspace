import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LazyLoadBoundary } from './LazyLoadBoundary'
import { useRetryableLazy } from '@/hooks/useRetryableLazy'
import { TabErrorBoundary } from '@/components/TabErrorBoundary'

function Panel() {
  return <div>Panel content</div>
}

function Harness({ load }: { load: () => Promise<{ default: typeof Panel }> }) {
  const [LazyPanel, retry] = useRetryableLazy(load)
  return (
    <LazyLoadBoundary label="the Variables panel" onRetry={retry}>
      <LazyPanel />
    </LazyLoadBoundary>
  )
}

describe('LazyLoadBoundary', () => {
  it('shows an announced loading state, then the panel', async () => {
    let resolve!: (m: { default: typeof Panel }) => void
    const load = () => new Promise<{ default: typeof Panel }>((r) => { resolve = r })
    render(<Harness load={load} />)

    const busy = screen.getByText('Loading…').parentElement
    expect(busy).toHaveAttribute('aria-busy', 'true')

    resolve({ default: Panel })
    expect(await screen.findByText('Panel content')).toBeInTheDocument()
  })

  it('fails only the panel when its chunk cannot load, and Try again re-imports it', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const user = userEvent.setup()
    const load = vi
      .fn<() => Promise<{ default: typeof Panel }>>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module'))
      .mockResolvedValue({ default: Panel })
    render(<Harness load={load} />)

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load the Variables panel.")

    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('Panel content')).toBeInTheDocument()
    expect(load).toHaveBeenCalledTimes(2)
    consoleError.mockRestore()
  })

  it('rethrows an ordinary render error to the boundary above instead of blaming the connection', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    function Broken(): never {
      throw new Error('bug in the panel')
    }
    const load = () => Promise.resolve({ default: Broken })
    function BrokenHarness() {
      const [LazyBroken, retry] = useRetryableLazy(load)
      return (
        <LazyLoadBoundary label="the Variables panel" onRetry={retry}>
          <LazyBroken />
        </LazyLoadBoundary>
      )
    }
    render(
      <TabErrorBoundary>
        <BrokenHarness />
      </TabErrorBoundary>,
    )

    expect(await screen.findByText('This tab encountered an error.')).toBeInTheDocument()
    expect(screen.queryByText(/Couldn't load/)).not.toBeInTheDocument()
    consoleError.mockRestore()
  })

  it('renders a custom error view, e.g. a dialog, with a working retry', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const user = userEvent.setup()
    const load = vi
      .fn<() => Promise<{ default: typeof Panel }>>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module'))
      .mockResolvedValue({ default: Panel })
    function DialogHarness() {
      const [LazyPanel, retry] = useRetryableLazy(load)
      return (
        <LazyLoadBoundary
          label="the importer"
          onRetry={retry}
          fallback={null}
          renderError={({ message, retry: retryLoad }) => (
            <div>
              <p>{message}</p>
              <button onClick={retryLoad}>Retry import</button>
            </div>
          )}
        >
          <LazyPanel />
        </LazyLoadBoundary>
      )
    }
    render(<DialogHarness />)

    expect(screen.queryByText('Loading…')).not.toBeInTheDocument()
    expect(await screen.findByText(/Couldn't load the importer\./)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retry import' }))
    expect(await screen.findByText('Panel content')).toBeInTheDocument()
    consoleError.mockRestore()
  })
})
