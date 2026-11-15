import { Button } from '@/components/ui/button'
import { useLoginSwitch } from '@/hooks/useLoginSwitch'

interface RecordedLoginMismatchProps {
  projectId: string
  areaId: string
  recordedName: string | null
  activeName: string | null
}

/**
 * Shown on a History tab's Auth tab when the login the row was recorded with differs from the
 * login currently active in the endpoint's governing area: an amber dot ("Recorded with X") and,
 * when that login still exists there, a **Use X** button that switches to it. Renders nothing
 * otherwise (no recorded name, equal names, areas not loaded yet, or a mode where the login is
 * not what is sent — the caller gates that).
 */
export function RecordedLoginMismatch({ projectId, areaId, recordedName, activeName }: RecordedLoginMismatchProps) {
  const { areas, switchTo } = useLoginSwitch(projectId)

  if (!recordedName || !activeName || recordedName === activeName) return null

  const area = areas.find((a) => a.id === areaId)
  const login = area?.logins.find((l) => l.name === recordedName)

  return (
    <span className="inline-flex items-center gap-1">
      <span
        className="inline-block h-1.5 w-1.5 rounded-full bg-amber-500 align-middle"
        title={`Recorded with ${recordedName}`}
      >
        <span className="sr-only">Recorded with {recordedName}</span>
      </span>
      {login && (
        <Button
          variant="ghost"
          size="xs"
          className="h-6 px-1 text-xs"
          aria-label={`Use ${recordedName}`}
          onClick={() => { void switchTo(login) }}
        >
          Use {recordedName}
        </Button>
      )}
    </span>
  )
}