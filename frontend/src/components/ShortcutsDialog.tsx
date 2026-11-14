import { Keyboard } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

interface Shortcut {
  action: string
  mac: string
  win: string
}

const SHORTCUTS: Shortcut[] = [
  { action: 'Send request',           mac: '⌘↵',   win: 'Ctrl+↵' },
  { action: 'Send request (address field)', mac: '↵', win: 'Enter' },
  { action: 'Save endpoint',          mac: '⌘S',   win: 'Ctrl+S' },
  { action: 'Close active tab',       mac: '⌥W',   win: 'Alt+W' },
  { action: 'Reopen closed tab',       mac: '⌥⇧W',  win: 'Alt+Shift+W' },
  { action: 'Search endpoints',       mac: '⌘K',   win: 'Ctrl+K' },
  { action: 'Search everywhere',      mac: '⇧ ⇧',  win: 'Shift Shift' },
  { action: 'Search everywhere',      mac: '⌘⇧K',  win: 'Ctrl+Shift+K' },
  { action: 'Focus URL bar',          mac: '⌘L',   win: 'Ctrl+L' },
  { action: 'Toggle theme',           mac: '⌥⇧D',  win: 'Alt+Shift+D' },
  { action: 'Toggle Variables panel (not in a text field)', mac: '⌘⇧V',  win: 'Ctrl+Shift+V' },
  { action: 'Import from cURL',       mac: '⌘⇧U',  win: 'Ctrl+Shift+U' },
  { action: 'Copy as cURL',           mac: '⌘⇧C',  win: 'Ctrl+Shift+C' },
  { action: 'Edit as cURL',           mac: '⌘E',   win: 'Ctrl+E' },
  { action: 'Format request body',    mac: '⌘⇧F',  win: 'Ctrl+Shift+F' },
  { action: 'Cycle active environment', mac: '⌘⇧E', win: 'Ctrl+Shift+E' },
  { action: 'Cycle login (the area in the top bar)', mac: '⌥⇧L', win: 'Alt+Shift+L' },
  { action: 'Switch to tab 1–9',      mac: '⌘1–9', win: 'Ctrl+1–9' },
  { action: 'New project',            mac: '⌥⇧N',  win: 'Alt+Shift+N' },
  { action: 'Open Workflow panel',    mac: '⌘⇧S', win: 'Ctrl+Shift+S' },
  { action: 'Run active workflow',    mac: '⌘⇧R',  win: 'Ctrl+Shift+R' },
  { action: 'Keyboard shortcuts',     mac: '?',    win: '?' },
]

interface ShortcutsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function ShortcutsDialog({ open, onOpenChange }: ShortcutsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-sm font-semibold">
            <Keyboard size={14} className="text-muted-foreground" />
            Keyboard Shortcuts
          </DialogTitle>
        </DialogHeader>

        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border">
              <th className="text-left pb-1.5 text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
                Action
              </th>
              <th className="text-right pb-1.5 text-[10px] uppercase tracking-wide text-muted-foreground font-medium w-16">
                Mac
              </th>
              <th className="text-right pb-1.5 text-[10px] uppercase tracking-wide text-muted-foreground font-medium w-24">
                Win / Linux
              </th>
            </tr>
          </thead>
          <tbody>
            {SHORTCUTS.map(({ action, mac, win }) => (
              <tr key={action} className="border-b border-border/40 last:border-0">
                <td className="py-1.5 text-foreground">{action}</td>
                <td className="py-1.5 text-right font-mono text-muted-foreground">{mac}</td>
                <td className="py-1.5 text-right font-mono text-muted-foreground">{win}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DialogContent>
    </Dialog>
  )
}
