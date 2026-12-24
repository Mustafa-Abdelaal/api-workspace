#!/usr/bin/env python3
"""W1 lab: does a new OpenAPI document only ADD to the old one? (CLAUDE.md Rule 10, additive contracts only)

  additive_check.py <old.json> <new.json>

Reports, for response schemas reachable from components.schemas and every path+method:
  - a path or method that disappeared
  - a schema property that disappeared
  - a property whose JSON type changed or that became nullable
  - an enum value that disappeared
Exit 1 when it finds any. Standard library only. A deliberately small stand-in for oasdiff's breaking-change check.
"""
import json, sys

def types_of(s):
    if not isinstance(s, dict): return set()
    t = s.get('type')
    out = set(t if isinstance(t, list) else [t] if t else [])
    for k in ('anyOf', 'oneOf'):
        for sub in s.get(k, []) or []: out |= types_of(sub)
    if s.get('nullable'): out.add('null')
    if '$ref' in s: out.add('ref:' + s['$ref'].rsplit('/', 1)[-1])
    return out

def enums_of(s):
    if not isinstance(s, dict): return set()
    out = set(map(str, s.get('enum', []) or []))
    for k in ('anyOf', 'oneOf'):
        for sub in s.get(k, []) or []: out |= enums_of(sub)
    return out

def main(old_p, new_p):
    old, new = json.load(open(old_p)), json.load(open(new_p))
    problems = []
    for path, ops in old.get('paths', {}).items():
        if path not in new.get('paths', {}):
            problems.append(f'path removed: {path}'); continue
        for m in ops:
            if m not in new['paths'][path]: problems.append(f'method removed: {m.upper()} {path}')
    os_, ns = old.get('components', {}).get('schemas', {}), new.get('components', {}).get('schemas', {})
    for name, s in os_.items():
        if name not in ns:
            problems.append(f'schema removed: {name}'); continue
        op, np_ = s.get('properties', {}) or {}, ns[name].get('properties', {}) or {}
        for prop, ps in op.items():
            if prop not in np_:
                problems.append(f'{name}.{prop}: property removed'); continue
            ot, nt = types_of(ps), types_of(np_[prop])
            if ot and nt and not nt <= ot:
                problems.append(f'{name}.{prop}: type {sorted(ot)} -> {sorted(nt)}')
            oe, ne = enums_of(ps), enums_of(np_[prop])
            if oe and ne and not oe <= ne:
                problems.append(f'{name}.{prop}: enum values removed {sorted(oe - ne)}')
    for p in problems: print(p)
    print(f'additive_check: {len(problems)} breaking change(s)')
    return 1 if problems else 0

if __name__ == '__main__':
    sys.exit(main(*sys.argv[1:3]))
