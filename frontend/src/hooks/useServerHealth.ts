import { useQuery } from '@tanstack/react-query'
import { BASE_URL } from '@/lib/api'

interface HealthResponse {
  status: string
  db: 'ok' | 'error'
  timestamp: string
}

export function useServerHealth() {
  const query = useQuery({
    queryKey: ['server-health'],
    queryFn: async () => {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 90_000)
      try {
        const r = await fetch(`${BASE_URL}/health`, { signal: controller.signal })
        if (!r.ok) throw new Error('unhealthy')
        return r.json() as Promise<HealthResponse>
      } finally {
        clearTimeout(timeout)
      }
    },
    retry: false,
    staleTime: Infinity,
    refetchInterval: (q) => {
      if (q.state.status === 'success' && q.state.data?.db === 'ok') return false
      return 8_000
    },
  })

  const backendOnline = query.status === 'success'
  const dbOnline = backendOnline && query.data?.db === 'ok'

  return { ...query, backendOnline, dbOnline }
}
