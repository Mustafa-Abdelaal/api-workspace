import { toast } from 'sonner'
import { copyToClipboard } from '@/lib/clipboard'

/** The workspace address that opens one endpoint: the `?p=<project>&e=<endpoint>` format
 *  `pages/WorkspacePage.tsx` reads on load. */
export function endpointLink(projectId: string, endpointId: string): string {
  return `${window.location.origin}/workspace?p=${projectId}&e=${endpointId}`
}

/** Copies the endpoint's link and toasts "Link copied" once the browser accepted the write
 *  (a refused write toasts its own failure in `copyToClipboard`). */
export async function copyEndpointLink(projectId: string, endpointId: string): Promise<void> {
  if (await copyToClipboard(endpointLink(projectId, endpointId))) toast.success('Link copied')
}
