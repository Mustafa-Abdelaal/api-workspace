import { create } from 'zustand'

/** The login switcher's session-only state (ADR 039 §5–6): which login is logging in right now,
 *  and the last failed attempt per login and environment, so the top bar and the command palette
 *  show the same **failed** status. Never persisted: a reload starts with no failures. */
interface LoginSwitchState {
  pendingLoginId: string | null
  /** `${loginId}:${environmentId ?? ''}` → why the last attempt failed. */
  failures: Record<string, string>
  setPending: (loginId: string | null) => void
  setFailure: (key: string, error: string | null) => void
}

export const loginFailureKey = (loginId: string, environmentId: string | null) => `${loginId}:${environmentId ?? ''}`

export const useLoginSwitchStore = create<LoginSwitchState>((set) => ({
  pendingLoginId: null,
  failures: {},
  setPending: (loginId) => set({ pendingLoginId: loginId }),
  setFailure: (key, error) =>
    set((s) => {
      if (error === null) {
        if (!(key in s.failures)) return s
        const rest = { ...s.failures }
        delete rest[key]
        return { failures: rest }
      }
      return { failures: { ...s.failures, [key]: error } }
    }),
}))

export function resetLoginSwitchStore() {
  useLoginSwitchStore.setState({ pendingLoginId: null, failures: {} })
}
