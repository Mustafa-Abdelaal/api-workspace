import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from '@/lib/queryClient'
import { OAUTH2_CALLBACK_PATH, publishOAuth2Callback } from '@/lib/oauth2Authorize'
import { OAuth2CallbackPage } from '@/pages/OAuth2CallbackPage'
import { installStaleChunkReload } from '@/lib/staleChunkReload'
import App from './App.tsx'
import './index.css'

installStaleChunkReload()

const root = createRoot(document.getElementById('root')!)

// The OAuth2 popup lands here (ADR 026 §5): hand the code to the waiting flow and close,
// without booting the app (no auth check, no routes).
if (window.location.pathname === OAUTH2_CALLBACK_PATH) {
  publishOAuth2Callback(window.location.search)
  root.render(
    <StrictMode>
      <OAuth2CallbackPage />
    </StrictMode>,
  )
  window.close()
} else {
  root.render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </StrictMode>,
  )
}
