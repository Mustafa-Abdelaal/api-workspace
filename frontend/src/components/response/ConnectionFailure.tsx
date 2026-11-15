import { InfoTip } from '@/components/InfoTip'

export function ConnectionFailure() {
  return (
    <>
      <span className="font-mono font-medium text-red-700 dark:text-red-400">Could not connect</span>
      <ul className="flex flex-col gap-1">
        <li className="flex items-center gap-1 text-muted-foreground">
          Server unreachable
          <InfoTip label="server unreachable">
            Nothing answered at this address: the server is down, the address is wrong, or you are offline.
          </InfoTip>
        </li>
        <li className="flex items-center gap-1 text-muted-foreground">
          Blocked by the browser (CORS)
          <InfoTip label="browser block">
            The browser stopped the request because the server does not allow this page to call it. The Postboy desktop app does not have this restriction.
          </InfoTip>
        </li>
      </ul>
    </>
  )
}