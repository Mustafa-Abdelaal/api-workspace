#!/usr/bin/env python3
"""Tests must fail without the change (docs/plans/overnight-v2.md section 6, step 2). No model: a script check.

  scripts/night/mustfail.py --tree <worktree> --start <commit> [--head <commit>] --plan <plan.md> --out <findings.md>

Takes the item's new and changed test files (frontend `*.test.ts(x)`, backend `tests/**/*Test.php`) at <head>, puts
them into a throwaway worktree at <start> (the code before the change), runs them there in the lane containers
(`scripts/lane.sh run`, so nothing runs on the host and the lane's own tree is never touched) and reports every
test the change added that passes anyway: such a test cannot catch the change being broken. A test the plan marks
`keeps-existing-behaviour` (it guards behaviour the item must not change) is exempt. A test that cannot even run
without the change (a missing import, a missing route) counts as failing, as it should.

The findings file uses the shared findings format (`### MF1`, File, Line, Quote, Severity, Rule, Problem, Fix) that
scripts/night/findings.py reads, so it goes to the builder's fix round and to the reviewer as it is.

Exit 0: the check ran (the findings file says what it found, possibly nothing). Exit 1: it could not run (the
reason is on stdout and in the findings file). Standard library only.
"""

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

FE_TEST = re.compile(r'^frontend/.+\.test\.tsx?$')
BE_TEST = re.compile(r'^backend/tests/.+Test\.php$')
# it('…') / test("…") / it.each(…)('…'), not .skip/.todo (those never pass or fail).
FE_TITLE = re.compile(r'(?<![\w.])(?:it|test)(?:\.(?:only|concurrent|each\([^)]*\)))?\s*\(\s*([\'"`])((?:\\.|(?!\1).)*)\1')
BE_METHOD = re.compile(r'(?:#\[Test\]\s*(?:#\[[^\]]*\]\s*)*|@test\b[^/]*\*/\s*)(?:public\s+)?function\s+(\w+)'
                       r'|function\s+(test\w+)\s*\(')
MARKER = 'keeps-existing-behaviour'
RUN_TIMEOUT_S = 1500
STACK_MYSQL = 'api-workspace-mysql'


def norm(s):
    return re.sub(r'\s+', ' ', s).strip().lower()


def fe_titles(text):
    return {m.group(2) for m in FE_TITLE.finditer(text)}


def be_methods(text):
    return {m.group(1) or m.group(2) for m in BE_METHOD.finditer(text)}


def exempt_names(plan_text):
    """Test names on plan lines that carry the marker: backticked names, and the template's `- <file>: <name> —`."""
    names = set()
    for line in plan_text.splitlines():
        if MARKER not in line:
            continue
        names.update(norm(n) for n in re.findall(r'`([^`]+)`', line) if MARKER not in n)
        m = re.match(r'^\s*[-*]\s*[^:]+:\s*(.+?)\s+(?:—|--|-)\s', line)
        if m:
            names.add(norm(m.group(1).strip('`')))
    return {n for n in names if len(n) >= 4}


def is_exempt(title, exempt):
    t = norm(title)
    return any(e == t or e in t or t in e for e in exempt)


def vitest_passed(report):
    """{(file relative to the repo, test title)} of the passing tests in a Vitest JSON report."""
    out = set()
    for f in report.get('testResults', []):
        rel = re.sub(r'^.*?/workspace/', '', f.get('name', ''))
        for a in f.get('assertionResults', []):
            if a.get('status') == 'passed':
                out.add((rel, a.get('title', '')))
    return out


def junit_passed(xml_text):
    """Names of the passing test methods in a PHPUnit JUnit report (data sets folded into their method)."""
    out = set()
    for case in ET.fromstring(xml_text).iter('testcase'):
        if not any(child.tag in ('failure', 'error', 'skipped') for child in case):
            out.add(re.split(r' with data set', case.get('name', ''))[0])
    return out


def line_of(text, needle):
    for i, line in enumerate(text.splitlines(), 1):
        if needle in line:
            return i, line.strip()[:200]
    return 1, needle


def finding(n, path, text, title, start):
    line, quote = line_of(text, title)
    return '\n'.join([
        f'### MF{n}', f'File: {path}', f'Line: {line}', f'Quote: {quote}', 'Severity: Important',
        'Rule: TST-06 (a test that passes either way)',
        f'Problem: this new test passes on the code before the change (commit {start[:9]}), so it would not catch '
        f'the change being broken.',
        'Fix: make it assert what the change adds (a value only the new code produces). If it is meant to guard '
        'behaviour the change must keep, say so under "Differences from the plan" in the progress file instead.',
        ''])


