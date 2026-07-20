import type { ReactNode } from 'react'

interface AuthLayoutProps {
  children: ReactNode
}

export function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <div className="flex min-h-screen flex-col items-center bg-background px-4 pt-[15vh]">
      <div className="mb-7 flex flex-col items-center gap-1">
        <span className="font-mono text-sm font-bold tracking-[0.18em] text-foreground uppercase">
          Postboy
        </span>
        <span className="text-xs text-muted-foreground">Contract-first API workspace</span>
      </div>
      <div className="w-full max-w-[340px]">{children}</div>
    </div>
  )
}
