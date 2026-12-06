"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"

import { cn } from "@/lib/utils"
import { playEffect } from "@/lib/sakuga"
import { Button } from "@/components/ui/button"
import { Maximize2Icon, Minimize2Icon, XIcon } from "lucide-react"

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        "fx-lite-backdrop fixed inset-0 isolate z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className
      )}
      {...props}
    />
  )
}

const MIN_DIALOG_WIDTH = 320
const MIN_DIALOG_HEIGHT = 240

type ResizeRect = { top: number; left: number; width: number; height: number }
type ResizeDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

const RESIZE_HANDLES: { dir: ResizeDir; className: string }[] = [
  { dir: 'n', className: 'top-0 inset-x-2 h-1.5 cursor-ns-resize' },
  { dir: 's', className: 'bottom-0 inset-x-2 h-1.5 cursor-ns-resize' },
  { dir: 'e', className: 'right-0 inset-y-2 w-1.5 cursor-ew-resize' },
  { dir: 'w', className: 'left-0 inset-y-2 w-1.5 cursor-ew-resize' },
  { dir: 'ne', className: 'top-0 right-0 h-3 w-3 cursor-nesw-resize' },
  { dir: 'nw', className: 'top-0 left-0 h-3 w-3 cursor-nwse-resize' },
  { dir: 'se', className: 'bottom-0 right-0 h-3 w-3 cursor-nwse-resize' },
  { dir: 'sw', className: 'bottom-0 left-0 h-3 w-3 cursor-nesw-resize' },
]

/**
 * Plays the anime effects of a dialog opening and closing (`dialog-open`, `dialog-close`), once
 * each, for every dialog built on DialogContent. It renders nothing and touches neither focus
 * nor markup. It sits inside the popup, so it mounts when the dialog opens (not when its parent
 * does) and a re-render of the content never replays anything. The popup stays mounted while it
 * fades out; Base UI marks that with `data-closed`, which is what the close effect waits for.
 * A dialog the parent unmounts outright has no popup left to draw on and plays nothing.
 */
function DialogEffects({ popupRef }: { popupRef: React.RefObject<HTMLDivElement | null> }) {
  // The ref outlives React StrictMode's second mount, so a development double mount still plays once.
  const opened = React.useRef(false)
  React.useEffect(() => {
    const popup = popupRef.current
    if (!popup) return
    if (!opened.current) {
      opened.current = true
      void playEffect(popup, "dialog-open")
    }
    let closed = popup.hasAttribute("data-closed")
    const watch = new MutationObserver(() => {
      const nowClosed = popup.hasAttribute("data-closed")
      if (nowClosed === closed) return
      closed = nowClosed
      // Opened again while it was still fading out counts as a fresh open.
      void playEffect(popup, nowClosed ? "dialog-close" : "dialog-open")
    })
    watch.observe(popup, { attributes: true, attributeFilter: ["data-closed"] })
    return () => watch.disconnect()
  }, [popupRef])
  return null
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  maximizable = false,
  resizable = false,
  defaultMaximized = false,
  effects = true,
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean
  maximizable?: boolean
  resizable?: boolean
  defaultMaximized?: boolean
  /** Play the anime open and close effects (default). Off for a dialog that has its own (Search everywhere) or that should stay plain (confirmations). */
  effects?: boolean
}) {
  const [isMaximized, setIsMaximized] = React.useState(maximizable && defaultMaximized)
  const [rect, setRect] = React.useState<ResizeRect | null>(null)
  const popupRef = React.useRef<HTMLDivElement>(null)

  function handleResizeStart(e: React.MouseEvent, dir: ResizeDir) {
    e.preventDefault()
    e.stopPropagation()
    const node = popupRef.current
    if (!node) return
    const start = node.getBoundingClientRect()
    const startX = e.clientX
    const startY = e.clientY

    function onMove(me: MouseEvent) {
      const dx = me.clientX - startX
      const dy = me.clientY - startY
      let { top, left, width, height } = start

      if (dir.includes('e')) width = start.width + dx
      if (dir.includes('s')) height = start.height + dy
      if (dir.includes('w')) {
        width = start.width - dx
        left = start.left + (start.width - width)
      }
      if (dir.includes('n')) {
        height = start.height - dy
        top = start.top + (start.height - height)
      }

      if (width < MIN_DIALOG_WIDTH) {
        if (dir.includes('w')) left -= MIN_DIALOG_WIDTH - width
        width = MIN_DIALOG_WIDTH
      }
      if (height < MIN_DIALOG_HEIGHT) {
        if (dir.includes('n')) top -= MIN_DIALOG_HEIGHT - height
        height = MIN_DIALOG_HEIGHT
      }
      width = Math.min(width, window.innerWidth - 16)
      height = Math.min(height, window.innerHeight - 16)

      setRect({ top, left, width, height })
    }

    function onUp() {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }

    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }

  const customSized = resizable && rect && !isMaximized

  // `max-w-none`/`max-h-none` alone aren't enough to cancel a caller's `sm:max-w-*`
  // (or larger) className — tailwind-merge only dedupes classes with the *same*
  // variant, so an unprefixed override and a `sm:`-prefixed one coexist in the
  // class list, and Tailwind emits responsive variants after the base utilities,
  // so the `sm:` rule keeps winning the cascade at sm+ widths. Inline `maxWidth`/
  // `maxHeight` always wins regardless of variant, so use that instead.
  const style: React.CSSProperties | undefined = customSized
    ? { top: rect.top, left: rect.left, width: rect.width, height: rect.height, maxWidth: 'none', maxHeight: 'none' }
    : isMaximized
      ? { maxWidth: 'none', maxHeight: 'none' }
      : undefined

  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        ref={popupRef}
        data-slot="dialog-content"
        data-maximized={isMaximized ? '' : undefined}
        style={style}
        className={cn(
          "group/dialog fixed top-1/2 left-1/2 z-50 grid content-start w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl bg-popover p-4 text-sm text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none sm:max-w-sm data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          className,
          customSized && "max-w-none max-h-none translate-x-0 translate-y-0",
          isMaximized && "top-4 right-4 bottom-4 left-4 h-auto w-auto max-w-none max-h-none translate-x-0 translate-y-0"
        )}
        {...props}
      >
        {effects && <DialogEffects popupRef={popupRef} />}
        {children}
        {resizable && !isMaximized && RESIZE_HANDLES.map(({ dir, className: handleClassName }) => (
          <div
            key={dir}
            data-slot="dialog-resize-handle"
            data-direction={dir}
            onMouseDown={(e) => handleResizeStart(e, dir)}
            className={cn('absolute z-10', handleClassName)}
            aria-hidden
          />
        ))}
        {(showCloseButton || maximizable) && (
          <div className="absolute top-2 right-2 flex items-center gap-1">
            {maximizable && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => { setIsMaximized((v) => !v); setRect(null) }}
              >
                {isMaximized ? <Minimize2Icon /> : <Maximize2Icon />}
                <span className="sr-only">{isMaximized ? "Restore" : "Maximize"}</span>
              </Button>
            )}
            {showCloseButton && (
              <DialogPrimitive.Close
                data-slot="dialog-close"
                render={<Button variant="ghost" size="icon-sm" />}
              >
                <XIcon />
                <span className="sr-only">Close</span>
              </DialogPrimitive.Close>
            )}
          </div>
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close render={<Button variant="outline" />}>
          Close
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        "font-heading text-base leading-none font-medium",
        className
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
