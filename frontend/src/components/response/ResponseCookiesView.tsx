import { CopyValueButton } from '@/components/CopyValueButton'
import type { ParsedCookie } from '@/lib/parseSetCookie'

interface ResponseCookiesViewProps {
  cookies: ParsedCookie[]
}

const COLUMNS = ['Name', 'Value', 'Domain', 'Path', 'Expires', 'Secure', 'HttpOnly', 'SameSite']

/** The cookies a response set, one row each. Shown as sent: it is the user's own response, so nothing is masked. */
export function ResponseCookiesView({ cookies }: ResponseCookiesViewProps) {
  if (cookies.length === 0) {
    return <span className="text-xs text-muted-foreground">No cookies set.</span>
  }

  return (
    <div className="overflow-auto flex-1 min-h-24">
      <table className="w-full text-xs font-mono">
        <thead>
          <tr className="border-b border-border text-left text-muted-foreground">
            {COLUMNS.map((column) => (
              <th key={column} scope="col" className="py-1 pr-3 font-medium whitespace-nowrap">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cookies.map((cookie, index) => (
            <tr key={`${cookie.name}-${index}`} className="group border-b border-border/40 last:border-0">
              <td className="py-1 pr-3 text-foreground whitespace-nowrap">{cookie.name}</td>
              <td className="py-1 pr-3 text-foreground max-w-48">
                <div className="flex items-center gap-1 min-w-0" title={cookie.value}>
                  <span className="truncate">{cookie.value}</span>
                  <CopyValueButton value={cookie.value} label="cookie value" />
                </div>
              </td>
              <td className="py-1 pr-3 text-muted-foreground whitespace-nowrap">{cookie.domain ?? '—'}</td>
              <td className="py-1 pr-3 text-muted-foreground whitespace-nowrap">{cookie.path ?? '—'}</td>
              <td className="py-1 pr-3 text-muted-foreground whitespace-nowrap">{cookie.expires ?? 'Session'}</td>
              <td className="py-1 pr-3 text-muted-foreground">{cookie.secure ? 'Yes' : 'No'}</td>
              <td className="py-1 pr-3 text-muted-foreground">{cookie.httpOnly ? 'Yes' : 'No'}</td>
              <td className="py-1 text-muted-foreground">{cookie.sameSite ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
