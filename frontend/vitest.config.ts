import { defineConfig } from 'vitest/config'
import { searchForWorkspaceRoot } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import fs from 'fs'

// A file that calls vi.mock() or vi.doMock() only gets its mock if the mocked module has not been loaded yet, and in a
// worker that runs other files first (isolate: false) it may have been: the test then passes or fails
// depending on which files shared its worker. Those files get their own environment instead; every
// other file shares one per worker. Found by scanning, so a new file with vi.mock() needs no entry.
function testFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : testFiles(full)
    return /\.test\.tsx?$/.test(entry.name) ? [full] : []
  })
}
const mockingFiles = testFiles(path.resolve(__dirname, 'src'))
  .filter((file) => /\bvi\.(do)?[mM]ock\s*\(/.test(fs.readFileSync(file, 'utf8')))
  .map((file) => path.relative(__dirname, file).split(path.sep).join('/'))

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    passWithNoTests: true,
    // Node 25+ defines its own global localStorage (undefined without --localstorage-file), which hides jsdom's. Older Node refuses the flag.
    execArgv: Number(process.versions.node.split('.')[0]) >= 25 ? ['--no-webstorage'] : [],
    // Default 5s; page-level tests pass in ~1-2s alone but exceeded 5s under full-suite CPU load.
    testTimeout: 15000,
    exclude: ['**/node_modules/**', 'tests/e2e/**'],
    projects: [
      {
        // One jsdom per worker instead of one per file (booting it is ~3 s of the ~4 s a typical file
        // takes); src/test/setup.ts resets what files could share. VITEST_ISOLATE=1 gives every file
        // its own again, to tell a shared-state failure from a real one.
        extends: true,
        test: {
          name: 'shared',
          isolate: process.env.VITEST_ISOLATE === '1',
          exclude: ['**/node_modules/**', 'tests/e2e/**', ...mockingFiles],
        },
      },
      { extends: true, test: { name: 'isolated', include: mockingFiles } },
    ],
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
