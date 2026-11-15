import { useMemo } from 'react'
import { useUIStore } from '@/lib/store'
import type { WorkspaceTab } from '@/lib/store'
import { useExecutionStore } from '@/stores/executionStore'
import { useInheritedAuth } from '@/hooks/useInheritedAuth'
import { useEnvironmentBaseUrlEntries } from '@/hooks/useWorkflowBaseUrls'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import {
  defaultHistoryAuthMode,
  describeAuthSource,
  hostnameOf,
  originKeyOf,
  recordingHoldsHiddenCredential,
  type HistoryAuthMode,
} from '@/lib/historySettings'
import type { Endpoint } from '@/types/endpoint'

/**
 * The credential a History tab's Send carries, and everything the Auth tab and Send need to agree on it.
 * Nothing is chosen until the user picks (`chosen`); until then the tab works the default out from its
 * recording (`defaultHistoryAuthMode`): the current login when the recording's own credential is hidden.
 * The login is only sent to the address the request will really go to, and only when that is one of the
 * project's environments: the recorded address when its scheme, host and port are an environment's, or, with Current
 * environment on, the selected environment's own address when the swap really replaces the recorded one. A
 * recorded address on some other server (also with Current environment on, which keeps it) never receives it;
 * there `sendAuth` is `none` and `loginBlockedByAddress` says why.
 */
export function useHistoryAuth(tab: WorkspaceTab, endpoint: Endpoint | undefined) {
  const isHistoryTab = tab.type === 'history'
  const recorded = useExecutionStore((s) => (isHistoryTab ? s.recordedEntries[tab.id] : undefined))
  const chosen = useUIStore((s) => s.historyAuthModes[tab.id])
  const setChosen = useUIStore((s) => s.setHistoryAuthMode)
  const draftUrl = useUIStore((s) => s.requestDrafts[tab.id]?.url ?? '')
  const environmentSwapped = useUIStore((s) => isHistoryTab && (s.historySendModes[tab.id] ?? 'recorded') === 'current')
  const inherited = useInheritedAuth(tab.projectId, endpoint?.id)
  const { entries, settled, unknownEnvironmentIds } = useEnvironmentBaseUrlEntries(tab.projectId, isHistoryTab)

  const { environmentId: governingId } = useGoverningEnvironment(isHistoryTab ? tab.projectId : null)
  // Host names (what `swapAddress` matches on) and host-and-port pairs (what the login is judged by).
  const environmentHosts = useMemo(
    () => [...new Set(entries.map((e) => hostnameOf(e.baseUrl)).filter((host): host is string => host !== null))],
    [entries],
  )
  // Scheme, host and effective port of each environment: what the login is judged by (`http://` is not `https://`).
  const environmentOrigins = useMemo(
    () => [...new Set(entries.map((e) => originKeyOf(e.baseUrl)).filter((origin): origin is string => origin !== null))],
    [entries],
  )
  const hostsSettled = settled && unknownEnvironmentIds.length === 0

  // What the endpoint's own auth sends here: the active login for `inherit`, its own auth otherwise, nothing for No Auth.
  const loginSource = endpoint ? describeAuthSource(endpoint.auth_type, inherited) : null
  // The address Send goes to. Recorded: the tab's address as typed. Current environment: a path-only address and a
  // recorded address on an environment's host name both take the selected environment's Base URL (when it
  // resolves), exactly as `swapAddress` and the Base URL do; any other address is kept as it is.
  const origin = originKeyOf(draftUrl)
  const pathOnly = !/^[a-z][a-z0-9+.-]*:\/\//i.test(draftUrl) && !draftUrl.startsWith('{{')
  const selectedBaseResolves = entries.some((e) => e.environmentId === governingId)
  const swapReplaces = environmentSwapped && hostsSettled && selectedBaseResolves
    && (pathOnly || (hostnameOf(draftUrl) !== null && environmentHosts.includes(hostnameOf(draftUrl) as string)))
  const addressOwned = hostsSettled && (swapReplaces || (origin !== null && environmentOrigins.includes(origin)))
  const loginAvailable = loginSource !== null && addressOwned
  const hiddenCredential = recorded ? recordingHoldsHiddenCredential(recorded.request) : false

  const mode: HistoryAuthMode = chosen ?? defaultHistoryAuthMode({ hiddenCredential, loginAvailable })
  const sendAuth: HistoryAuthMode = mode === 'login' && !loginAvailable ? 'none' : mode

  return {
    /** What the Auth tab shows as selected. */
    mode,
    /** What Send carries: `mode`, except a login that cannot be sent to this address. */
    sendAuth,
    /** Whether the user picked it (false: it is the default). */
    chosen: chosen !== undefined,
    setMode: (next: HistoryAuthMode) => setChosen(tab.id, next),
    inherited,
    loginSource,
    loginAvailable,
    loginBlockedByAddress: loginSource !== null && !addressOwned,
    hiddenCredential,
    environmentHosts,
    /** The environments' origins the login may go to; empty until the environments have settled. */
    environmentOrigins: hostsSettled ? environmentOrigins : [],
    hostsSettled,
    /** The login name the History row was recorded with, or `null` when the row predates it or sent none. */
    recordedLoginName: recorded?.loginName ?? null,
  }
}
