import { Page } from '@playwright/test';

export interface ConsoleMessage {
  type: string;
  text: string;
  location: string;
}

export interface FailedRequest {
  url: string;
  method: string;
  failure: string | null;
}

export interface MemorySnapshot {
  usedJSHeapSize: number;
  totalJSHeapSize: number;
  jsHeapSizeLimit: number;
}

/** Attaches console + network listeners and returns collectors. */
export function attachDiagnostics(page: Page): { consoleMessages: ConsoleMessage[]; failedRequests: FailedRequest[] } {
  const consoleMessages: ConsoleMessage[] = [];
  const failedRequests: FailedRequest[] = [];

  page.on('console', (msg) => {
    consoleMessages.push({
      type: msg.type(),
      text: msg.text(),
      location: `${msg.location().url}:${msg.location().lineNumber}`,
    });
  });

  page.on('requestfailed', (request) => {
    failedRequests.push({
      url: request.url(),
      method: request.method(),
      failure: request.failure()?.errorText ?? null,
    });
  });

  return { consoleMessages, failedRequests };
}

/** Captures window.performance.memory (Chrome/Brave only — requires --enable-precise-memory-info). */
export async function captureMemory(page: Page): Promise<MemorySnapshot | null> {
  return page.evaluate(() => {
    const perf = performance as Performance & { memory?: MemorySnapshot };
    if (!perf.memory) return null;
    return {
      usedJSHeapSize: perf.memory.usedJSHeapSize,
      totalJSHeapSize: perf.memory.totalJSHeapSize,
      jsHeapSizeLimit: perf.memory.jsHeapSizeLimit,
    };
  });
}

export function formatBytes(bytes: number) {
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}
