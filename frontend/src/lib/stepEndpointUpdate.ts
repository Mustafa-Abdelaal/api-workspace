import { splitStepUrl, stepEndpointDivergence } from '@/lib/stepDraft'
import type { Endpoint } from '@/types/endpoint'
import type { StepDraft } from '@/lib/stepDraft'

/** The fields of a step that diverge from its bound endpoint, copied back onto the step —
 * and nothing else: body, headers, label, assertions, extractions, query rows, path params,
 * thread count and Run as keep the user's own values. `{}` when the step already matches. */
export function stepPatchFromEndpoint(step: StepDraft, endpoint: Endpoint): Partial<StepDraft> {
  const patch: Partial<StepDraft> = {}
  for (const field of stepEndpointDivergence(step, endpoint)) {
    switch (field) {
      case 'method':
        patch.method = endpoint.method
        break
      case 'URL':
        patch.url = splitStepUrl(endpoint.path).url
        break
      case 'auth':
        patch.authType = endpoint.auth_type
        patch.authConfig = endpoint.auth_config
        break
    }
  }
  return patch
}
