/**
 * The browser build's OAuth2 redirect target (ADR 026 §5). `main.tsx` renders it in place
 * of the app: the callback is posted to the waiting flow before this renders, and the popup
 * then closes itself. It stays up only when the browser won't let the page close its window.
 */
export function OAuth2CallbackPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
      <p className="text-sm text-muted-foreground">Sign-in finished. You can close this window.</p>
    </main>
  )
}
