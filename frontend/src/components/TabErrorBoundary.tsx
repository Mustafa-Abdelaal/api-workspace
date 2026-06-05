import { Component, type ReactNode } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
}

export class TabErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center py-12 gap-2 text-xs text-muted-foreground">
          <span>This tab encountered an error.</span>
          <button
            className="h-7 px-3 text-xs border border-border rounded-md hover:bg-muted/50 transition-colors"
            onClick={() => this.setState({ hasError: false })}
          >
            Close and reopen endpoint
          </button>
        </div>
      )
    }
    return this.props.children
  }
}
