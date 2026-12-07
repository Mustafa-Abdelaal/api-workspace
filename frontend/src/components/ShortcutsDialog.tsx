import { Fragment } from 'react'
import { Keyboard } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

interface Shortcut {
  action: string
  /** One or more keys that do it (each shown on its own, with "or" between). */
  mac: string[]
  win: string[]
  /** The key Postman uses for the same action, for people coming from it; `—` when it has none. */
  postman?: string
}

const SHORTCUTS: Shortcut[] = [
  { action: 'Send request',           mac: ['⌘↵'],   win: ['Ctrl+↵'], postman: 'Ctrl/⌘+↵' },
  { action: 'Send request (address field)', mac: ['↵'], win: ['Enter'] },
  { action: 'Save',                   mac: ['⌘S'],   win: ['Ctrl+S'], postman: 'Ctrl/⌘+S' },
  { action: 'Close active tab',       mac: ['⌥W'],   win: ['Alt+W'], postman: 'Ctrl/⌘+W' },
  { action: 'Reopen closed tab',       mac: ['⌥⇧W'],  win: ['Alt+Shift+W'], postman: 'Ctrl/⌘+Shift+T' },
  { action: 'New request',            mac: ['Search: New request'], win: ['Search: New request'], postman: 'Ctrl/⌘+T' },
  { action: 'Search endpoints',       mac: ['⌘K'],   win: ['Ctrl+K'], postman: 'Ctrl/⌘+K' },
  { action: 'Search everywhere',      mac: ['⇧ ⇧', '⌘⇧K'],  win: ['Shift Shift', 'Ctrl+Shift+K'], postman: 'Ctrl/⌘+K' },
  { action: 'Focus URL bar',          mac: ['⌘L'],   win: ['Ctrl+L'], postman: 'Ctrl/⌘+L' },
  { action: 'Toggle theme',           mac: ['⌥⇧D'],  win: ['Alt+Shift+D'] },
  { action: 'Toggle Variables panel (not in a text field)', mac: ['⌘⇧V'],  win: ['Ctrl+Shift+V'] },
  { action: 'Import Postman / OpenAPI', mac: ['⌘O'], win: ['Ctrl+O'], postman: 'Ctrl/⌘+O' },
  { action: 'Import from cURL',       mac: ['⌘⇧U'],  win: ['Ctrl+Shift+U'] },
  { action: 'Copy as cURL',           mac: ['⌘⇧C'],  win: ['Ctrl+Shift+C'] },
  { action: 'Edit as cURL',           mac: ['⌘E'],   win: ['Ctrl+E'] },
  { action: 'Format request body',    mac: ['⌘⇧F'],  win: ['Ctrl+Shift+F'], postman: 'Ctrl/⌘+B' },
  { action: 'Cycle active environment', mac: ['⌘⇧E'], win: ['Ctrl+Shift+E'] },
  { action: 'Cycle login (the area in the top bar)', mac: ['⌥⇧L'], win: ['Alt+Shift+L'] },
  { action: 'Switch to tab 1–9',      mac: ['⌘1–9'], win: ['Ctrl+1–9'], postman: 'Ctrl/⌘+1–8' },
  { action: 'Previous / next tab',    mac: ['⌥⇧[', '⌥⇧]'], win: ['Alt+Shift+[', 'Alt+Shift+]'], postman: 'Ctrl+Tab / ⇧⌘]' },
  { action: 'Split right',            mac: ['⌥⇧\\'], win: ['Alt+Shift+\\'] },
  { action: 'Split down',             mac: ['⌥⇧-'],  win: ['Alt+Shift+-'] },
  { action: 'Focus other pane',       mac: ['⌥⇧P'],  win: ['Alt+Shift+P'] },
  { action: 'Switch view: Run · Contract · Examples · History', mac: ['⌥⇧1–4'], win: ['Alt+Shift+1–4'] },
  { action: 'Full-screen response',   mac: ['⌥⇧F'],  win: ['Alt+Shift+F'] },
  { action: 'Next area (sidebar · request · response)', mac: ['⌥⇧J'], win: ['Alt+Shift+J'] },
  { action: 'New project',            mac: ['⌥⇧N'],  win: ['Alt+Shift+N'] },
  { action: 'New endpoint',           mac: ['⌥⇧E'],  win: ['Alt+Shift+E'] },
  { action: 'Open Workflow panel',    mac: ['⌘⇧S'], win: ['Ctrl+Shift+S'] },
  { action: 'Run active workflow',    mac: ['⌘⇧R'],  win: ['Ctrl+Shift+R'] },
  { action: 'Keyboard shortcuts',     mac: ['?'],    win: ['?'], postman: 'Ctrl/⌘+/' },
]

function Keys({ keys }: { keys: string[] }) {
  return (
    <>
      {keys.map((key, index) => (
        <Fragment key={key}>
          {index > 0 && <span className="px-1 font-sans">or</span>}
          <span>{key}</span>
        </Fragment>
      ))}
    </>
  )
}

interface ShortcutsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function ShortcutsDialog({ open, onOpenChange }: ShortcutsDialogProps) {
  const headingClass = 'pb-1.5 text-[10px] uppercase tracking-wide text-muted-foreground font-medium'
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-sm font-semibold">
            <Keyboard size={14} className="text-muted-foreground" />
            Keyboard Shortcuts
          </DialogTitle>
        </DialogHeader>

        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border">
              <th className={`text-left ${headingClass}`}>Action</th>
              <th className={`text-right ${headingClass}`}>Mac</th>
              <th className={`text-right ${headingClass}`}>Win / Linux</th>
              <th className={`text-right ${headingClass} w-24`}>In Postman</th>
            </tr>
          </thead>
          <tbody>
            {SHORTCUTS.map(({ action, mac, win, postman }) => (
              <tr key={action} className="border-b border-border/40 last:border-0">
                <td className="py-1.5 text-foreground">{action}</td>
                <td className="py-1.5 text-right font-mono text-muted-foreground">
                  <Keys keys={mac} />
                </td>
                <td className="py-1.5 text-right font-mono text-muted-foreground">
                  <Keys keys={win} />
                </td>
                <td className="py-1.5 text-right font-mono text-muted-foreground">{postman ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DialogContent>
    </Dialog>
  )
}
