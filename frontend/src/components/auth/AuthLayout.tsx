import type { ReactNode } from 'react'

interface AuthLayoutProps {
  children: ReactNode
}

export function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-background px-4">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,oklch(0.55_0.05_247_/_10%),transparent_60%)] dark:bg-[radial-gradient(circle_at_50%_0%,oklch(0.55_0.05_247_/_14%),transparent_60%)]"
      />
      <div className="relative mb-7 flex flex-col items-center gap-1">
        <span className="font-mono text-sm font-bold tracking-[0.18em] text-foreground uppercase">
          Postboy
        </span>
        <span className="text-xs text-muted-foreground">Contract-first API workspace</span>
      </div>
      <div className="relative w-full max-w-[340px]">{children}</div>
    </div>
  )
}
