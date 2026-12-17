// W1 lab only (not committed): the three lib files' own tests, for a Stryker run.
import { defineConfig } from 'vitest/config'
import path from 'path'
export default defineConfig({
  test: {
    environment: 'jsdom', globals: true, setupFiles: ['./src/test/setup.ts'],
    include: ['src/lib/serializeBody.test.ts', 'src/lib/interpolation.test.ts', 'src/lib/scenarioAssertions.test.ts'],
  },
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
})
