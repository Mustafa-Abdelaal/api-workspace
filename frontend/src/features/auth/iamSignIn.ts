import type { IamSsoConfig } from '@/hooks/useAppConfig'
import { getSanctumDeviceName } from '@/lib/constants'
import { createPkceSecrets } from '@/lib/oauth2'
import { authorize, oauth2RedirectUri } from '@/lib/oauth2Authorize'
import type { AuthResponse } from '@/types/auth'
import { iamExchange } from './api'

/**
 * Login with iSupply (ADR 040): gets an authorization code from IAM with PKCE, then has the
 * server exchange it. The client never holds an IAM token.
 */
export async function signInWithIam(config: IamSsoConfig): Promise<AuthResponse> {
  if (!config.authorize_url || !config.client_id) throw new Error('Login with iSupply is not set up on this server')

  const redirectUri = oauth2RedirectUri()
  const { codeVerifier, codeChallenge, state } = await createPkceSecrets()
  const url = new URL(config.authorize_url)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', config.client_id)
  url.searchParams.set('redirect_uri', redirectUri)
  url.searchParams.set('scope', 'profile')
  url.searchParams.set('state', state)
  url.searchParams.set('code_challenge', codeChallenge)
  url.searchParams.set('code_challenge_method', 'S256')

  const result = await authorize(url.toString(), state, 'iam')
  if (!result.ok) throw new Error(result.error)

  return iamExchange({
    code: result.code,
    code_verifier: codeVerifier,
    redirect_uri: redirectUri,
    device_name: getSanctumDeviceName(),
  })
}
