import { describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { HistoryLoadNote } from './HistoryLoadNote'
import type { RequestChangeLine } from '@/lib/requestChanges'

function change(kind: RequestChangeLine['kind'], label: string, from: string | null, to: string | null, hidden: RequestChangeLine['hidden'] = null): RequestChangeLine {
  return { kind, label, location: 'query', key: label, index: 0, from, to, hidden }
}

function kept(location: 'header' | 'query' | 'body', name: string, keptBy: RequestChangeLine['hidden']): RequestChangeLine {
  const noun = location === 'header' ? `${name} header` : location === 'query' ? `parameter ${name}` : `body field ${name}`
  return { kind: 'kept', label: noun, location, key: name, index: 0, from: null, to: null, hidden: keptBy, name }
}

describe('HistoryLoadNote', () => {
  it('lists two changes and states the count', () => {
    render(
      <HistoryLoadNote
        lines={[change('changed', 'Parameter page', '1', '2'), change('added', 'Header X-Trace', null, 'abc')]}
        pathWarnings={[]}
        hasResponse={false}
        lastStatus={null}
        onDismiss={vi.fn()}
      />,
    )
    expect(screen.getByText('Loaded from History: 2 changes.')).toBeInTheDocument()
    expect(screen.getByText('Parameter page: changed from 1 to 2')).toBeInTheDocument()
    expect(screen.getByText('Header X-Trace: added with the value abc')).toBeInTheDocument()
  })

  it('says "1 change" in the singular', () => {
    render(<HistoryLoadNote lines={[change('changed', 'Parameter page', '1', '2')]} pathWarnings={[]} hasResponse={false} lastStatus={null} onDismiss={vi.fn()} />)
    expect(screen.getByText('Loaded from History: 1 change.')).toBeInTheDocument()
  })

  it('shows only the kept lines, with a headline that says values were kept, when nothing changed', () => {
    render(
      <HistoryLoadNote
        lines={[kept('header', 'Authorization', 'login')]}
        pathWarnings={[]}
        hasResponse={true}
        lastStatus={200}
        onDismiss={vi.fn()}
      />,
    )
    expect(screen.getByText('Loaded from History: no changes, but some hidden values were kept.')).toBeInTheDocument()
    expect(screen.getByText("The Authorization header is hidden in History, so your current login is still used.")).toBeInTheDocument()
    expect(screen.queryByText('Nothing else was different.')).not.toBeInTheDocument()
    expect(screen.queryByText(/Your last Send got 401 Unauthorized/)).not.toBeInTheDocument()
  })

  it('says it matches exactly when there is nothing at all', () => {
    render(<HistoryLoadNote lines={[]} pathWarnings={[]} hasResponse={false} lastStatus={null} onDismiss={vi.fn()} />)
    expect(screen.getByText('Loaded from History. It matches your tab exactly, so nothing changed.')).toBeInTheDocument()
  })

  it('shows the 401 Log in again sentence only for a 401', () => {
    render(<HistoryLoadNote lines={[]} pathWarnings={[]} hasResponse={true} lastStatus={401} onDismiss={vi.fn()} />)
    expect(screen.getByText('Your last Send got 401 Unauthorized: if your login has expired, choose Log in again in the login menu at the top.')).toBeInTheDocument()
  })

  it('points the 401 hint at the Auth tab when the top-bar login menu is not shown (one login)', () => {
    render(<HistoryLoadNote lines={[]} pathWarnings={[]} hasResponse={true} lastStatus={401} loginSwitcherShown={false} onDismiss={vi.fn()} />)
    expect(screen.getByText(/open the Auth tab and choose Log in again from your login's name, or check its credentials in Project Settings → Auth/)).toBeInTheDocument()
    expect(screen.queryByText(/login menu at the top/)).not.toBeInTheDocument()
  })

  it('omits the 401 sentence for a non-401 status', () => {
    render(<HistoryLoadNote lines={[]} pathWarnings={[]} hasResponse={true} lastStatus={200} onDismiss={vi.fn()} />)
    expect(screen.queryByText(/Your last Send got 401 Unauthorized/)).not.toBeInTheDocument()
  })

  it('does not render the footer when there is no response', () => {
    render(<HistoryLoadNote lines={[]} pathWarnings={[]} hasResponse={false} lastStatus={null} onDismiss={vi.fn()} />)
    expect(screen.queryByText(/The response below is from your last Send/)).not.toBeInTheDocument()
  })

  it('renders the footer when the tab has a response', () => {
    render(<HistoryLoadNote lines={[]} pathWarnings={[]} hasResponse={true} lastStatus={200} onDismiss={vi.fn()} />)
    expect(screen.getByText('The response below is from your last Send. Nothing is sent until you press Send.')).toBeInTheDocument()
  })

  it('points the 401 hint at the Auth tab when the auth is not the login', () => {
    render(<HistoryLoadNote lines={[]} pathWarnings={[]} hasResponse={true} lastStatus={401} authIsLogin={false} onDismiss={vi.fn()} />)
    expect(screen.getByText('Your last Send got 401 Unauthorized: check the credentials in the Auth tab.')).toBeInTheDocument()
    expect(screen.queryByText(/Log in again/)).not.toBeInTheDocument()
  })

  it('names the kept list apart from the change list and scrolls both inside a capped area', () => {
    render(
      <HistoryLoadNote
        lines={[change('changed', 'Parameter page', '1', '2'), kept('header', 'Authorization', 'login')]}
        pathWarnings={[]}
        hasResponse={false}
        lastStatus={null}
        onDismiss={vi.fn()}
      />,
    )
    expect(screen.getByRole('list', { name: 'What changed' })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Kept from your tab' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'History load details' })).toHaveClass('max-h-40', 'overflow-y-auto')
  })

  it('shows each path warning', () => {
    render(
      <HistoryLoadNote
        lines={[]}
        pathWarnings={['This request was sent to a different path than the endpoint has now — loaded it with the current path.']}
        hasResponse={false}
        lastStatus={null}
        onDismiss={vi.fn()}
      />,
    )
    expect(screen.getByText('This request was sent to a different path than the endpoint has now — loaded it with the current path.')).toBeInTheDocument()
  })

  it('calls onDismiss once when the X is clicked', () => {
    const onDismiss = vi.fn()
    render(<HistoryLoadNote lines={[]} pathWarnings={[]} hasResponse={false} lastStatus={null} onDismiss={onDismiss} />)
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss the History load note' }))
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('focuses its root once for a new note and reports it', () => {
    const onFocused = vi.fn()
    render(<HistoryLoadNote lines={[]} pathWarnings={[]} hasResponse={false} lastStatus={null} autoFocus onFocused={onFocused} onDismiss={vi.fn()} />)
    expect(document.activeElement).toBe(screen.getByRole('status'))
    expect(onFocused).toHaveBeenCalledTimes(1)
  })

  it('does not take focus when it is not new', () => {
    render(<HistoryLoadNote lines={[]} pathWarnings={[]} hasResponse={false} lastStatus={null} onDismiss={vi.fn()} />)
    expect(document.activeElement).not.toBe(screen.getByRole('status'))
  })

  it('moves focus to the Request URL field on Dismiss', () => {
    render(
      <div>
        <input aria-label="Request URL" />
        <HistoryLoadNote lines={[]} pathWarnings={[]} hasResponse={false} lastStatus={null} onDismiss={vi.fn()} />
      </div>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss the History load note' }))
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Request URL' }))
  })
})
