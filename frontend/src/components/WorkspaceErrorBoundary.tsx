import { Component, type ReactNode } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
}

export class WorkspaceErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center h-full gap-3 p-8 text-xs text-muted-foreground">
          <span className="font-medium text-foreground text-sm">Something went wrong in the workspace.</span>
          <button
            className="h-7 px-3 text-xs border border-border rounded-md hover:bg-muted/50 transition-colors"
            onClick={() => this.setState({ hasError: false })}
          >
            Reload workspace
          </button>
        </div>
      )
    }
    return this.props.children
  }
}
