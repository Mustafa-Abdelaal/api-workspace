import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  base: mode === 'electron' ? './' : '/',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    rolldownOptions: {
      output: {
        // Third-party code in its own long-cached chunks (UX-perf-no-route-splitting): an app
        // deploy then re-downloads only the app chunk, not React or the UI primitives.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom)[\\/]/, priority: 2 },
            { name: 'vendor', test: /node_modules[\\/]/, priority: 1 },
          ],
        },
      },
    },
  },
  server: {
    // Bind-mounted sources inside Docker (Windows hosts) don't emit file events: poll instead.
    watch: process.env.VITE_USE_POLLING === 'true' ? { usePolling: true } : undefined,
    proxy: {
      '/api': {
        // Docker's frontend service points this at the compose network (http://app:8000).
        target: process.env.VITE_PROXY_TARGET ?? 'http://localhost:8010',
        changeOrigin: true,
      },
    },
  },
}))
