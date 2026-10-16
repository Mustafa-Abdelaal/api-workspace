import { Component, Suspense, type ReactNode } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { ChunkLoadError } from '@/hooks/useRetryableLazy'

interface Props {
  children: ReactNode
  /** What failed to load, as it reads in "Couldn't load {label}." */
  label: string
  /** Re-creates the lazy component (`useRetryableLazy`'s `retry`) before the boundary resets. */
  onRetry: () => void
  /** Shown while loading. Defaults to a panel skeleton; a dialog passes `null`. */
  fallback?: ReactNode
  /** Replaces the inline error panel, e.g. with a dialog for a lazily loaded dialog. */
  renderError?: (props: { message: string; retry: () => void }) => ReactNode
}

interface State {
  error: unknown
}

function LazyPanelFallback() {
  return (
    <div className="flex flex-col gap-2 p-4" aria-busy="true">
      <span className="sr-only">Loading…</span>
      <Skeleton className="h-5 w-48" />
      <Skeleton className="h-4 w-32" />
    </div>
  )
}

/**
 * Suspense plus a local error boundary for a lazily loaded panel (UX-perf-no-route-splitting).
 * A chunk that fails to load (`ChunkLoadError`, from `useRetryableLazy`) fails only this panel,
 * with a Try again that re-imports it, instead of taking the whole workspace down. Any other
 * error is rethrown so the existing tab/workspace boundaries handle it as before.
 */
export class LazyLoadBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: unknown): State {
    return { error }
  }

  retry = () => {
    this.props.onRetry()
    this.setState({ error: null })
  }

  render() {
    const { error } = this.state
    if (error) {
      if (!(error instanceof ChunkLoadError)) throw error
      const message = `Couldn't load ${this.props.label}. Check your connection, or reload the page if the app was just updated.`
      if (this.props.renderError) return this.props.renderError({ message, retry: this.retry })
      return (
        <div className="flex flex-col items-center justify-center py-12 gap-2 text-xs text-muted-foreground" role="alert">
          <span>{message}</span>
          <button
            className="h-7 px-3 text-xs border border-border rounded-md hover:bg-muted/50 transition-colors"
            onClick={this.retry}
          >
            Try again
          </button>
        </div>
      )
    }
    const fallback = this.props.fallback === undefined ? <LazyPanelFallback /> : this.props.fallback
    return <Suspense fallback={fallback}>{this.props.children}</Suspense>
  }
}
