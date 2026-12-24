// Runs eslint-plugin-jsx-a11y (recommended and strict) over the fixture and maps each message to its planted case.
import { ESLint } from 'eslint';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import fs from 'node:fs';
const src = fs.readFileSync(new URL('./fixture.jsx', import.meta.url), 'utf8').split('\n');
const caseAt = (line) => { for (let i = line - 1; i >= 0; i--) { const m = src[i].match(/^function ((?:D|P)\d+|Clean\w+)\b/); if (m) return m[1]; } return '?'; };
const out = {};
for (const preset of ['recommended', 'strict']) {
  const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: [{ files: ['**/*.jsx'], ...jsxA11y.flatConfigs[preset], languageOptions: { ...jsxA11y.flatConfigs[preset].languageOptions, ecmaVersion: 'latest', sourceType: 'module', parserOptions: { ecmaFeatures: { jsx: true } } } }] });
  const [res] = await eslint.lintFiles([new URL('./fixture.jsx', import.meta.url).pathname]);
  const byCase = {};
  for (const m of res.messages) (byCase[caseAt(m.line)] ??= new Set()).add(m.ruleId ?? m.message);
  out[preset] = Object.fromEntries(Object.entries(byCase).map(([k, v]) => [k, [...v]]));
  console.log(`jsx-a11y ${preset}:`, Object.entries(out[preset]).map(([k, v]) => `${k}:${v.join(',')}`).join('  '));
}
fs.writeFileSync(new URL('./results-eslint.json', import.meta.url), JSON.stringify(out, null, 2));
