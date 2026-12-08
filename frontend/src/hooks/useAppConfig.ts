import { useQuery } from '@tanstack/react-query'
import { BASE_URL } from '@/lib/api'

/** Login with iSupply (ADR 040); the URL and client id are null while it is off. */
export interface IamSsoConfig {
  enabled: boolean
  authorize_url: string | null
  client_id: string | null
}

interface ConfigResponse {
  registration_enabled: boolean
  iam_sso?: IamSsoConfig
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
