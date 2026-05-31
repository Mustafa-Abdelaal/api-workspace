import { useRef, useState } from 'react'
import { Braces, Moon, Sun, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select'
import { useAuthStore } from '@/lib/authStore'
import { useLogout } from '@/features/auth/queries/useAuthMutations'
import { useUIStore } from '@/lib/store'
import { useEnvironmentList } from '@/features/variables/queries/useEnvironments'
import { ImportPreviewDialog } from '@/components/workspace/ImportPreviewDialog'

const NO_ENV_VALUE = '__none__'

export function TopBar() {
  const user = useAuthStore((s) => s.user)
  const { mutate: logout, isPending } = useLogout()

  const theme = useUIStore((s) => s.theme)
  const toggleTheme = useUIStore((s) => s.toggleTheme)

  const globalVariablesPanelOpen = useUIStore((s) => s.globalVariablesPanelOpen)
  const toggleGlobalVariablesPanel = useUIStore((s) => s.toggleGlobalVariablesPanel)

  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const activeEnvironmentId = useUIStore((s) => s.activeEnvironmentId)
  const setActiveEnvironment = useUIStore((s) => s.setActiveEnvironment)

  const { data: environments = [] } = useEnvironmentList(selectedProjectId)

  const [importOpen, setImportOpen] = useState(false)
  const [importFiles, setImportFiles] = useState<FileList | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const activeEnvName =
    activeEnvironmentId != null
      ? (environments.find((e) => e.id === activeEnvironmentId)?.name ?? 'No Environment')
      : 'No Environment'

  function handleEnvChange(value: string | null) {
    setActiveEnvironment(value == null || value === NO_ENV_VALUE ? null : value)
  }

  function handleUploadClick() {
    fileInputRef.current?.click()
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    if (!e.target.files?.length) return
    setImportFiles(e.target.files)
    setImportOpen(true)
    // Reset so the same file can be re-selected if the dialog is closed
    e.target.value = ''
  }

  function handleImportOpenChange(open: boolean) {
    setImportOpen(open)
    if (!open) setImportFiles(null)
  }

  return (
    <>
      <header className="h-9 shrink-0 border-b border-border bg-background flex items-center px-3 gap-3">
        <div className="flex items-baseline gap-2">
          <span className="font-mono text-xs font-bold tracking-widest text-foreground">
            API WORKSPACE
          </span>
          <span className="text-[10px] text-muted-foreground tracking-normal font-sans">
            Contract-First
          </span>
        </div>
        <div className="flex-1" />

        {/* Environment selector */}
        <Select value={activeEnvironmentId ?? NO_ENV_VALUE} onValueChange={handleEnvChange}>
          <SelectTrigger className="h-6 px-2 text-xs font-mono w-36 border-border" aria-label="Active environment">
            <span className="truncate">{activeEnvName}</span>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_ENV_VALUE} className="text-xs font-mono">No Environment</SelectItem>
            {environments.map((env) => (
              <SelectItem key={env.id} value={env.id} className="text-xs font-mono">
                {env.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Import collection */}
        <Button variant="ghost" size="sm"
          className="h-6 w-6 p-0 flex items-center justify-center text-muted-foreground hover:text-foreground"
          onClick={handleUploadClick}
          aria-label="Import Collection"
          title="Import Collection">
          <Upload size={14} />
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json"
          multiple
          className="hidden"
          aria-hidden="true"
          onChange={handleFileChange}
        />

        {/* Theme toggle */}
        <Button variant="ghost" size="sm"
          className="h-6 w-6 p-0 flex items-center justify-center text-muted-foreground hover:text-foreground"
          onClick={toggleTheme}
          aria-label="Toggle theme">
          {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
        </Button>

        {/* Variables panel toggle */}
        <Button variant="ghost" size="sm"
          className="h-6 w-6 p-0 flex items-center justify-center text-muted-foreground hover:text-foreground"
          onClick={toggleGlobalVariablesPanel}
          aria-label="Toggle variables panel"
          aria-pressed={globalVariablesPanelOpen}>
          <Braces size={14} />
        </Button>

        {user && (
          <span className="text-xs text-muted-foreground truncate max-w-[180px]">{user.email}</span>
        )}
        <Button variant="ghost" size="sm"
          className="h-6 px-2 text-xs text-muted-foreground hover:text-foreground"
          onClick={() => logout()} disabled={isPending} aria-label="Log out">
          {isPending ? 'Logging out…' : 'Log out'}
        </Button>
      </header>

      <ImportPreviewDialog
        open={importOpen}
        onOpenChange={handleImportOpenChange}
        initialFiles={importFiles}
      />
    </>
  )
}
