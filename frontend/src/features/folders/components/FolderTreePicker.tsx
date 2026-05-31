import { useState } from 'react'
import { ChevronRight, ChevronDown, Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Popover, PopoverTrigger, PopoverClose, PopoverContent } from '@/components/ui/popover'
import type { Folder } from '@/types/folder'

interface FolderTreePickerProps {
  folders: Folder[]
  value: string | null
  onChange: (folderId: string | null) => void
  disabled?: boolean
}

function getFolderLabel(folderId: string | null, folders: Folder[]): string {
  if (!folderId) return 'None (root)'
  const folder = folders.find((f) => f.id === folderId)
  if (!folder) return 'None (root)'
  if (folder.parent_id) {
    const parent = folders.find((f) => f.id === folder.parent_id)
    return parent ? `${parent.name} / ${folder.name}` : folder.name
  }
  return folder.name
}

interface FolderItemProps {
  folder: Folder
  subFolders: Folder[]
  selectedId: string | null
  onSelect: (id: string | null) => void
  depth?: number
}

function FolderItem({ folder, subFolders, selectedId, onSelect, depth = 0 }: FolderItemProps) {
  const [expanded, setExpanded] = useState(
    subFolders.length > 0 && subFolders.some((sf) => sf.id === selectedId),
  )
  const isSelected = selectedId === folder.id
  const hasChildren = subFolders.length > 0

  return (
    <div>
      <div
        className={cn(
          'flex h-7 cursor-default items-center gap-1.5 rounded-md px-2 text-xs',
          'hover:bg-accent hover:text-accent-foreground',
          isSelected && 'bg-accent text-accent-foreground',
        )}
        style={{ paddingLeft: depth > 0 ? `${8 + depth * 12}px` : undefined }}
        role="option"
        aria-selected={isSelected}
        onClick={() => onSelect(folder.id)}
      >
        {hasChildren ? (
          <button
            className="shrink-0 text-muted-foreground hover:text-foreground"
            onClick={(e) => { e.stopPropagation(); setExpanded((v) => !v) }}
            aria-label={expanded ? 'Collapse' : 'Expand'}
          >
            {expanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
          </button>
        ) : (
          <span className="w-[11px] shrink-0" />
        )}
        <span className="flex-1 truncate">{folder.name}</span>
        {isSelected && <Check size={11} className="shrink-0 text-muted-foreground" />}
      </div>

      {expanded && subFolders.length > 0 && (
        <div>
          {subFolders.map((sub) => (
            <FolderItem
              key={sub.id}
              folder={sub}
              subFolders={[]}
              selectedId={selectedId}
              onSelect={onSelect}
              depth={depth + 1}
            />
          ))}
        </div>
      )}
    </div>
  )
}

export function FolderTreePicker({ folders, value, onChange, disabled }: FolderTreePickerProps) {
  const [open, setOpen] = useState(false)

  const rootFolders = folders
    .filter((f) => f.parent_id === null)
    .sort((a, b) => a.order - b.order)

  const subFoldersOf = (parentId: string) =>
    folders.filter((f) => f.parent_id === parentId).sort((a, b) => a.order - b.order)

  function handleSelect(folderId: string | null) {
    onChange(folderId)
    setOpen(false)
  }

  const label = getFolderLabel(value, folders)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={disabled}
        className={cn(
          'flex h-8 w-full items-center justify-between gap-2 rounded-lg border border-input bg-transparent px-2.5 py-2 text-xs',
          'whitespace-nowrap transition-colors outline-none select-none',
          'focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50',
          'disabled:cursor-not-allowed disabled:opacity-50',
          'dark:bg-input/30 dark:hover:bg-input/50',
          !value && 'text-muted-foreground',
        )}
        aria-label="Select folder"
      >
        <span className="flex-1 truncate text-left">{label}</span>
        <ChevronDown size={14} className="shrink-0 text-muted-foreground" />
      </PopoverTrigger>

      <PopoverContent
        className="w-(--anchor-width) max-h-60 overflow-y-auto p-1"
        align="start"
        side="bottom"
        sideOffset={4}
      >
        {/* None (root) option */}
        <PopoverClose
          render={
            <div
              className={cn(
                'flex h-7 cursor-default items-center gap-1.5 rounded-md px-2 text-xs',
                'hover:bg-accent hover:text-accent-foreground',
                !value && 'bg-accent text-accent-foreground',
              )}
              role="option"
              aria-selected={!value}
              onClick={() => handleSelect(null)}
            />
          }
        >
          <span className="w-[11px] shrink-0" />
          <span className="flex-1 truncate text-muted-foreground">None (root)</span>
          {!value && <Check size={11} className="shrink-0 text-muted-foreground" />}
        </PopoverClose>

        {rootFolders.map((folder) => (
          <FolderItem
            key={folder.id}
            folder={folder}
            subFolders={subFoldersOf(folder.id)}
            selectedId={value}
            onSelect={handleSelect}
          />
        ))}
      </PopoverContent>
    </Popover>
  )
}
