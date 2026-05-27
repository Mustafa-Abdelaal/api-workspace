import type { ReactNode } from 'react'

interface AuthLayoutProps {
  children: ReactNode
}

/**
 * Full-screen centered shell for login and register pages.
 * Keeps both pages visually consistent without duplicating Tailwind.
 * Dark-first: relies on .dark class applied at the html/body level.
 */
export function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4">
      <div className="mb-5 flex items-center gap-2">
        <span className="font-mono text-[11px] font-semibold tracking-[0.2em] text-muted-foreground/60 uppercase">
          API Workspace
        </span>
      </div>
      <div className="w-full max-w-[340px]">{children}</div>
    </div>
  )
}
