"""Tests for the overnight run's two script checks: the quote filter (findings.py) and the test-must-fail check's
parsing (mustfail.py). Run: python3 scripts/night/test_tools.py   (standard library only; under a second)
"""

import importlib.util
import json
import shutil
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent


def load(name):
    spec = importlib.util.spec_from_file_location(name, HERE / f'{name}.py')
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


findings = load('findings')
mustfail = load('mustfail')

RAW = """Some preamble the model wrote.

### 1
File: frontend/src/Thing.tsx
Line: 2
Quote: `const   label = 'Run'`
Severity: Important
Rule: UI-13
Problem: the label is long
  and wraps.
Fix: shorten it

### 2
- **File**: frontend/src/Thing.tsx
- **Quote**: const label = 'Go'
- **Severity**: **Critical**
- **Problem**: invented

### 3
File: frontend/src/Missing.tsx
Quote: anything at all
Severity: Important

### 4
File: frontend/src/Thing.tsx
Quote: export default Thing
Severity: Suggestion

### 5
File: ../outside.txt
Quote: secret line
Severity: Critical
"""


class Findings(unittest.TestCase):
    def setUp(self):
        self.tree = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tree, True)
        (self.tree / 'frontend' / 'src').mkdir(parents=True)
        (self.tree / 'frontend' / 'src' / 'Thing.tsx').write_text("// x\nconst label = 'Run'\nexport default Thing\n")
        (self.tree.parent / 'outside.txt').write_text('secret line\n')
        self.addCleanup((self.tree.parent / 'outside.txt').unlink, True)

    def test_parse_reads_plain_and_decorated_keys_and_continuations(self):
        f = findings.parse(RAW)
        self.assertEqual(len(f), 5)
        self.assertEqual(f[0]['Problem'], 'the label is long\n  and wraps.')
        self.assertEqual(f[1]['Quote'], "const label = 'Go'")
        self.assertEqual(f[1]['Severity'], '**Critical**')

    def test_filter_keeps_only_quoted_blocking_findings_in_the_tree(self):
        raw, out = self.tree / 'raw.md', self.tree / 'kept.md'
        raw.write_text(RAW)
        reasons = [findings.check(f, self.tree.resolve()) for f in findings.parse(RAW)]
        self.assertEqual(reasons, [None, 'quote not in the file', 'no such file', 'suggestion', 'no such file'])
        findings.cmd_filter(['--tree', str(self.tree), '--in', str(raw), '--out', str(out), '--prefix', 'FR'])
        kept = findings.parse(out.read_text())
        self.assertEqual([k['id'] for k in kept], ['FR1'])
        self.assertEqual(kept[0]['Rule'], 'UI-13')

    def test_a_missing_raw_file_keeps_nothing(self):
        out = self.tree / 'kept.md'
        findings.cmd_filter(['--tree', str(self.tree), '--in', str(self.tree / 'none.md'), '--out', str(out)])
        self.assertEqual(out.read_text(), '')


class MustFail(unittest.TestCase):
    def test_frontend_titles(self):
        text = """describe('Panel', () => {
  it('shows the badge', () => {})
  test("keeps \\"quoted\\" names", async () => {})
  it.each([1, 2])('handles %s', (n) => {})
  it.skip('is skipped', () => {})
  const fit = (x) => x; fit('not a test')
})"""
        self.assertEqual(mustfail.fe_titles(text), {'shows the badge', 'keeps \\"quoted\\" names', 'handles %s'})

    def test_backend_methods(self):
        text = """class XTest extends TestCase {
    public function test_happy_path(): void {}
    #[Test]
    #[DataProvider('cases')]
    public function it_rejects_bad_input(): void {}
    /** @test */
    public function legacy_style(): void {}
    private function helper(): void {}
}"""
        self.assertEqual(mustfail.be_methods(text), {'test_happy_path', 'it_rejects_bad_input', 'legacy_style'})

    def test_plan_marker(self):
        plan = """## Tests
- src/a.test.tsx: keeps the old order — asserts the list order is unchanged  [keeps-existing-behaviour]
- src/a.test.tsx: shows the new badge — asserts the badge text
- tests/Feature/XTest.php: `test_old_rule_still_holds` keeps-existing-behaviour
"""
        exempt = mustfail.exempt_names(plan)
        self.assertEqual(exempt, {'keeps the old order', 'test_old_rule_still_holds'})
        self.assertTrue(mustfail.is_exempt('Keeps the  old order', exempt))
        self.assertFalse(mustfail.is_exempt('shows the new badge', exempt))

    def test_vitest_report(self):
        report = {'testResults': [{'name': '/workspace/frontend/src/a.test.tsx', 'assertionResults': [
            {'title': 'shows the badge', 'status': 'passed'}, {'title': 'hides it', 'status': 'failed'}]}]}
        self.assertEqual(mustfail.vitest_passed(json.loads(json.dumps(report))),
                         {('frontend/src/a.test.tsx', 'shows the badge')})

    def test_junit_report(self):
        xml = """<testsuites><testsuite name="X">
  <testcase name="test_a" class="XTest"/>
  <testcase name="test_b" class="XTest"><failure>boom</failure></testcase>
  <testcase name="test_c with data set &quot;one&quot;" class="XTest"/>
  <testcase name="test_d" class="XTest"><skipped/></testcase>
</testsuite></testsuites>"""
        self.assertEqual(mustfail.junit_passed(xml), {'test_a', 'test_c'})

    def test_finding_quotes_the_test_line(self):
        text = "import x\n\nit('shows the badge', () => {\n"
        block = mustfail.finding(1, 'frontend/src/a.test.tsx', text, 'shows the badge', 'abcdef1234567')
        f = findings.parse(block)[0]
        self.assertEqual((f['id'], f['Line'], f['Quote']), ('MF1', '3', "it('shows the badge', () => {"))
        self.assertIn('abcdef123', f['Problem'])


if __name__ == '__main__':
    unittest.main()
