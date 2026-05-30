import { type ReactNode } from 'react'
import { render, renderHook, type RenderHookOptions, type RenderOptions } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, type MemoryRouterProps } from 'react-router-dom'

interface RenderWithProvidersOptions extends Omit<RenderOptions, 'wrapper'> {
  routerProps?: MemoryRouterProps
}

/**
 * Wraps the subject under test with a fresh QueryClient (no retries, instant
 * GC) and a MemoryRouter. Use this for page components and any component that
 * calls a query/mutation hook or renders a <Link> / <Navigate>.
 */
export function renderWithProviders(
  ui: ReactNode,
  { routerProps, ...renderOptions }: RenderWithProvidersOptions = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  })

  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter {...routerProps}>{children}</MemoryRouter>
      </QueryClientProvider>
    )
  }

  return { queryClient, ...render(ui, { wrapper: Wrapper, ...renderOptions }) }
}

/**
 * Wraps renderHook with a fresh QueryClient. Use for hooks that call TanStack
 * Query hooks internally (useQuery / useMutation). Returns the queryClient so
 * tests can call setQueryData to pre-populate cache before asserting.
 */
export function renderHookWithProviders<T>(
  hook: () => T,
  options: Omit<RenderHookOptions<unknown>, 'wrapper'> = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  })

  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  }

  return { queryClient, ...renderHook(hook, { wrapper: Wrapper, ...options }) }
}
