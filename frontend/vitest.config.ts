import { defineConfig } from 'vitest/config'
import { searchForWorkspaceRoot } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    passWithNoTests: true,
    // Default 5s; page-level tests pass in ~1-2s alone but exceeded 5s under full-suite CPU load.
    testTimeout: 15000,
    exclude: ['**/node_modules/**', 'tests/e2e/**'],
  },
  server: {
    fs: {
      // The shared-copy masking cases live with the backend's tests so PHPUnit (whose container
      // mounts only backend/) can read them; sharedCopyRedaction.parity.test.ts reads the same file.
      allow: [searchForWorkspaceRoot(process.cwd()), path.resolve(__dirname, '../backend/tests/Fixtures')],
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
