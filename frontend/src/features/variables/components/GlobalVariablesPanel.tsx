import { X } from 'lucide-react'
import { useUIStore } from '@/lib/store'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export function GlobalVariablesPanel() {
  const globalVariables = useUIStore((s) => s.globalVariables)
  const addGlobalVariable = useUIStore((s) => s.addGlobalVariable)
  const updateGlobalVariable = useUIStore((s) => s.updateGlobalVariable)
  const removeGlobalVariable = useUIStore((s) => s.removeGlobalVariable)
  const toggleGlobalVariablesPanel = useUIStore((s) => s.toggleGlobalVariablesPanel)

  return (
    <aside
      className="w-64 shrink-0 border-l border-border flex flex-col overflow-hidden"
      aria-label="Global Variables"
    >
      {/* Header */}
      <div className="flex items-center h-9 px-3 border-b border-border shrink-0">
        <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide flex-1">
          Global Variables
        </span>
        <button
          className="h-6 w-6 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
          onClick={toggleGlobalVariablesPanel}
          aria-label="Close variables panel"
        >
          <X className="w-3 h-3" />
        </button>
      </div>

      {/* Variable rows */}
      <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1">
        {globalVariables.length === 0 && (
          <p className="text-xs text-muted-foreground px-1 py-2">
            No variables yet. Add one below.
          </p>
        )}
        {globalVariables.map((row) => (
          <div key={row.id} className="flex items-center gap-1">
            <Input
              className="flex-1 h-7 font-mono text-xs"
              placeholder="variable_name"
              value={row.key}
              onChange={(e) => updateGlobalVariable(row.id, { key: e.target.value })}
              aria-label="Variable name"
            />
            <Input
              className="flex-1 h-7 font-mono text-xs"
              placeholder="value"
              value={row.value}
              onChange={(e) => updateGlobalVariable(row.id, { value: e.target.value })}
              aria-label="Variable value"
            />
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive shrink-0"
              onClick={() => removeGlobalVariable(row.id)}
              aria-label="Remove variable"
            >
              <X className="w-3 h-3" />
            </Button>
          </div>
        ))}
      </div>

      {/* Footer */}
      <div className="px-2 pb-2 shrink-0">
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs text-muted-foreground w-full justify-start"
          onClick={addGlobalVariable}
        >
          + Add Variable
        </Button>
      </div>
    </aside>
  )
}
