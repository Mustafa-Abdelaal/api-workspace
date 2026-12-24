// The headless runner never renders. multipartFiles.ts imports this hook for its GUI-only store hook.
export function useSyncExternalStore() { throw new Error('React hook called in headless runner'); }
