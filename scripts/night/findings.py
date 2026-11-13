#!/usr/bin/env python3
"""Review findings in the shared format, and the quote filter for free-model reviews (docs/plans/overnight-v2.md
section 6, step 3).

  scripts/night/findings.py filter --tree <worktree> --in <raw.md> --out <kept.md> [--prefix FR]
  scripts/night/findings.py count <findings.md>

A finding is a block that starts with a `### <id>` line, then `Key: value` lines (a value may continue on the
following lines):

  ### FR1
  File: frontend/src/features/x/Thing.tsx
  Line: 42
  Quote: <the exact text of that line, or a part of it>
  Severity: Critical | Important | Suggestion
  Rule: <review-checklist rule id, or the recurring mistake it is>
  Problem: <what goes wrong, for whom, when>
  Fix: <the change>

`filter` keeps a finding only when its file exists in the tree and its quote (whitespace collapsed) appears in that
file: a free model's finding that can't quote the code it is about is usually invented. Suggestions are dropped too
(the builder fixes once, so only what blocks counts). It prints `kept=<n> dropped=<n> (...)` and always exits 0.
Standard library only.
"""

import re
import sys
from pathlib import Path

KEYS = ('File', 'Line', 'Quote', 'Severity', 'Rule', 'Problem', 'Fix')


def parse(text):
    """[{'id': ..., 'File': ..., ...}] in order; text before the first ### is ignored."""
    out = []
    for block in re.split(r'^###[ \t]+', text, flags=re.M)[1:]:
        lines = block.splitlines()
        f, key = {'id': lines[0].strip() if lines else ''}, None
        for line in lines[1:]:
            m = re.match(rf'^[\s>*_`-]*({"|".join(KEYS)})[*_`]*\s*:\s?(.*)$', line)   # also "- **File**: x"
            if m:
                key = m.group(1)
                f[key] = m.group(2).strip()
            elif key and line.strip():
                f[key] += '\n' + line.rstrip()
        out.append(f)
    return out


def render(findings, prefix):
    blocks = []
    for n, f in enumerate(findings, 1):
        blocks.append('\n'.join([f'### {prefix}{n}'] + [f'{k}: {f[k]}' for k in KEYS if f.get(k)]) + '\n')
    return '\n'.join(blocks)


def squash(s):
    return re.sub(r'\s+', ' ', s).strip()


def quote_of(f):
    q = squash(f.get('Quote', ''))
    q = re.sub(r'^([`"\'])(.*)\1$', r'\2', q)          # the model wrapped it in quotes or backticks
    return q.strip('`').strip()


def check(f, tree):
    """None when the finding stands, else why it is dropped."""
    sev = f.get('Severity', '').strip('*` ').lower()
    if not sev.startswith(('critical', 'important')):
        return 'suggestion'
    path = f.get('File', '').strip('`* ').split(':')[0]
    target = (tree / path).resolve()
    if not path or tree not in target.parents or not target.is_file():
        return 'no such file'
    q = quote_of(f)
    if len(q) < 4:
        return 'no quote'
    try:
        text = squash(target.read_text(errors='replace'))
    except OSError:
        return 'no such file'
    return None if q in text else 'quote not in the file'


def cmd_filter(args):
    opts = dict(zip(args[::2], args[1::2]))
    tree = Path(opts['--tree']).resolve()
    raw = Path(opts['--in'])
    found = parse(raw.read_text()) if raw.exists() else []
    kept, why = [], {}
    for f in found:
        reason = check(f, tree)
        if reason is None:
            kept.append(f)
        else:
            why[reason] = why.get(reason, 0) + 1
    Path(opts['--out']).write_text(render(kept, opts.get('--prefix', 'FR')))
    detail = ', '.join(f'{k}: {v}' for k, v in sorted(why.items()))
    print(f'kept={len(kept)} dropped={len(found) - len(kept)}' + (f' ({detail})' if detail else '')
          + ('' if raw.exists() else ' (no findings file)'))
    return 0


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if argv[:1] == ['filter']:
        return cmd_filter(argv[1:])
    if argv[:1] == ['count'] and len(argv) == 2:
        p = Path(argv[1])
        print(len(parse(p.read_text())) if p.exists() else 0)
        return 0
    print(__doc__.split('\n\n')[1], file=sys.stderr)
    return 2


if __name__ == '__main__':
    sys.exit(main())
