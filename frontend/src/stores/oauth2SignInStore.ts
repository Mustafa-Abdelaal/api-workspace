import { create } from 'zustand'

/** The OAuth2 Authorization Code sign-in waiting on the user, if any (ADR 026 §5). One flow
 *  runs at a time (`lib/oauth2Authorize.ts`), so every editor and request panel shows the
 *  same **Cancel**. Keyed by flow so a superseded flow ending can't clear a newer one. */
interface OAuth2SignInState {
  activeSignIn: string | null
  startSignIn: (flowId: string) => void
  endSignIn: (flowId: string) => void
}

export const useOAuth2SignInStore = create<OAuth2SignInState>((set) => ({
  activeSignIn: null,
  startSignIn: (flowId) => set({ activeSignIn: flowId }),
  endSignIn: (flowId) => set((s) => (s.activeSignIn === flowId ? { activeSignIn: null } : s)),
}))

export function resetOAuth2SignInStore() {
  useOAuth2SignInStore.setState({ activeSignIn: null })
}
