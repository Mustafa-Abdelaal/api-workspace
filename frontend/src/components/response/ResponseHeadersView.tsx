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
    <div className="overflow-auto max-h-72">
      <table className="w-full text-xs font-mono">
        <tbody>
          {entries.map(([key, value]) => (
            <tr key={key} className="border-b border-border/40 last:border-0">
              <td className="py-1 pr-3 text-muted-foreground whitespace-nowrap align-top">{key}</td>
              <td className="py-1 text-foreground break-all">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
