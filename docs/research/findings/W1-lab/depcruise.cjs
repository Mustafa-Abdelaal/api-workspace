// W1 lab: two architecture rules (no cycles; CLAUDE.md rule 5, stores hold no server data).
module.exports = {
  forbidden: [
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
    { name: 'stores-hold-no-server-data', comment: 'CLAUDE.md rule 5: server data lives in TanStack Query, not Zustand',
      severity: 'error', from: { path: '^src/stores/' }, to: { path: '(^src/features/[^/]+/(api|queries)/|@tanstack/react-query)' } },
  ],
  options: { doNotFollow: { path: 'node_modules' }, tsConfig: { fileName: 'tsconfig.app.json' }, exclude: { path: '\\.test\\.tsx?$' } },
};