class Check:
    def __init__(self, a):
        self.tree, self.start, self.head = Path(a.tree).resolve(), a.start, a.head
        common = Path(self.git('rev-parse', '--path-format=absolute', '--git-common-dir'))
        self.main_root = common.parent
        self.lanes = self.main_root.parent / f'{self.main_root.name}-lanes'
        self.wt = self.lanes / f'.mustfail-{re.sub(r"[^a-z0-9-]+", "-", self.tree.name.lower())}'
        self.db = None
        self.errors = []

    def git(self, *args, cwd=None, check=True):
        p = subprocess.run(['git', '-C', str(cwd or self.tree), *args], capture_output=True, text=True)
        if check and p.returncode != 0:
            raise RuntimeError(f'git {" ".join(args)}: {(p.stdout + p.stderr).strip()[-300:]}')
        return p.stdout

    def show(self, rev, path):
        p = subprocess.run(['git', '-C', str(self.tree), 'show', f'{rev}:{path}'], capture_output=True, text=True)
        return p.stdout if p.returncode == 0 else None

    def remove_tree(self):
        if self.wt.exists() or str(self.wt) in self.git('worktree', 'list', '--porcelain', check=False):
            self.git('worktree', 'remove', '--force', str(self.wt), check=False)
            shutil.rmtree(self.wt, ignore_errors=True)
            self.git('worktree', 'prune', check=False)

    def sql(self, statement):
        return subprocess.run(['docker', 'exec', '-e', f'SQL={statement}', STACK_MYSQL, 'sh', '-c',
                               'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot -N -B -e "$SQL"'],
                              capture_output=True, text=True)

    def setup(self, tests):
        self.remove_tree()            # a check killed earlier leaves its tree behind
        self.lanes.mkdir(exist_ok=True)
        self.git('worktree', 'add', '-q', '--detach', str(self.wt), self.start)
        # Mount points for the shared vendor/ and node_modules, made by us so Docker doesn't make them as root.
        for d in ('backend/vendor', 'frontend/node_modules', 'node_modules', 'backend/storage'):
            (self.wt / d).mkdir(parents=True, exist_ok=True)
        for f in ('.env', '.env.testing'):
            src = self.main_root / 'backend' / f
            if src.exists():
                shutil.copyfile(src, self.wt / 'backend' / f)
                os.chmod(self.wt / 'backend' / f, 0o600)
        for path, text in tests.items():
            (self.wt / path).parent.mkdir(parents=True, exist_ok=True)
            (self.wt / path).write_text(text)

    def make_db(self):
        """The test database verify.sh would use for this tree (keep in sync with lane_db in scripts/lane.sh)."""
        if self.db:
            return
        name = Path(self.git('rev-parse', '--path-format=absolute', '--git-dir', cwd=self.wt).strip()).name
        self.db = ('api_workspace_test_' + re.sub(r'[^a-z0-9\n]', '_', name.lower()))[:64]
        p = self.sql(f'CREATE DATABASE IF NOT EXISTS `{self.db}`')
        if p.returncode != 0:
            raise RuntimeError(f'could not create the test database {self.db}: {p.stderr.strip()[-200:]}')

    def cleanup(self):
        self.remove_tree()
        if self.db and re.fullmatch(r'api_workspace_test_[a-z0-9_]+', self.db):
            self.sql(f'DROP DATABASE IF EXISTS `{self.db}`')
        try:
            self.lanes.rmdir()
        except OSError:
            pass

    def run(self, kind, *cmd):
        try:
            p = subprocess.run(['scripts/lane.sh', 'run', str(self.wt), kind, *cmd], cwd=self.main_root,
                               capture_output=True, text=True, timeout=RUN_TIMEOUT_S)
        except subprocess.TimeoutExpired:
            # Killing lane.sh (the docker client) leaves its container running: remove it by the tree's label.
            name = Path(self.git('rev-parse', '--path-format=absolute', '--git-dir', cwd=self.wt).strip()).name
            ids = subprocess.run(['docker', 'ps', '-q', '--filter', f'label=api-workspace.tree={name}'],
                                 capture_output=True, text=True).stdout.split()
            if ids:
                subprocess.run(['docker', 'rm', '-f', *ids], capture_output=True)
            return 124, 'timed out'
        return p.returncode, (p.stdout + p.stderr)

    def passed_frontend(self, files):
        out = self.wt / '.mustfail-vitest.json'
        rc, log = self.run('fe', 'npx', 'vitest', 'run', *[f[len('frontend/'):] for f in files], '--reporter=json',
                           '--outputFile=/workspace/.mustfail-vitest.json', '--maxWorkers=1')
        if not out.exists():
            self.errors.append(f'the frontend tests did not run (exit {rc}): {log.strip()[-300:]}')
            return None
        return vitest_passed(json.loads(out.read_text()))

    def passed_backend(self, path):
        rel = path[len('backend/'):]
        try:
            self.make_db()
        except RuntimeError as e:
            self.errors.append(f'{path} did not run: {e}')
            return None
        report = self.wt / 'backend' / 'storage' / 'mustfail-junit.xml'
        report.unlink(missing_ok=True)
        rc, log = self.run('php', 'php', 'vendor/bin/phpunit', '--log-junit', 'storage/mustfail-junit.xml', rel)
        if not report.exists():
            self.errors.append(f'{path} did not run (exit {rc}): {log.strip()[-300:]}')
            return None
        return junit_passed(report.read_text())


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--tree', required=True, help='the worktree holding the change (a lane)')
    ap.add_argument('--start', required=True, help='the commit before the change')
    ap.add_argument('--head', default='HEAD', help='the commit with the change (default HEAD)')
    ap.add_argument('--plan', help='the plan, for tests marked keeps-existing-behaviour')
    ap.add_argument('--out', required=True, help='the findings file to write')
    a = ap.parse_args(argv)
    c = Check(a)
    out = Path(a.out)
    exempt = exempt_names(Path(a.plan).read_text()) if a.plan and Path(a.plan).exists() else set()

    files = [f for f in c.git('diff', '--no-renames', '--name-only', '--diff-filter=AM', f'{a.start}..{a.head}')
             .splitlines() if FE_TEST.match(f) or BE_TEST.match(f)]
    tests, new = {}, {}
    for f in files:
        text = c.show(a.head, f) or ''
        before = c.show(a.start, f) or ''
        names = (fe_titles if FE_TEST.match(f) else be_methods)
        added = names(text) - names(before)
        if added:
            tests[f], new[f] = text, added
    total = sum(len(v) for v in new.values())
    if not total:
        out.write_text(f'# Tests must fail without the change — 0 findings\nNo new test in {len(files)} changed '
                       f'test file(s); nothing to check.\n')
        print(f'MUSTFAIL checked=0 findings=0 (no new tests in {len(files)} test file(s))')
        return 0

    passed = {}
    try:
        c.setup(tests)
        fe = [f for f in tests if FE_TEST.match(f)]
        if fe:
            got = c.passed_frontend(fe)
            for f in fe:
                passed[f] = None if got is None else {t for (rel, t) in got if rel == f}
        for f in (f for f in tests if BE_TEST.match(f)):
            passed[f] = c.passed_backend(f)
    except (RuntimeError, OSError) as e:
        c.errors.append(str(e))
    finally:
        c.cleanup()

    findings, ok, skipped, unknown = [], 0, 0, 0
    for f, titles in new.items():
        for title in sorted(titles):
            if is_exempt(title, exempt):
                skipped += 1
            elif passed.get(f) is None:
                unknown += 1
            elif title in passed[f]:
                findings.append(finding(len(findings) + 1, f, tests[f], title, a.start))
            else:
                ok += 1
    head = [f'# Tests must fail without the change — {len(findings)} finding(s)',
            f'Checked {total} new test(s) in {len(tests)} file(s) against {a.start[:9]}: {ok} failed as they should, '
            f'{len(findings)} passed without the change, {skipped} exempt ({MARKER}), {unknown} could not be run.']
    head += [f'- Could not run: {e}' for e in c.errors]
    out.write_text('\n'.join(head + [''] + findings))
    print(f'MUSTFAIL checked={total} findings={len(findings)} failed_ok={ok} exempt={skipped} unknown={unknown}'
          + (f' errors={len(c.errors)}: {c.errors[0][:200]}' if c.errors else ''))
    return 1 if unknown == total - skipped and unknown else 0


if __name__ == '__main__':
    sys.exit(main())
