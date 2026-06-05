import {useEffect, useReducer} from 'react'
import {useAuthStore} from '@/lib/authStore'

export function useHasHydrated(): boolean {
  const [, forceUpdate] = useReducer((x: number) => x + 1, 0)

  useEffect(() => {
    // onFinishHydration fires once when the persist middleware completes
    // rehydrating from localStorage. We force a re-render so that any
    // query gated on hasHydrated() picks up the now-available token.
      return useAuthStore.persist.onFinishHydration(() => {
        forceUpdate()
    })
  }, [])

  return useAuthStore.persist.hasHydrated()
}
