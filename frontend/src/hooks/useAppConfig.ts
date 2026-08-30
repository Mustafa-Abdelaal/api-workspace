import { useQuery } from '@tanstack/react-query'
import { BASE_URL } from '@/lib/api'

interface ConfigResponse {
  registration_enabled: boolean
}

export function useAppConfig() {
  return useQuery({
    queryKey: ['app-config'],
    queryFn: async () => {
      const r = await fetch(`${BASE_URL}/config`)
      if (!r.ok) throw new Error('config fetch failed')
      return r.json() as Promise<ConfigResponse>
    },
    staleTime: Infinity,
  })
}
