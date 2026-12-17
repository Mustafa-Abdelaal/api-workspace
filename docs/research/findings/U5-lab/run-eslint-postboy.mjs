// Lints a read-only copy of Postboy's frontend/src with jsx-a11y recommended to count what adopting it would raise.
// Usage: node lab/run-eslint-postboy.mjs /path/to/api-workspace/frontend/src
import { ESLint } from 'eslint';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import tsParser from '@typescript-eslint/parser';
import fs from 'node:fs';
const dir = process.argv[2];
const out = {};
for (const preset of ['recommended', 'strict']) {
  const eslint = new ESLint({ cwd: dir, overrideConfigFile: true, overrideConfig: [{ files: ['**/*.tsx'], ignores: ['**/*.test.tsx'], ...jsxA11y.flatConfigs[preset], languageOptions: { ...jsxA11y.flatConfigs[preset].languageOptions, parser: tsParser, parserOptions: { ecmaFeatures: { jsx: true } } } }] });
  const res = await eslint.lintFiles(['**/*.tsx']);
  const byRule = {}; let files = 0, total = 0;
  for (const r of res) { files++; for (const m of r.messages) { total++; const k = m.ruleId ?? 'parse'; (byRule[k] ??= []).push(`${r.filePath.replace(dir + '/', '')}:${m.line}`); } }
  out[preset] = { files, total, byRule: Object.fromEntries(Object.entries(byRule).sort((a, b) => b[1].length - a[1].length)) };
  console.log(`${preset}: ${files} files, ${total} messages`);
  for (const [k, v] of Object.entries(out[preset].byRule)) console.log(`  ${v.length}\t${k}`);
}
fs.writeFileSync(new URL('./results-eslint-postboy.json', import.meta.url), JSON.stringify(out, null, 2));
