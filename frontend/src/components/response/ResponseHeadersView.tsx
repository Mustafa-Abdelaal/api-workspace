import { CopyValueButton } from '@/components/CopyValueButton'

interface ResponseHeadersViewProps {
  headers: Record<string, string>
}

export function ResponseHeadersView({ headers }: ResponseHeadersViewProps) {
  const entries = Object.entries(headers)

  if (entries.length === 0) {
    return (
      <span className="text-xs text-muted-foreground">No response headers captured.</span>
    )
  }

  return (
    <div className="overflow-auto flex-1 min-h-24">
      <table className="w-full text-xs font-mono table-fixed">
        <colgroup>
          <col className="w-[35%]" />
          <col className="w-[65%]" />
        </colgroup>
        <tbody>
          {entries.map(([key, value]) => (
            <tr key={key} className="group border-b border-border/40 last:border-0">
              <td className="py-1 pr-3 text-muted-foreground whitespace-nowrap truncate" title={key}>{key}</td>
              <td className="py-1 text-foreground whitespace-nowrap overflow-hidden">
                <div className="flex items-center gap-1 min-w-0" title={value}>
                  <span className="truncate">{value}</span>
                  <CopyValueButton value={value} />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
