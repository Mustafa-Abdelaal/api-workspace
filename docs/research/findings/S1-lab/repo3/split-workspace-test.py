# Splits frontend/src/pages/WorkspacePage.test.tsx into four files along its top-level describe blocks,
# keeping the shared header (imports, helpers, beforeAll) in each. Run from frontend/src/pages in a scratch copy.
L = open('WorkspacePage.test.tsx').read().split('\n')
starts = [i for i, l in enumerate(L) if l.startswith('describe(')]
ends = []
for s in starts:
    j = s + 1
    while not L[j].startswith('})'):
        j += 1
    ends.append(j)
header = L[:starts[0]]
blocks = [L[(ends[k - 1] + 1 if k else s):e + 1] for k, (s, e) in enumerate(zip(starts, ends))]
groups = {'a': [0, 1, 2, 3], 'b': [4, 5, 6, 7, 8, 9, 10], 'c': [11, 13], 'd': [12]}
for name, idx in groups.items():
    open(f'WorkspacePage.split-{name}.test.tsx', 'w').write('\n'.join(header + sum([blocks[i] for i in idx], [])) + '\n')
