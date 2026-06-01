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
    <div className="flex min-h-screen flex-col items-center bg-background px-4 pt-[15vh]">
      <div className="mb-7 flex flex-col items-center gap-1">
        <span className="font-mono text-sm font-bold tracking-[0.18em] text-foreground uppercase">
          API Workspace
        </span>
        <span className="text-[11px] text-muted-foreground/60 tracking-wider">
          Contract-First
        </span>
      </div>
      <div className="w-full max-w-[340px]">{children}</div>
    </div>
  )
}
