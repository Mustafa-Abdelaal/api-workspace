import type { ApiError } from '@/lib/api'

/** What a sign-in form says when the server refuses it; over the attempt limit the server's own text is "Too Many Attempts." */
export function signInErrorMessage(error: ApiError): string {
  return error.status === 429 ? 'Too many tries. Wait 1 min.' : error.payload.message
}
