import { setupServer } from 'msw/node'
import { handlers } from './handlers'

// Singleton MSW server — started/stopped by setup.ts lifecycle hooks.
// Import this in test files to call server.use() for per-test handler overrides.
export const server = setupServer(...handlers)
