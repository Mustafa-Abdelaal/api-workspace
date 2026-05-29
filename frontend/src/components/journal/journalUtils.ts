export function statusColorClass(status: number): string {
  if (status === 0) return 'text-muted-foreground'
  if (status < 300) return 'text-green-400'
  if (status < 400) return 'text-blue-400'
  if (status < 500) return 'text-yellow-400'
  return 'text-red-400'
}

export function methodColorClass(method: string): string {
  switch (method.toUpperCase()) {
    case 'GET': return 'text-blue-400'
    case 'POST': return 'text-green-400'
    case 'PUT': return 'text-yellow-400'
    case 'PATCH': return 'text-orange-400'
    case 'DELETE': return 'text-red-400'
    default: return 'text-muted-foreground'
  }
}

export function formatTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString(undefined, { hour12: false })
  } catch {
    return iso
  }
}
