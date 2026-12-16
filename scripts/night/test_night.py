"""State-machine tests for scripts/night.py with fake runners (NIGHT_FAKE=1: no git, Docker, OpenCode or Claude).

Run: python3 scripts/night/test_night.py   (standard library only; about half a minute)

Every step still runs as a real detached process (`night.py _step` -> `night.py _fake`), so the tests cover
the process bookkeeping too: result files, dead-step detection, restarts.
"""

import contextlib
import fcntl
import importlib.util
import io
import re
import json
import os
import shutil
import signal
import sqlite3
import subprocess
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

os.environ['NIGHT_FAKE'] = '1'
os.environ.setdefault('NIGHT_FAKE_MEM_MB', '64000')
os.environ.setdefault('NIGHT_FAKE_LOAD', '0.5')
_spec = importlib.util.spec_from_file_location('night', Path(__file__).resolve().parents[1] / 'night.py')
night = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(night)

PLAN = 'Planned against: abc1234\nTouches: {touches}\nSize: S    UI: no\n'


def make(items, scenario=None, lanes=4):
    root = Path(tempfile.mkdtemp(prefix='night-test-'))
    unittest.addModuleCleanup(shutil.rmtree, root, True)
    for i in items:
        if 'touches' in i:
            i['plan_text'] = PLAN.format(touches=i.pop('touches'))
    d = night.create_run(root, 'r1', items, lanes, fake=True, extra={'phase': 'running'})
    if scenario:
        night.save(d / 'fake.json', scenario)
    return d


def run_until(d, cond=None, limit=30, t=None):
    """Tick (as the loop does, minus the 20 s sleep) until cond(night) holds or the run is done."""
    end = time.time() + limit
    while time.time() < end:
        n = night.Night(d)
        done = n.tick(t)
        n = night.Night(d)
        if (cond and cond(n)) or (not cond and done):
            return n
        time.sleep(0.05)
    raise AssertionError(f'timed out; events:\n{(d / "events.log").read_text() if (d / "events.log").exists() else ""}')


def calls(d):
    return json.loads((d / 'fake-env.json').read_text())['calls']


def finish_once_started(d, no_push=False):
    """The owner's finish, sent once item A is built (finish never starts a queued item)."""
    run_until(d, lambda n: n.items['A'].get('model'))
    night.save(d / 'FINISH', {'no_push': no_push})


def launches(d, item, step):
    return json.loads((d / 'fake-env.json').read_text()).get('launches', {}).get(f'{item} {step}', 0)


def steps(d, item):
    return [c.split()[2] for c in calls(d) if c.startswith(f'step {item} ')]


class Pipeline(unittest.TestCase):
    def test_plan_build_review_land(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}, {'id': 'B'}])
        n = run_until(d)
        self.assertEqual({i['state'] for i in n.items.values()}, {'landed'})
        self.assertEqual(steps(d, 'A'), ['build', 'mustfail', 'freereview', 'review', 'squash', 'land'])        # a plan was given
        self.assertEqual(steps(d, 'B'), ['plan', 'build', 'mustfail', 'freereview', 'review', 'squash', 'land'])
        self.assertIn('lane-rm a', calls(d))
        self.assertGreater(n.run['spend']['Opus review'], 0)

    def test_changes_requested_free_fix_then_narrow_rereview(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'review': [{'text': 'Verdict: CHANGES REQUESTED\n| 1 | Important |'}]}})
        n = run_until(d)
        self.assertEqual(steps(d, 'A'), ['build', 'mustfail', 'freereview', 'review', 'fix', 'rereview', 'squash', 'land'])
        self.assertEqual(n.items['A']['fixes'], 1)
        self.assertTrue(Path(n.items['A']['findings']).read_text().startswith('Verdict: CHANGES'))

    def test_findings_open_after_two_fix_rounds_park(self):
        cr = [{'text': 'Verdict: CHANGES REQUESTED'}]
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}], {'A': {'review': cr, 'rereview': cr}})
        n = run_until(d)
        self.assertEqual(steps(d, 'A'), ['build', 'mustfail', 'freereview', 'review', 'fix', 'rereview', 'fixer', 'rereview'])
        self.assertEqual(n.items['A']['state'], 'parked')
        self.assertIn('2 fix rounds', n.items['A']['reason'])

    def test_free_failure_goes_to_one_sonnet_pickup_from_the_tree(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'build': [{'rc': 11, 'text': 'FAILED A: tsc red', 'commit': True}]}})
        n = run_until(d)
        self.assertEqual(steps(d, 'A'), ['build', 'pickup', 'mustfail', 'review', 'squash', 'land'])
        self.assertTrue(any(c.startswith('reset-soft a') for c in calls(d)))   # its commit became tree work
        self.assertIn('tsc red', (d / 'items' / 'A' / 'pickup.prompt.md').read_text())
        self.assertEqual(n.items['A']['state'], 'landed')

    def test_planner_fit_sonnet_skips_the_free_agent(self):
        d = make([{'id': 'A'}], {'A': {'plan': [{'text': 'FIT: sonnet\n12 code files\nBrief: copy X'}]}})
        run_until(d)
        self.assertEqual(steps(d, 'A'), ['plan', 'pickup', 'mustfail', 'review', 'squash', 'land'])
        self.assertIn('Brief: copy X', (d / 'items' / 'A' / 'pickup.prompt.md').read_text())

    def test_keep_item_goes_straight_to_a_worker(self):
        d = make([{'id': 'A', 'keep': True}])
        run_until(d)
        self.assertEqual(steps(d, 'A'), ['pickup', 'mustfail', 'review', 'squash', 'land'])

    def test_worker_parked_reply_parks_the_item(self):
        d = make([{'id': 'A', 'keep': True}], {'A': {'pickup': [{'text': 'PARKED: needs the owner', 'commit': False}]}})
        n = run_until(d)
        self.assertEqual(n.items['A']['state'], 'parked')
        self.assertIn('needs the owner', n.items['A']['reason'])

    def test_parked_dependency_parks_its_dependents(self):
        bad = [{'text': 'no fit line here'}]
        d = make([{'id': 'A'}, {'id': 'B', 'after': ['A']}], {'A': {'plan': bad}})
        n = run_until(d)
        self.assertEqual(steps(d, 'A'), ['plan', 'plan'])
        self.assertEqual(n.items['B']['state'], 'parked')
        self.assertNotIn('lane-new b', calls(d))

    def test_land_conflict_goes_to_a_resolver_then_checks_and_a_narrow_rereview(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'land': [{'rc': 3, 'text': 'CONFLICT lane a'}, {'rc': 0, 'text': 'LANDED'}]}})
        n = run_until(d)
        self.assertEqual(steps(d, 'A'), ['build', 'mustfail', 'freereview', 'review', 'squash', 'land', 'resolve', 'recheck', 'rereview', 'land'])
        self.assertEqual(n.items['A']['state'], 'landed')
        self.assertIn('git range-diff', (d / 'items' / 'A' / 'rereview.prompt.md').read_text())
        self.assertIn('Fake change that landed first', (d / 'items' / 'A' / 'resolve.prompt.md').read_text())
        self.assertGreater(n.run['spend']['conflict resolver'], 0)

    def test_a_second_conflict_parks_and_keeps_the_branch(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}], {'A': {'land': [{'rc': 3, 'text': 'CONFLICT lane a'}]}})
        n = run_until(d)
        self.assertEqual(steps(d, 'A')[-5:], ['land', 'resolve', 'recheck', 'rereview', 'land'])
        self.assertEqual(n.items['A']['state'], 'parked')
        self.assertIn('second rebase conflict', n.items['A']['reason'])
        self.assertNotIn('lane-rm a', calls(d))

    def test_a_resolver_that_cannot_finish_parks(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'land': [{'rc': 3, 'text': 'CONFLICT'}],
                        'resolve': [{'text': 'PARKED: both change the same rule', 'commit': False}]}})
        n = run_until(d)
        self.assertEqual(n.items['A']['state'], 'parked')
        self.assertIn('both change the same rule', n.items['A']['reason'])

    def test_a_resolver_that_leaves_two_commits_parks(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'land': [{'rc': 3, 'text': 'CONFLICT'}],
                        'resolve': [{'text': 'DONE: abc', 'commit': True, 'onto': [True, 2, 'm0']}]}})
        n = run_until(d)
        self.assertEqual(steps(d, 'A')[-1], 'resolve')
        self.assertIn('left 2 commit(s)', n.items['A']['reason'])

    def test_main_moving_while_the_resolver_works_does_not_park_it(self):
        # One commit on top of the main it rebased onto (m0), while main has moved on to docs-1 meanwhile.
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'land': [{'rc': 3, 'text': 'CONFLICT'}, {'rc': 0, 'text': 'LANDED'}],
                        'resolve': [{'text': 'DONE: abc', 'commit': True, 'onto': [True, 1, 'm0'],
                                     'main_commit': True}]}})
        n = run_until(d)
        self.assertEqual(n.items['A']['state'], 'landed')
        self.assertEqual(n.items['A']['conflict_main'], 'm0')

    def test_a_resolver_restarted_mid_rebase_starts_clean(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'land': [{'rc': 3, 'text': 'CONFLICT', 'rebasing': True}, {'rc': 0, 'text': 'LANDED'}]}})
        n = run_until(d)
        self.assertIn('rebase-abort a', calls(d))
        self.assertEqual(n.items['A']['state'], 'landed')

    def test_a_resolution_the_rereview_rejects_parks(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'land': [{'rc': 3, 'text': 'CONFLICT'}],
                        'rereview': [{'text': 'Verdict: CHANGES REQUESTED\n| 1 | Critical |'}]}})
        n = run_until(d)
        self.assertEqual(steps(d, 'A')[-1], 'rereview')
        self.assertIn('judged wrong', n.items['A']['reason'])

    def test_squash_message_keeps_the_report_and_adds_trailers(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}])
        run_until(d)
        msg = (d / 'items' / 'A' / 'commit-message.txt').read_text()
        self.assertIn('review: APPROVE after 1 Opus round(s)', msg)
        self.assertTrue(msg.rstrip().endswith(night.CO_AUTHOR))
        self.assertIn('Agent: opencode (fake/model-free)', msg)
        self.assertEqual(msg.count('Verification:'), 1)


MF = '# Tests must fail\n\n### MF1\nFile: frontend/src/a.test.tsx\nLine: 3\nQuote: it(\'x\')\nSeverity: Important\n'
FR = '### FR1\nFile: frontend/src/a.tsx\nLine: 9\nQuote: const a = 1\nSeverity: Important\n'


class ClaudeSettings(unittest.TestCase):
    def claude(self, d, *args):
        with mock.patch.dict(os.environ, {'NIGHT_DIR': str(d.parent)}), contextlib.redirect_stdout(io.StringIO()):
            night.main(['claude', *args, '--run', d.name])
        return night.load(d / 'run.json')['settings']

    def test_claude_only_never_runs_or_lists_a_free_model(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}, {'id': 'B'}, {'id': 'C'}],
                 {'A': {'review': [{'text': 'Verdict: CHANGES REQUESTED'}]},
                  'C': {'plan': [{'text': 'FIT: sonnet\nBrief: copy X'}]}})
        self.claude(d, '--only')
        with mock.patch.object(night.FakeEnv, 'free_models', side_effect=AssertionError('listed free models')):
            n = run_until(d)
        self.assertEqual({i['state'] for i in n.items.values()}, {'landed'})
        self.assertEqual(steps(d, 'A'), ['pickup', 'mustfail', 'review', 'fixer', 'rereview', 'squash', 'land'])
        self.assertEqual(steps(d, 'B'), ['plan', 'pickup', 'mustfail', 'review', 'squash', 'land'])
        self.assertIn('plan.md', (d / 'items' / 'B' / 'pickup.prompt.md').read_text())
        self.assertIn('Brief: copy X', (d / 'items' / 'C' / 'pickup.prompt.md').read_text())

    def test_claude_only_covers_an_item_already_in_flight(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}])
        run_until(d, lambda n: n.items['A'].get('next') == 'mustfail')
        self.claude(d, '--only')
        with mock.patch.object(night.FakeEnv, 'free_models', side_effect=AssertionError('listed free models')):
            n = run_until(d)
        self.assertEqual(steps(d, 'A'), ['build', 'mustfail', 'review', 'squash', 'land'])

    def test_claude_only_build_starts_from_what_landed_while_it_waited(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}])
        self.claude(d, '--only')
        n = run_until(d, lambda n: n.items['A'].get('next') == 'pickup')
        n.env.state(lambda s: s.__setitem__('main', 'owner-commit'))
        n = run_until(d)
        self.assertEqual(n.items['A']['base'], 'owner-commit')

    def test_claude_max_limits_the_claude_runs_and_is_kept_in_range(self):
        d = make([{'id': i, 'keep': True} for i in 'ABCD'])
        self.assertEqual((self.claude(d, '--max', '0')['claude_max'], self.claude(d, '--max', '9')['claude_max']), (1, 6))
        self.claude(d, '--max', '4', '--only')
        n = run_until(d, lambda n: n.claude_running())      # all start in the same tick
        self.assertEqual(n.claude_running(), 4)
        shown = '\n'.join(n.status_lines(night.Style(), 120))
        self.assertIn('Claude only (no free models) · at most 4 Claude run(s) at once', shown)
        self.assertTrue(self.claude(d, '--free')['claude_only'] is False)
        with mock.patch.object(night, 'loop_alive', return_value=True):
            with self.assertRaisesRegex(SystemExit, 'is running'):
                self.claude(d, '--max', '2')
        run_until(d)

    def test_workers_are_told_to_commit_from_a_message_file(self):
        d = make([{'id': 'A', 'keep': True}])
        run_until(d)
        prompt = (d / 'items' / 'A' / 'pickup.prompt.md').read_text()
        self.assertRegex(prompt, r'git commit -F \S+/\.docs-notes/A\.commit-message\.txt')


class BeforeOpus(unittest.TestCase):
    def test_both_kinds_of_finding_go_to_the_builder_once_before_the_opus_review(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'mustfail': [{'rc': 0, 'mustfail_md': MF, 'text': 'MUSTFAIL checked=1 findings=1'}],
                        'freereview': [{'rc': 0, 'review_md': FR, 'text': 'REVIEWED A model=fake/other-free kept=1'}]}})
        n = run_until(d)
        self.assertEqual(steps(d, 'A'), ['build', 'mustfail', 'freereview', 'prefix', 'review', 'squash', 'land'])
        it = n.items['A']
        combined = Path(it['prefix_findings']).read_text()
        self.assertIn('### MF1', combined)
        self.assertIn('### FR1', combined)
        self.assertEqual((it['mustfail_count'], it['free_findings'], it.get('fixes', 0)), (1, 1, 0))
        prompt = (d / 'items' / 'A' / 'review.prompt.md').read_text()
        self.assertIn('1 passed (findings)', prompt)
        self.assertIn('check each is really fixed', prompt)
        spec = json.loads(next((d / 'items' / 'A').glob('*-freereview.spec.json')).read_text())
        self.assertEqual(spec['env']['FREE_AGENT_MODEL'], 'fake/other-free')     # never the builder's model
        self.assertIn('--base', spec['real_cmd'])
        report = (d / 'REPORT.md').read_text()
        self.assertIn('Found before the Opus review (script check and free review): 2, of which 2', report)
        self.assertIn('`fake/other-free`', report)

    def test_a_failed_fix_round_with_work_goes_to_sonnet_then_the_full_opus_review(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'freereview': [{'rc': 0, 'review_md': FR, 'text': 'REVIEWED A kept=1'}],
                        'prefix': [{'rc': 11, 'text': 'FAILED A', 'dirty': True}]}})
        n = run_until(d)
        self.assertEqual(steps(d, 'A'), ['build', 'mustfail', 'freereview', 'prefix', 'fixer', 'review', 'squash',
                                         'land'])
        self.assertEqual(n.items['A'].get('fixes', 0), 0)       # the Opus rounds' budget is untouched

    def test_a_failed_fix_round_without_work_leaves_the_findings_to_opus(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'freereview': [{'rc': 0, 'review_md': FR, 'text': 'REVIEWED A kept=1'}],
                        'prefix': [{'rc': 13, 'text': 'LIMIT A', 'commit': False}]}})
        run_until(d)
        self.assertEqual(steps(d, 'A'), ['build', 'mustfail', 'freereview', 'prefix', 'review', 'squash', 'land'])
        self.assertIn('were NOT fixed', (d / 'items' / 'A' / 'review.prompt.md').read_text())

    def test_a_failed_free_review_keeps_the_script_findings(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'mustfail': [{'rc': 0, 'mustfail_md': MF}], 'freereview': [{'rc': 13, 'text': 'LIMIT A'}]}})
        n = run_until(d)
        self.assertEqual(steps(d, 'A')[:4], ['build', 'mustfail', 'freereview', 'prefix'])
        self.assertNotIn('### FR', Path(n.items['A']['prefix_findings']).read_text())

    def test_a_check_that_keeps_dying_never_parks_the_item(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}])
        n = night.Night(d)
        n.items['A'].update(state='active', lane='a', lane_dir=str(d), model='fake/model-free', ordinal=0,
                            built_by='the free agent (fake/model-free)', tries={'mustfail': night.STEP_TRIES})
        n.on_died(n.items['A'], 'mustfail')
        self.assertEqual((n.items['A']['state'], n.items['A']['next']), ('active', 'freereview'))
        self.assertIn('died', n.items['A']['mustfail_note'])

    def test_the_opus_prompt_says_exactly_what_the_script_check_proved(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}, {'id': 'B', 'touches': 'frontend/src/b.tsx'}],
                 {'A': {'mustfail': [{'rc': 0, 'mustfail_md': '# none\n', 'text': 'MUSTFAIL checked=0 findings=0'}]},
                  'B': {'mustfail': [{'rc': 0, 'mustfail_md': '# x\n',
                                      'text': 'MUSTFAIL checked=3 findings=0 failed_ok=2 exempt=0 unknown=1'}]}})
        run_until(d)
        self.assertIn('found no new test to check', (d / 'items' / 'A' / 'review.prompt.md').read_text())
        b = (d / 'items' / 'B' / 'review.prompt.md').read_text()
        self.assertIn('ran 3 new test(s)', b)
        self.assertIn('1 could not be run', b)
        self.assertNotIn('every new test fails', b)

    def test_a_free_reviewer_that_moves_head_parks_the_item(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'freereview': [{'rc': 11, 'text': 'FAILED A: the reviewer moved HEAD', 'commit': True}]}})
        n = run_until(d)
        self.assertEqual(n.items['A']['state'], 'parked')
        self.assertIn('moved HEAD', n.items['A']['reason'])

    def test_a_red_recheck_drops_the_free_builders_session(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'build': [{'rc': 14, 'text': 'BUSY A start=x model=fake/model-free', 'commit': True}],
                        'recheck': [{'rc': 1, 'text': 'tsc red'}]}})
        n = run_until(d)
        self.assertEqual(steps(d, 'A')[:4], ['build', 'recheck', 'pickup', 'mustfail'])
        self.assertIsNone(n.items['A'].get('model'))
        self.assertNotIn('Agent: opencode', (d / 'items' / 'A' / 'commit-message.txt').read_text())

    def test_a_sonnet_build_gets_the_script_check_but_no_free_review(self):
        d = make([{'id': 'A', 'keep': True}], {'A': {'mustfail': [{'rc': 0, 'mustfail_md': MF}]}})
        run_until(d)
        self.assertEqual(steps(d, 'A'), ['pickup', 'mustfail', 'review', 'squash', 'land'])
        self.assertIn('1 passed (findings)', (d / 'items' / 'A' / 'review.prompt.md').read_text())


ONE_PASS = '## Review\n\nCode: APPROVE\nProduct: {p}\n\nRule candidates:\n- {c}\n'


class OnePassReview(unittest.TestCase):
    def test_ship_lands_and_the_commit_carries_the_product_verdict(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'review': [{'text': ONE_PASS.format(p='SHIP', c='none')}]}})
        n = run_until(d)
        self.assertEqual(n.items['A']['product'], 'SHIP')
        self.assertIn('product: SHIP (in the same Opus review)', (d / 'items' / 'A' / 'commit-message.txt').read_text())
        self.assertEqual(n.items['A']['rule_candidates'], [])
        self.assertNotIn('rules', steps(d, '_close'))

    def test_ship_with_changes_goes_to_a_fix_round(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'review': [{'text': ONE_PASS.format(p='SHIP WITH CHANGES', c='none')
                                    + '| 1 | Important | PRODUCT | x | long label | y | z |\n'}],
                        'rereview': [{'text': ONE_PASS.format(p='SHIP', c='none')}]}})
        n = run_until(d)
        self.assertEqual(steps(d, 'A')[3:7], ['review', 'fix', 'rereview', 'squash'])
        self.assertEqual(n.items['A']['opus_findings'], 1)

    def test_rethink_parks_for_the_owner(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'review': [{'text': ONE_PASS.format(p='RETHINK — the owner must choose', c='none')}]}})
        n = run_until(d)
        self.assertEqual(n.items['A']['state'], 'parked')
        self.assertIn('RETHINK', n.items['A']['reason'])

    def test_rule_candidates_become_a_reviewed_rules_commit_at_close(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'review': [{'text': ONE_PASS.format(p='n/a — backend only',
                                                            c='Important: a status line that claims more than '
                                                              'the check proved — e.g. x.py:3')}]}})
        n = run_until(d)
        self.assertEqual(self.close(d), ['rules', 'rulesreview', 'rulesapply', 'full', 'walk', 'closecommit',
                                         'graphify'])
        self.assertTrue(n.run['rules']['committed'])
        self.assertIn('claims more than the check proved', (d / 'items' / '_close' / 'rules.prompt.md').read_text())
        spec = json.loads(next((d / 'items' / '_close').glob('*-rulesapply.spec.json')).read_text())
        self.assertEqual(spec['real_cmd'][-2:], ['--', 'docs/plans/AGENT.md'])
        self.assertIn('Added to the recurring-mistakes list', (d / 'REPORT.md').read_text())
        self.assertIn('product: n/a — no user-visible change', (d / 'items' / 'A' / 'commit-message.txt').read_text())

    def test_a_rejected_rules_change_is_kept_as_a_proposal(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'review': [{'text': ONE_PASS.format(p='SHIP', c='Suggestion: x')}]},
                  '_close': {'rulesreview': [{'text': 'Verdict: CHANGES REQUESTED'}],
                             'rulesapply': [{'rc': 0, 'main_commit': False}]}})
        n = run_until(d)
        self.assertFalse(n.run['rules']['committed'])
        self.assertIn('restore-main docs/plans/AGENT.md', calls(d))
        self.assertIn('Not committed (the Opus review said CHANGES REQUESTED', (d / 'REPORT.md').read_text())

    def test_more_than_three_new_rules_are_never_reviewed_or_committed(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'review': [{'text': ONE_PASS.format(p='SHIP', c='Important: y')}]},
                  '_close': {'rules': [{'text': 'CHANGED', 'new_rules': 5,
                                        'main_dirty': ['docs/rules/review-checklist.md', 'frontend/src/x.tsx']}]}})
        n = run_until(d)
        self.assertEqual(self.close(d)[:2], ['rules', 'full'])
        self.assertIn('5 checklist rules', n.run['rules']['why'])
        self.assertIn('restore-main frontend/src/x.tsx', calls(d))

    def test_the_rules_run_leaves_edits_it_did_not_make_alone(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'review': [{'text': ONE_PASS.format(p='SHIP', c='Important: y')}]},
                  '_docs': {'docs': [{'text': 'DONE: x', 'main_commit': True, 'main_dirty': ['.idea/php.xml']}]},
                  '_close': {'rules': [{'text': 'CHANGED', 'main_dirty': ['.idea/php.xml', 'docs/plans/AGENT.md']}]}})
        n = run_until(d)
        self.assertTrue(n.run['rules']['committed'])
        self.assertFalse([c for c in calls(d) if c.startswith('restore-main') and '.idea' in c])

    def test_rule_files_with_someone_elses_edits_are_not_touched(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'review': [{'text': ONE_PASS.format(p='SHIP', c='Important: y')}]},
                  '_docs': {'docs': [{'text': 'DONE: x', 'main_commit': True,
                                      'main_dirty': ['docs/rules/review-checklist.md']}]}})
        n = run_until(d)
        self.assertNotIn('rules', steps(d, '_close'))
        self.assertIn('already had uncommitted edits', n.run['rules']['why'])

    def test_a_rules_run_that_keeps_dying_leaves_nothing_and_says_so(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}])
        n = night.Night(d)
        n.run['close'] = {'id': '_close', 'lane': '-', 'lane_dir': str(d), 'state': 'active', 'next': None,
                          'running': None, 'tries': {'rules': night.STEP_TRIES}, 'done': []}
        n.run['rules_dirty_before'] = ['.idea/php.xml']
        n.env.state(lambda st: st.__setitem__('main_dirty', ['.idea/php.xml', 'docs/plans/AGENT.md']))
        n.on_died(n.run['close'], 'rules')
        self.assertIn('restore-main docs/plans/AGENT.md', calls(d))
        self.assertFalse(n.run['rules']['committed'])
        self.assertIn('died', n.run['rules']['why'])
        self.assertIn('rules', n.run['close']['done'])

    def test_a_rules_review_that_never_ran_commits_nothing(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}])
        n = night.Night(d)
        c = n.run['close'] = {'id': '_close', 'lane': '-', 'lane_dir': str(d), 'state': 'active', 'next': None,
                              'running': None, 'tries': {'rulesreview': night.STEP_TRIES}, 'done': ['rules']}
        n.run['rules_changed'] = ['docs/plans/AGENT.md']
        n.on_died(c, 'rulesreview')
        spec = n.close_spec(c, 'rulesapply')
        self.assertEqual(spec['cmd'], ['true'])
        self.assertFalse(n.run['rules']['committed'])
        self.assertIn('no Opus review', n.run['rules']['why'])
        self.assertIn('restore-main docs/plans/AGENT.md', calls(d))

    def close(self, d):
        return steps(d, '_close')


class SharedDocs(unittest.TestCase):
    def test_docs_writer_runs_after_the_landing_and_the_close_commit_names_it(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'build': [{'rc': 0, 'text': 'OK A model=fake/model-free', 'commit': True,
                                   'docs_note': 'The badge shows on the Endpoints tab.\nHandbook: endpoints.md'}]}})
        n = run_until(d)
        self.assertEqual(steps(d, '_docs'), ['docs'])
        self.assertEqual(n.items['A']['docs'], 'done')
        prompt = (d / 'items' / '_docs' / 'docs.prompt.md').read_text()
        self.assertIn(str(d / 'items' / 'A' / 'docs-note.md'), prompt)
        self.assertIn('Docs: the shared docs follow in the run\'s docs commit',
                      (d / 'items' / 'A' / 'commit-message.txt').read_text())
        self.assertIn('docs writer in docs-1', (d / 'items' / '_close' / 'commit-message.txt').read_text())
        self.assertGreater(n.run['spend']['docs writer'], 0)

    def test_docs_writer_waits_for_items_in_flight_then_writes_once(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}, {'id': 'B', 'touches': 'frontend/src/b.tsx'}],
                 {'B': {'build': [{'rc': 0, 'text': 'OK B model=fake/model-free', 'commit': True, 'sleep': 1.5}]}})
        n = run_until(d)
        self.assertEqual(steps(d, '_docs'), ['docs'])
        self.assertEqual(n.run['docs_job']['batch'], ['A', 'B'])

    def test_a_none_docs_note_needs_no_docs_writer(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'build': [{'rc': 0, 'text': 'OK A model=fake/model-free', 'commit': True,
                                   'docs_note': 'none — an internal rename'}]}})
        n = run_until(d)
        self.assertEqual(steps(d, '_docs') + [s for s in steps(d, '_close') if s == 'docs'], [])
        self.assertEqual(n.items['A']['docs'], 'none')
        self.assertIn('Docs: none — an internal rename', (d / 'items' / 'A' / 'commit-message.txt').read_text())

    def test_shared_docs_are_taken_out_at_the_squash_and_kept_as_a_draft(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'build': [{'rc': 0, 'text': 'OK A model=fake/model-free', 'commit': True,
                                   'shared': [['README.md', True], ['docs/handbook/new page.md', False]]}]}})
        n = run_until(d)
        spec = json.loads(next((d / 'items' / 'A').glob('*-squash.spec.json')).read_text())
        script = spec['real_cmd'][2]
        self.assertIn("git restore -q --staged --worktree --source=\"$1\" -- README.md", script)
        self.assertIn("git rm -q -f -- 'docs/handbook/new page.md'", script)
        self.assertIn('stripped-docs.diff', script)
        self.assertEqual(n.items['A']['stripped'], ['README.md', 'docs/handbook/new page.md'])
        self.assertEqual(n.items['A']['docs'], 'done')     # stripped edits always go to the docs writer

    def test_a_failing_docs_writer_tries_twice_then_reports_the_items(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'_docs': {'docs': [{'text': 'FAILED: could not read the note'}]},
                  '_close': {'docs': [{'text': 'FAILED: could not read the note'}]}})
        n = run_until(d)
        self.assertEqual(steps(d, '_docs'), ['docs'])           # mid-run, after the landing
        self.assertEqual(steps(d, '_close')[0], 'docs')         # and once more when the run closes
        self.assertEqual(n.items['A']['docs'], 'failed')
        self.assertIn('NOT written for A', (d / 'REPORT.md').read_text())
        self.assertTrue(any('docs-sync' in line for line in n.run['run_yourself']))

    def test_leftover_edits_of_the_docs_writer_are_discarded(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'_docs': {'docs': [{'text': 'DONE: x', 'main_commit': True,
                                      'main_dirty': ['README.md', 'backend/app/x.php']}]}})
        n = run_until(d)
        self.assertIn('restore-main README.md', calls(d))
        self.assertTrue(any('discarded: README.md' in note for note in n.run['notes']))

    def test_main_dirty_reads_real_git_paths_exactly(self):
        repo = Path(tempfile.mkdtemp(prefix='night-git-'))
        self.addCleanup(shutil.rmtree, repo, True)
        git = lambda *a: subprocess.run(['git', '-C', str(repo), *a], check=True, capture_output=True)  # noqa: E731
        git('init', '-q')
        (repo / 'docs' / 'handbook').mkdir(parents=True)
        for f in ('README.md', 'docs/handbook/new page.md', 'other.md'):
            (repo / f).write_text('a\n')
        git('add', '.')
        git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x')
        (repo / 'README.md').write_text('b\n')                     # unstaged, first line of the status
        (repo / 'docs/handbook/new page.md').write_text('b\n')
        git('add', 'docs/handbook/new page.md')                     # staged, with a space in the path
        env = night.RealEnv({'main_root': str(repo), 'common': str(repo / '.git')})
        self.assertEqual(sorted(env.main_dirty()), ['README.md', 'docs/handbook/new page.md'])
        env.restore_main(night.shared_docs(env.main_dirty()))
        self.assertEqual(env.main_dirty(), [])

    def test_a_docs_writer_at_the_usage_limit_leaves_nothing_behind(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'_docs': {'docs': [{'limit': 1, 'main_dirty': ['docs/handbook/x.md']}, {'text': 'DONE: x',
                                                                                        'main_commit': True}]}})
        n = run_until(d, lambda n: 'restore-main docs/handbook/x.md' in calls(d))
        self.assertGreater(n.run['pause_until'], time.time())      # paused, and main is clean meanwhile
        self.assertEqual(n.items['A']['docs'], 'pending')

    def test_a_docs_writer_that_commits_code_is_reported(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'_docs': {'docs': [{'text': 'DONE: x', 'main_commit': True,
                                      'main_changed': ['README.md', 'frontend/src/x.tsx', '']}]}})
        n = run_until(d)
        self.assertTrue(any('unreviewed: frontend/src/x.tsx' in note for note in n.run['notes']))
        self.assertTrue(any('frontend/src/x.tsx' in line for line in n.run['run_yourself']))

    def test_no_land_starts_while_the_docs_writer_runs(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}])
        n = night.Night(d)
        n.run['docs_job'] = {'id': '_docs', 'running': {'step': 'docs'}}
        n.items['A'].update(state='active', next='land', lane='a', lane_dir=str(d))
        n.try_start(n.items['A'], time.time())
        self.assertIsNone(n.items['A'].get('running'))


class Scheduling(unittest.TestCase):
    def test_overlapping_code_files_never_build_at_once(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/x.tsx, README.md'},
                  {'id': 'B', 'touches': 'frontend/src/x.tsx'},
                  {'id': 'C', 'touches': 'frontend/src/c.tsx, README.md'}],      # shared docs don't serialize
                 {'A': {'build': [{'sleep': 0.6, 'commit': True}]}, 'C': {'build': [{'sleep': 0.6, 'commit': True}]}})
        seen = []
        run_until(d, lambda n: seen.append({i['id'] for i in n.active() if i.get('running')
                                            and i['running']['step'] == 'build'}) and False or
                  all(i['state'] == 'landed' for i in n.items.values()))
        self.assertFalse(any({'A', 'B'} <= s for s in seen))
        self.assertTrue(any({'A', 'C'} <= s for s in seen))

    def test_lane_count_follows_free_memory(self):
        os.environ['NIGHT_FAKE_MEM_MB'] = str(night.RESERVE_MB + night.LANE_MB + 100)   # room for one lane
        try:
            d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}, {'id': 'B', 'touches': 'frontend/src/b.tsx'}],
                     {'A': {'build': [{'sleep': 0.5, 'commit': True}]}})
            most = []
            run_until(d, lambda n: most.append(len(n.lanes_in_use())) and False or
                      all(i['state'] == 'landed' for i in n.items.values()))
            self.assertEqual(max(most), 1)
        finally:
            os.environ['NIGHT_FAKE_MEM_MB'] = '64000'

    def test_restart_after_a_killed_step(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'review': [{'sleep': 30, 'text': 'Verdict: APPROVE'}, {'text': 'Verdict: APPROVE'}]}})
        n = run_until(d, lambda n: (n.items['A'].get('running') or {}).get('step') == 'review'
                      and launches(d, 'A', 'review') == 1)              # the fake has started, not just the wrapper
        os.killpg(n.items['A']['running']['pid'], signal.SIGKILL)       # a crash: no result file
        time.sleep(0.2)
        n = run_until(d)
        self.assertEqual(steps(d, 'A'), ['build', 'mustfail', 'freereview', 'review', 'squash', 'land'])   # the killed try left no call
        self.assertEqual(n.items['A']['tries']['review'], 2)
        self.assertIn('review died without a result; restarting', (d / 'events.log').read_text())

    def test_killed_build_with_work_in_the_tree_goes_to_pickup(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}], {'A': {'build': [{'sleep': 30}]}})
        n = run_until(d, lambda n: (n.items['A'].get('running') or {}).get('step') == 'build')
        n.env.state(lambda s: s['lanes']['a'].__setitem__('dirty', True))      # it had edited files
        os.killpg(n.items['A']['running']['pid'], signal.SIGKILL)
        time.sleep(0.2)
        run_until(d)
        self.assertEqual(steps(d, 'A'), ['pickup', 'mustfail', 'review', 'squash', 'land'])

    def test_usage_limit_pauses_claude_steps_and_free_steps_continue(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}, {'id': 'B'}],
                 {'B': {'plan': [{'limit': 3600}, {}]}})
        n = run_until(d, lambda n: n.run.get('pause_until', 0) > time.time() + 3000
                      and n.items['A'].get('next') == 'review' and not n.items['A'].get('running'))
        self.assertEqual(n.items['B']['next'], 'plan')                 # waits, the try is not counted
        self.assertEqual(n.items['B']['tries']['plan'], 0)
        for _ in range(5):                                             # still paused: no Claude step starts
            n = run_until(d, lambda n: True)
        self.assertFalse(any(i.get('running') for i in n.items.values()))
        later = n.run['pause_until'] + 1
        n = run_until(d, t=later)                                      # after the reset everything finishes
        self.assertEqual({i['state'] for i in n.items.values()}, {'landed'})
        self.assertEqual(steps(d, 'B'), ['plan', 'plan', 'build', 'mustfail', 'freereview', 'review', 'squash', 'land'])

    def test_limit_without_a_reset_time_backs_off(self):
        n = night.Night(make([{'id': 'A'}]))
        n.pause(None)
        self.assertAlmostEqual(n.run['pause_until'] - time.time(), 600, delta=5)
        n.pause(None)
        self.assertAlmostEqual(n.run['pause_until'] - time.time(), 1200, delta=5)

    def test_stop_lets_running_steps_end_and_starts_nothing(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}], {'A': {'build': [{'sleep': 0.4, 'commit': True}]}})
        run_until(d, lambda n: (n.items['A'].get('running') or {}).get('step') == 'build')
        (d / 'STOP').write_text('x')
        n = run_until(d)                                               # exits once the build has ended
        self.assertEqual(n.items['A']['next'], 'mustfail')
        self.assertIsNone(n.items['A']['running'])
        (d / 'STOP').unlink()
        n = run_until(d)
        self.assertEqual(n.items['A']['state'], 'landed')


class ReviewFindings(unittest.TestCase):
    """Paths the review of 2026-11-13 found: none may put unchecked or unreviewed code on main."""

    def test_red_checks_after_the_landing_rebase_park_instead_of_retrying(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}], {'A': {'land': [{'rc': 1, 'text': (
            'lane: checks failed on the rebased lane a (log above); lane/a is rebased but not landed')}]}})
        n = run_until(d)
        self.assertEqual(steps(d, 'A').count('land'), 1)       # a retry would land it unchecked
        self.assertEqual(n.items['A']['state'], 'parked')

    def test_other_land_failures_retry(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'land': [{'rc': 1, 'text': 'main has uncommitted changes'}, {'rc': 0}]}})
        run = night.load(d / 'run.json')
        night.save(d / 'run.json', run)
        night.LAND_RETRY_S, saved = 0, night.LAND_RETRY_S
        try:
            n = run_until(d)
        finally:
            night.LAND_RETRY_S = saved
        self.assertEqual(n.items['A']['state'], 'landed')

    def test_finish_lets_a_runner_that_is_checking_its_commit_end(self):
        # free-agent-run.sh moves HEAD back to the start commit while verify.sh runs: only its phase tells.
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}], {'A': {'build': [{'sleep': 1.5, 'commit': True}]}})
        n = run_until(d, lambda n: (n.items['A'].get('running') or {}).get('step') == 'build')
        n.env.state(lambda s: s['lanes']['a'].update(phase='verify', ticks=[1, 10]))
        night.save(d / 'FINISH', {'no_push': False})
        n = run_until(d)
        self.assertEqual(steps(d, 'A'), ['build', 'mustfail', 'freereview', 'review', 'squash', 'land'])

    def test_finish_still_stops_a_runner_that_is_only_starting_a_model(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}], {'A': {'build': [{'sleep': 30}]}})
        n = run_until(d, lambda n: (n.items['A'].get('running') or {}).get('step') == 'build')
        n.env.state(lambda s: s['lanes']['a'].update(phase='start', ticks=[1, 10], dirty=True))
        night.save(d / 'FINISH', {'no_push': False})
        n = run_until(d)
        self.assertEqual(n.items['A']['state'], 'parked')
        self.assertIn('1 of 10 tasks ticked', n.items['A']['reason'])

    def test_rereview_after_a_failed_free_fix_covers_the_free_fix_commit_too(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'review': [{'text': 'Verdict: CHANGES REQUESTED'}],
                        'fix': [{'rc': 11, 'text': 'FAILED A: verify red', 'commit': True}]}})
        n = run_until(d)
        self.assertEqual(steps(d, 'A'), ['build', 'mustfail', 'freereview', 'review', 'fix', 'fixer', 'rereview', 'squash', 'land'])
        prompt = next((d / 'items' / 'A').glob('*rereview.prompt.md'), None) or d / 'items' / 'A' / 'rereview.prompt.md'
        self.assertIn('git diff a-build-1..HEAD', prompt.read_text())    # from before the free fix's commit

    def test_push_sends_exactly_the_checked_closing_commit(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}])
        finish_once_started(d)
        run_until(d)
        spec = night.load(next((d / 'items' / '_close').glob('*-push.spec.json')))
        self.assertEqual(spec['real_cmd'], ['git', 'push', 'origin', 'close-1:refs/heads/main'])

    def test_staged_owner_files_block_the_closing_commit_and_the_push(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}])
        finish_once_started(d)
        night.FakeEnv(night.load(d / 'run.json')).state(lambda s: s.__setitem__('staged', True))
        n = run_until(d)
        self.assertEqual(steps(d, '_close'), ['full', 'walk', 'graphify'])
        self.assertIn('there is no closing commit', (d / 'REPORT.md').read_text())

    def test_finish_after_close_refuses_when_main_moved(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}])
        n = run_until(d)
        n.env.state(lambda s: s.__setitem__('main', 'owner-commit'))
        os.environ['NIGHT_DIR'] = str(d.parent)
        try:
            night.main(['finish', '--run', d.name])
        finally:
            del os.environ['NIGHT_DIR']
        self.assertNotIn('push', ' '.join(calls(d)).split())
        self.assertIn('local main moved past the checked closing commit', (d / 'REPORT.md').read_text())

    def test_a_step_inside_a_run_cannot_finish_it(self):
        os.environ['NIGHT_STEP'] = '1'
        try:
            with self.assertRaises(SystemExit):
                night.main(['finish'])
        finally:
            del os.environ['NIGHT_STEP']


class FinishAndClose(unittest.TestCase):
    def close_calls(self, d):
        return steps(d, '_close')

    def test_a_drained_run_closes_without_pushing(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}])
        n = run_until(d)
        self.assertEqual(self.close_calls(d), ['full', 'walk', 'closecommit', 'graphify'])
        self.assertEqual(n.run['phase'], 'closed')
        self.assertNotIn('push', calls(d))
        report = (d / 'REPORT.md').read_text()
        self.assertIn('not pushed yet: `scripts/night.py finish` pushes', report)
        self.assertIn('- A: picked the fake way', report)                  # decisions from the item commit
        msg = (d / 'items' / '_close' / 'commit-message.txt').read_text()
        self.assertIn('Feature: complete', msg)
        self.assertTrue(msg.rstrip().endswith(night.CO_AUTHOR))

    def test_finish_then_closes_with_the_push(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}])
        finish_once_started(d)
        n = run_until(d)
        self.assertEqual(self.close_calls(d), ['full', 'walk', 'closecommit', 'push', 'graphify'])
        self.assertTrue(n.run['push']['ok'])
        self.assertIn('pushed to origin/main at `close-1`', (d / 'REPORT.md').read_text())

    def test_finish_on_a_run_that_closed_by_itself_pushes(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}])
        run_until(d)
        os.environ['NIGHT_DIR'] = str(d.parent)
        try:
            night.main(['finish', '--run', d.name])
        finally:
            del os.environ['NIGHT_DIR']
        self.assertIn('push close-1', calls(d))
        self.assertIn('pushed to origin/main', (d / 'REPORT.md').read_text())

    def test_a_red_full_run_never_pushes(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}], {'_close': {'full': [{'rc': 1, 'text': 'phpunit red'}]}})
        finish_once_started(d)
        n = run_until(d)
        self.assertEqual(self.close_calls(d), ['full', 'walk', 'graphify'])
        self.assertNotIn('push', n.run)
        self.assertIn('not pushed: the full check run was red', (d / 'REPORT.md').read_text())

    def test_no_push_closes_without_pushing(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}])
        finish_once_started(d, no_push=True)
        run_until(d)
        self.assertNotIn('push', self.close_calls(d))
        self.assertIn('not pushed (finish --no-push)', (d / 'REPORT.md').read_text())

    def test_finish_while_lanes_are_mid_build(self):
        long = {'build': [{'sleep': 30}]}
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}, {'id': 'B', 'touches': 'frontend/src/b.tsx'},
                  {'id': 'C', 'touches': 'frontend/src/c.tsx'}], {'A': long, 'B': long}, lanes=2)
        n = run_until(d, lambda n: all((n.items[i].get('running') or {}).get('step') == 'build' for i in 'AB'))
        n.env.state(lambda s: (s['lanes']['a'].update(ticks=[6, 10], dirty=True),
                               s['lanes']['b'].update(ticks=[2, 10], dirty=True)))
        night.save(d / 'FINISH', {'no_push': False})
        n = run_until(d)
        self.assertEqual(steps(d, 'A'), ['pickup', 'mustfail', 'review', 'squash', 'land'])   # 6 of 10 ticked: Sonnet finishes it
        self.assertEqual(n.items['A']['state'], 'landed')
        self.assertEqual(n.items['B']['state'], 'parked')                          # 2 of 10: parked, work kept
        self.assertIn('2 of 10 tasks ticked', n.items['B']['reason'])
        self.assertNotIn('lane-rm b', calls(d))
        self.assertEqual(n.items['C']['state'], 'parked')                          # never started
        self.assertNotIn('lane-new c', calls(d))
        report = (d / 'REPORT.md').read_text()
        self.assertIn('scripts/lane.sh rm b', report)
        self.assertIn('pushed to origin/main', report)

    def test_finish_lets_a_build_that_already_committed_end_on_its_own(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}], {'A': {'build': [{'sleep': 1.5, 'commit': True}]}})
        n = run_until(d, lambda n: (n.items['A'].get('running') or {}).get('step') == 'build')
        n.env.state(lambda s: s['lanes']['a'].update(head='a-agent-commit'))     # the runner is checking it
        night.save(d / 'FINISH', {'no_push': False})
        n = run_until(d)
        self.assertEqual(steps(d, 'A'), ['build', 'mustfail', 'freereview', 'review', 'squash', 'land'])
        self.assertEqual(n.items['A']['state'], 'landed')

    def test_finish_parks_an_item_still_being_planned_and_removes_its_empty_lane(self):
        d = make([{'id': 'A'}], {'A': {'plan': [{'sleep': 30, 'text': 'FIT: free', 'plan': True}]}})
        run_until(d, lambda n: (n.items['A'].get('running') or {}).get('step') == 'plan')
        night.save(d / 'FINISH', {'no_push': False})
        n = run_until(d)
        self.assertEqual(n.items['A']['state'], 'parked')
        self.assertIn('lane-rm a', calls(d))
        self.assertEqual(self.close_calls(d), [])                                  # nothing landed: nothing to check

    def test_walk_is_skipped_when_claude_is_paused_at_finish(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}])
        n = run_until(d, lambda n: n.items['A']['state'] == 'landed')
        n.run['pause_until'] = time.time() + 3600
        n.save()
        night.save(d / 'FINISH', {'no_push': False})
        n = run_until(d)
        self.assertNotIn('walk', self.close_calls(d))
        self.assertIn('push', self.close_calls(d))
        self.assertIn('not run: Claude steps were paused', (d / 'REPORT.md').read_text())

    def test_owner_stash_is_restored_and_the_stack_stopped_at_close(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}])
        run = night.load(d / 'run.json')
        run.update(stash={'hash': 'h', 'message': 'night keep r1', 'files': 3}, stack_started=True)
        night.save(d / 'run.json', run)
        n = run_until(d)
        self.assertIn('stash-pop night keep r1', calls(d))
        self.assertIn('stack-stop', calls(d))
        self.assertTrue(n.run['stash']['restored'])


class OwnerStash(unittest.TestCase):
    """stash_owner_work against a real throwaway git repo (no fake runner)."""

    def repo(self, ignore_settings):
        root = Path(tempfile.mkdtemp(prefix='night-stash-'))
        self.addCleanup(shutil.rmtree, root, True)
        git = lambda *a: subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *a], cwd=root,
                                        capture_output=True, text=True, check=True)
        git('init', '-q')
        git('config', 'core.excludesFile', os.devnull)    # the machine's global ignore list must not decide
        git('config', 'user.name', 't')                    # stash_owner_work's own git calls need an identity
        git('config', 'user.email', 't@t')
        (root / '.gitignore').write_text('.claude/settings.local.json\n' if ignore_settings else '')
        (root / 'a.txt').write_text('one\n')
        git('add', '.')
        git('commit', '-qm', 'init')
        (root / '.claude').mkdir()
        (root / '.claude' / 'settings.local.json').write_text('{}\n')
        (root / 'a.txt').write_text('two\n')
        (root / 'new.md').write_text('untracked\n')
        return root, git

    def test_an_ignored_settings_file_does_not_break_the_stash(self):
        root, git = self.repo(ignore_settings=True)
        stash = night.stash_owner_work(root, 'r1')
        self.assertEqual(stash['message'], 'night keep r1')
        self.assertEqual(git('status', '--porcelain').stdout.strip(), '')
        self.assertTrue((root / '.claude' / 'settings.local.json').exists())
        self.assertIn('new.md', git('show', '--name-only', '--format=', 'stash@{0}^3').stdout)

    def test_a_settings_file_that_is_not_ignored_stays_out_of_the_stash(self):
        root, git = self.repo(ignore_settings=False)
        night.stash_owner_work(root, 'r1')
        self.assertEqual(git('status', '--porcelain').stdout.strip(), '?? .claude/')
        self.assertNotIn('settings.local.json', git('show', '--name-only', '--format=', 'stash@{0}^3').stdout)


class ClaudeDocsNote(unittest.TestCase):
    """Claude Code refuses writes under .git/, where the runner keeps its docs note: a Claude worker writes its note
    beside the lanes instead (or puts it in its reply), and the script brings it to the docs writer."""
    NOTE = 'The badge shows on the Endpoints tab.\nHandbook: endpoints.md'

    def docs_note(self, d):
        return (d / 'items' / 'A' / 'docs-note.md').read_text()

    def test_a_note_a_claude_worker_writes_outside_git_reaches_the_docs_writer(self):
        d = make([{'id': 'A', 'keep': True}], {'A': {'pickup': [{'text': 'DONE: abc', 'commit': True,
                                                                   'worker_note': self.NOTE}]}})
        n = run_until(d)
        self.assertEqual(n.items['A']['state'], 'landed')
        self.assertEqual(self.docs_note(d), self.NOTE)
        self.assertIn(str(d / 'items' / 'A' / 'docs-note.md'), (d / 'items' / '_docs' / 'docs.prompt.md').read_text())
        prompt = (d / 'items' / 'A' / 'pickup.prompt.md').read_text()
        where = night.worker_note_path(d / 'fake-lanes' / 'a', 'A')
        self.assertIn(f'write the docs note {where} ', prompt)
        self.assertNotIn('fake-runner', prompt.split('write the docs note')[1].split(' ')[0])
        self.assertEqual(where.parent.name, '.docs-notes')                  # next to the lanes, not under .git
        self.assertIn('--add-dir', json.loads(next((d / 'items' / 'A').glob('*-pickup.spec.json')).read_text())['real_cmd'])

    def test_a_note_in_the_reply_is_saved_when_the_worker_could_not_write_a_file(self):
        reply = ('Built and committed.\n\n**Docs note (for the docs writer)**\n- ' + self.NOTE.replace('\n', '\n- ') +
                 '\n\nDONE: abc')
        d = make([{'id': 'A', 'keep': True}], {'A': {'pickup': [{'text': reply, 'commit': True}]}})
        n = run_until(d)
        self.assertEqual(n.items['A']['state'], 'landed')
        self.assertEqual(n.items['A']['docs'], 'done')
        self.assertIn('- The badge shows on the Endpoints tab.', self.docs_note(d))
        self.assertNotIn('DONE: abc', self.docs_note(d))

    def test_a_free_agents_note_is_handed_to_the_worker_and_kept_when_it_does_not_change_it(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'build': [{'rc': 11, 'text': 'FAILED A: tsc red', 'commit': True, 'docs_note': 'free note'}]}})
        n = run_until(d)
        self.assertEqual(n.items['A']['state'], 'landed')
        self.assertEqual(self.docs_note(d), 'free note')
        self.assertEqual(night.worker_note_path(d / 'fake-lanes' / 'a', 'A').read_text(), 'free note')

    def test_a_fixer_whose_findings_were_about_the_note_needs_no_commit(self):
        cr = [{'text': 'Verdict: CHANGES REQUESTED\n| 1 | Important | the docs note names no handbook page |'}]
        d = make([{'id': 'A', 'keep': True}], {
            'A': {'pickup': [{'worker_note': 'old note'}], 'review': cr,
                  'fixer': [{'text': 'DONE: note fixed', 'commit': False, 'worker_note': 'better note'}]}})
        n = run_until(d)
        self.assertEqual(steps(d, 'A'), ['pickup', 'mustfail', 'review', 'fixer', 'rereview', 'squash', 'land'])
        self.assertEqual(n.items['A']['state'], 'landed')
        self.assertEqual(self.docs_note(d), 'better note')

    def test_extracting_a_note_from_a_reply(self):
        text = 'Done.\n\n## Docs note (for the docs writer)\n- one\n- two\n  more\n\nOther prose.\n\nDONE: abc'
        self.assertEqual(night.extract_docs_note(text), '- one\n- two\n  more')
        self.assertEqual(night.extract_docs_note('x\nDocs note: none — a rename\nDONE: a'), 'none — a rename')
        self.assertEqual(night.extract_docs_note('**Docs note:**\n- a\n**Next**\n- b'), '- a')
        # a sentence that only starts with the words, or says the write failed, is no note
        self.assertIsNone(night.extract_docs_note('Docs note written at /x/y.md\nDONE: a'))
        self.assertIsNone(night.extract_docs_note('The docs note could not be written.\nDONE: a'))
        self.assertIsNone(night.extract_docs_note('- **Docs note (Important):** this is the blocker. It was denied.'))
        self.assertIsNone(night.extract_docs_note('Docs note: writing it was denied as a sensitive file\nPARKED: x'))
        self.assertIsNone(night.extract_docs_note('no note here'))
        self.assertEqual(night.extract_docs_note('## Docs note\nSaved search now keeps the last query.\nDONE: x'),
                         'Saved search now keeps the last query.')           # real notes may start with "Saved ..."
        self.assertEqual(night.extract_docs_note('Docs note: Written replies show a Copy button; access denied banner stays.\nDONE: x'),
                         'Written replies show a Copy button; access denied banner stays.')
        self.assertIsNone(night.extract_docs_note('## Docs note\nThe write was denied as a sensitive file.\nDONE: x'))
        self.assertIsNone(night.extract_docs_note('## Docs note\n- unchanged\nDONE: x'))
        # a blank line after the heading is not the end of the note; the bare words the prompt asks for are a heading
        self.assertEqual(night.extract_docs_note('### Docs note\n\nThe badge shows.\nHandbook: x.md\n\nDONE: x'),
                         'The badge shows.\nHandbook: x.md')
        self.assertEqual(night.extract_docs_note('Built.\n\nDocs note\n- a\n- b\nDONE: x'), '- a\n- b')
        self.assertEqual(night.extract_docs_note('Docs note (for the docs writer)\n- a\n\nDONE: x'), '- a')

    def test_a_reply_that_only_says_the_note_is_unchanged_keeps_the_note(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}], {'A': {
            'build': [{'rc': 11, 'text': 'FAILED A: tsc red', 'commit': True, 'docs_note': 'free note about the badge'}],
            'pickup': [{'text': 'Docs note: unchanged, still accurate.\n\nDONE: abc', 'commit': True}]}})
        n = run_until(d)
        self.assertEqual(n.items['A']['state'], 'landed')
        self.assertEqual(self.docs_note(d), 'free note about the badge')

    def test_a_fixer_that_did_nothing_but_call_the_note_unchanged_is_not_done(self):
        cr = [{'text': 'Verdict: CHANGES REQUESTED\n| 1 | Important |'}]
        d = make([{'id': 'A', 'keep': True}], {'A': {
            'pickup': [{'worker_note': 'The badge shows on the Endpoints tab.\nHandbook: endpoints.md'}], 'review': cr,
            'fixer': [{'text': 'Docs note: unchanged.\nDONE: nothing', 'commit': False}]}})
        n = run_until(d)
        self.assertEqual(n.items['A']['state'], 'parked')
        self.assertIn('without one clean commit', n.items['A']['reason'])


class AddItems(unittest.TestCase):
    def add(self, d, *args):
        os.environ['NIGHT_DIR'] = str(d.parent)
        out = io.StringIO()
        try:
            with mock.patch.object(night, 'spawn_loop'), contextlib.redirect_stdout(out):
                night.main(['add', '--run', d.name, *args])
        finally:
            del os.environ['NIGHT_DIR']
        return out.getvalue()

    def test_added_items_join_a_stopped_run_and_land(self):
        d = make([{'id': 'A'}])
        (d / 'STOP').write_text('1')
        self.assertIn('added 2 item(s)', self.add(d, 'B keep - second', 'C - third [after: B]'))
        self.assertFalse((d / 'STOP').exists())
        n = run_until(d)
        self.assertEqual(n.run['items'], ['A', 'B', 'C'])
        self.assertEqual([n.items[i]['state'] for i in 'ABC'], ['landed'] * 3)
        self.assertEqual((n.items['B']['keep'], n.items['C']['after']), (True, ['B']))

    def test_before_puts_the_new_items_ahead_in_the_queue(self):
        d = make([{'id': 'A'}, {'id': 'B'}])
        with self.assertRaisesRegex(SystemExit, 'is not in run'):
            self.add(d, 'C', '--before', 'Z')
        self.assertEqual(night.load(d / 'run.json')['items'], ['A', 'B'])
        (d / 'STOP').write_text('1')
        self.assertIn('not started', self.add(d, 'C', 'D', '--before', 'B', '--no-start'))
        self.assertEqual(night.load(d / 'run.json')['items'], ['A', 'C', 'D', 'B'])
        self.assertTrue((d / 'STOP').exists())

    def test_lanes_changes_a_stopped_open_run_only(self):
        d = make([{'id': 'A'}])

        def lanes(count):
            with mock.patch.dict(os.environ, {'NIGHT_DIR': str(d.parent)}), contextlib.redirect_stdout(io.StringIO()):
                night.main(['lanes', count, '--run', d.name])
            return night.load(d / 'run.json')['settings']['lanes']

        self.assertEqual((lanes('2'), lanes('0'), lanes('99')), (2, 1, night.MAX_LANES))
        with mock.patch.object(night, 'loop_alive', return_value=True):
            with self.assertRaisesRegex(SystemExit, 'is running'):
                lanes('2')
        run_until(d)
        with self.assertRaisesRegex(SystemExit, 'is closed'):
            lanes('2')

    def test_refused_while_the_loop_runs_with_uncommitted_files_or_after_a_parked_item(self):
        d = make([{'id': 'A'}])
        with mock.patch.object(night, 'loop_alive', return_value=True):
            with self.assertRaisesRegex(SystemExit, 'is running'):
                self.add(d, 'B')
        with mock.patch.object(night, 'uncommitted', return_value=['docs/backlog.md']):
            with self.assertRaisesRegex(SystemExit, 'commit these first.*(.|\n)*resume'):
                self.add(d, 'B')
        item = night.load(d / 'items' / 'A' / 'item.json')
        night.save(d / 'items' / 'A' / 'item.json', {**item, 'state': 'parked'})
        with self.assertRaisesRegex(SystemExit, 'waits for a parked item'):
            self.add(d, 'B - x [after: A]')
        self.assertEqual(night.load(d / 'run.json')['items'], ['A'])

    def test_refused_for_a_known_id_a_finishing_run_and_a_closed_run(self):
        d = make([{'id': 'A'}])
        with self.assertRaisesRegex(SystemExit, 'already in run'):
            self.add(d, 'A')
        (d / 'FINISH').write_text('{}')
        with self.assertRaisesRegex(SystemExit, 'finishing or closed'):
            self.add(d, 'B')
        (d / 'FINISH').unlink()
        run_until(d)
        with self.assertRaisesRegex(SystemExit, 'finishing or closed'):
            self.add(d, 'B')


class Salvage(unittest.TestCase):
    def salvage(self, d, *args):
        os.environ['NIGHT_DIR'] = str(d.parent)
        out = io.StringIO()
        try:
            with mock.patch.object(night, 'spawn_loop'), contextlib.redirect_stdout(out):
                night.main(['salvage', '--run', d.name, '--no-wait', *args])
        finally:
            del os.environ['NIGHT_DIR']
        return out.getvalue()

    def parked(self, scenario, **kw):
        d = make([{'id': 'A', 'keep': True}], scenario)
        n = run_until(d)
        self.assertEqual((n.items['A']['state'], n.run['phase']), ('parked', 'closed'))
        return d

    def test_a_parked_worker_item_goes_back_to_its_step_and_the_run_closes_again(self):
        reply = '**Docs note (for the docs writer)**\n- The badge shows on the Endpoints tab.\n\nPARKED: allow writing x'
        d = self.parked({'A': {'pickup': [{'text': reply, 'commit': False}, {'text': 'DONE: abc', 'commit': True}]}})
        self.assertEqual(steps(d, '_close'), [])
        out = self.salvage(d, 'A', '--no-push')
        self.assertIn('salvage A: back to pickup', out)
        n = run_until(d)
        self.assertEqual(n.items['A']['state'], 'landed')
        self.assertEqual(steps(d, 'A'), ['pickup', 'pickup', 'mustfail', 'review', 'squash', 'land'])
        task = (d / 'items' / 'A' / 'pickup.prompt.md').read_text()
        self.assertIn('An earlier worker already worked on this item', task)
        self.assertIn('PARKED: allow writing x'.split(': ', 1)[1], task)
        self.assertIn('The docs note so far is saved', task)            # recovered from the parked worker's reply
        self.assertIn('The badge shows on the Endpoints tab.', (d / 'items' / 'A' / 'docs-note.md').read_text())
        self.assertEqual(steps(d, '_docs'), ['docs'])
        self.assertEqual(steps(d, '_close'), ['full', 'walk', 'closecommit', 'graphify'])        # no push
        self.assertNotIn('push', calls(d))
        self.assertEqual((n.run['phase'], len(n.run['earlier_closes']), n.items['A']['salvaged']), ('closed', 1, 1))
        self.assertIn('after salvage 1: 1 item(s) landed in this close, 1 in all', (d / 'items' / '_close' / 'commit-message.txt').read_text())
        self.assertIn('Salvaged: re-queued', (d / 'REPORT.md').read_text())
        self.assertTrue((d / 'REPORT.before-salvage-1.md').exists())
        self.assertNotIn('salvage_reason', n.items['A'])                # cleared once the worker delivered

    def test_a_stopped_run_salvaged_with_no_push_finishes_without_pushing(self):
        d = self.parked({'A': {'pickup': [{'text': 'PARKED: x', 'commit': False}, {'text': 'DONE: a', 'commit': True}]}})
        r = night.load(d / 'run.json')
        r['phase'] = 'running'                              # finish, then stop: the run is open, FINISH asks for a push
        r.pop('close', None)
        night.save(d / 'run.json', r)
        night.save(d / 'FINISH', {'no_push': False})
        self.salvage(d, 'A', '--no-push')
        self.assertTrue(night.load(d / 'FINISH')['no_push'])
        n = run_until(d)
        self.assertEqual((n.items['A']['state'], n.run['phase']), ('landed', 'closed'))
        self.assertNotIn('push', calls(d))

    def test_no_push_alone_does_not_make_an_open_run_finish(self):
        d = self.parked({'A': {'pickup': [{'text': 'PARKED: x', 'commit': False}, {'text': 'DONE: a', 'commit': True}]}})
        r = night.load(d / 'run.json')
        r['phase'] = 'running'                              # stopped mid-night, no finish
        r.pop('close', None)
        night.save(d / 'run.json', r)
        self.salvage(d, 'A', '--no-push')
        self.assertFalse((d / 'FINISH').exists())
        n = run_until(d)
        self.assertEqual((n.items['A']['state'], n.run['phase']), ('landed', 'closed'))
        self.assertNotIn('push', calls(d))

    def test_a_close_cut_short_after_the_rule_feedback_puts_the_rule_edits_back(self):
        d = self.parked({'A': {'pickup': [{'text': 'PARKED: x', 'commit': False}, {'text': 'DONE: a', 'commit': True}]}})
        r = night.load(d / 'run.json')
        r.update(phase='closing', rules_changed=['docs/plans/AGENT.md'])     # rules ran, the commit never did
        night.save(d / 'run.json', r)
        night.Night(d).env.state(lambda s: s.update(main_dirty=['docs/plans/AGENT.md']))
        self.salvage(d, 'A', '--no-push')
        self.assertIn('restore-main docs/plans/AGENT.md', calls(d))
        self.assertEqual(night.Night(d).env.main_dirty(), [])
        n = run_until(d)
        self.assertEqual(n.items['A']['state'], 'landed')
        rules = n.run['earlier_closes'][0]['rules']
        self.assertFalse(rules['committed'])
        self.assertIn('cut short by a salvage', rules['why'])

    def test_a_close_that_died_during_the_rule_feedback_puts_the_rule_edits_back(self):
        d = self.parked({'A': {'pickup': [{'text': 'PARKED: x', 'commit': False}, {'text': 'DONE: a', 'commit': True}]}})
        r = night.load(d / 'run.json')
        r.update(phase='closing', rules_dirty_before=['.idea/php.xml'])      # the step started; rules_changed never set
        night.save(d / 'run.json', r)
        night.Night(d).env.state(lambda s: s.update(main_dirty=['.idea/php.xml', 'docs/plans/AGENT.md', 'README.md']))
        self.salvage(d, 'A', '--no-push')
        self.assertIn('restore-main docs/plans/AGENT.md', calls(d))
        self.assertEqual(night.Night(d).env.main_dirty(), ['.idea/php.xml', 'README.md'])   # only the rule files go back
        n = run_until(d)
        self.assertEqual(n.items['A']['state'], 'landed')
        self.assertFalse(n.run['earlier_closes'][0]['rules']['committed'])

    def test_a_rules_commit_that_went_through_before_the_close_died_counts_as_committed(self):
        d = self.parked({'A': {'pickup': [{'text': 'PARKED: x', 'commit': False}, {'text': 'DONE: a', 'commit': True}]}})
        r = night.load(d / 'run.json')
        r.update(phase='closing', rules_dirty_before=[], rules_changed=['docs/plans/AGENT.md'],
                 rules_main_before='an-older-main')                         # main has moved since: the commit happened
        night.save(d / 'run.json', r)
        self.salvage(d, 'A', '--no-push')
        self.assertNotIn('restore-main docs/plans/AGENT.md', calls(d))
        n = run_until(d)
        self.assertTrue(n.run['earlier_closes'][0]['rules']['committed'])

    def test_a_moved_main_with_a_rule_file_still_dirty_is_not_a_committed_rules_change(self):
        d = self.parked({'A': {'pickup': [{'text': 'PARKED: x', 'commit': False}, {'text': 'DONE: a', 'commit': True}]}})
        r = night.load(d / 'run.json')
        r.update(phase='closing', rules_dirty_before=[], rules_changed=['docs/plans/AGENT.md'],
                 rules_main_before='an-older-main')
        night.save(d / 'run.json', r)
        night.Night(d).env.state(lambda s: s.update(main_dirty=['docs/plans/AGENT.md', 'frontend/src/stray.tsx']))
        out = self.salvage(d, 'A', '--no-push')
        self.assertIn('restore-main docs/plans/AGENT.md', calls(d))
        self.assertIn('still has uncommitted changes in frontend/src/stray.tsx', out)
        n = run_until(d)
        self.assertFalse(n.run['earlier_closes'][0]['rules']['committed'])

    def test_a_salvage_on_an_open_run_says_no_push_only_applies_to_a_closing_run(self):
        d = self.parked({'A': {'pickup': [{'text': 'PARKED: x', 'commit': False}, {'text': 'DONE: a', 'commit': True}]}})
        r = night.load(d / 'run.json')
        r['phase'] = 'running'
        r.pop('close', None)
        night.save(d / 'run.json', r)
        out = self.salvage(d, 'A', '--no-push')
        self.assertIn('--no-push only applies to a closing run', out)
        self.assertIn('finish --no-push', out)

    def test_a_docs_writer_or_item_step_still_running_blocks_the_salvage_too(self):
        for holder in ('docs_job', 'item'):
            d = self.parked({'A': {'pickup': [{'text': 'PARKED: x', 'commit': False}]}})
            proc = subprocess.Popen(['python3', '-c', 'import time; time.sleep(30)', 'x.spec.json'])
            self.addCleanup(proc.wait)
            self.addCleanup(proc.kill)
            r = night.load(d / 'run.json')
            run = {'step': 'docs', 'pid': proc.pid, 'boot': night.boot_id(), 'spec': 'x.spec.json'}
            if holder == 'docs_job':
                r['docs_job'] = {'id': '_docs', 'running': run}
            else:
                night.save(d / 'items' / 'A' / 'item.json', dict(night.load(d / 'items' / 'A' / 'item.json'), running=run))
            night.save(d / 'run.json', r)
            with self.assertRaises(SystemExit) as e:
                self.salvage(d, 'A')
            self.assertIn('is still running', str(e.exception), holder)

    def test_a_close_step_still_running_blocks_the_salvage(self):
        d = self.parked({'A': {'pickup': [{'text': 'PARKED: x', 'commit': False}]}})
        proc = subprocess.Popen(['python3', '-c', 'import time; time.sleep(30)', 'full.spec.json'])
        self.addCleanup(proc.wait)
        self.addCleanup(proc.kill)
        r = night.load(d / 'run.json')
        r['close'] = {'running': {'step': 'full', 'pid': proc.pid, 'boot': night.boot_id(), 'spec': 'full.spec.json'}}
        night.save(d / 'run.json', r)
        with self.assertRaises(SystemExit) as e:
            self.salvage(d, 'A')
        self.assertIn('step of run r1 is still running', str(e.exception))

    def test_a_finish_no_push_is_never_turned_into_a_push_by_a_plain_salvage(self):
        d = self.parked({'A': {'pickup': [{'text': 'PARKED: x', 'commit': False}, {'text': 'DONE: a', 'commit': True}]}})
        night.save(d / 'FINISH', {'no_push': True})
        self.salvage(d, 'A')
        self.assertTrue(night.load(d / 'FINISH')['no_push'])

    def test_a_run_stopped_during_its_close_gets_a_fresh_full_run_for_the_salvage(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}, {'id': 'B', 'keep': True}], {
            'B': {'pickup': [{'text': 'PARKED: x', 'commit': False}, {'text': 'DONE: b', 'commit': True}]}}, lanes=2)
        n = run_until(d)
        self.assertEqual(steps(d, '_close').count('full'), 1)
        r = night.load(d / 'run.json')
        r['phase'] = 'closing'                              # stopped after `full` and `walk`, before the close ended
        r.pop('closed_at')
        night.save(d / 'run.json', r)
        self.salvage(d, 'B', '--no-push')
        n = run_until(d)
        close = steps(d, '_close')
        self.assertEqual((close.count('full'), close.count('closecommit')), (2, 2))     # not the stale green run
        self.assertEqual((n.items['B']['state'], n.run['phase']), ('landed', 'closed'))
        self.assertEqual(len(n.run['earlier_closes']), 1)
        self.assertIn('2 in all', (d / 'items' / '_close' / 'commit-message.txt').read_text())
        self.assertIn('1 item(s) landed in this close', (d / 'items' / '_close' / 'commit-message.txt').read_text())

    def test_a_parked_fixer_goes_back_to_the_fixer_then_the_narrow_rereview(self):
        cr = [{'text': 'Verdict: CHANGES REQUESTED\n| 1 | Important |'}]
        d = self.parked({'A': {'review': cr, 'fixer': [{'text': 'PARKED: nope', 'commit': False},
                                                       {'text': 'DONE: abc', 'commit': True}]}})
        self.salvage(d, 'A', '--no-push')
        n = run_until(d)
        self.assertEqual(steps(d, 'A'), ['pickup', 'mustfail', 'review', 'fixer', 'fixer', 'rereview', 'squash', 'land'])
        self.assertEqual((n.items['A']['state'], n.items['A']['fixes']), ('landed', 1))
        self.assertIn('Apply every Critical and Important finding', (d / 'items' / 'A' / 'fixer.prompt.md').read_text())
        self.assertIn('An earlier worker already worked on this item', (d / 'items' / 'A' / 'fixer.prompt.md').read_text())
        # the re-review covers the commit the lane had before the first fixer, not just the second fixer's
        self.assertIn('a-pickup-1', (d / 'items' / 'A' / 'rereview.prompt.md').read_text())

    def test_items_that_cannot_be_salvaged_are_refused_with_the_reason(self):
        d = make([{'id': i} for i in 'ABCDEFGHIJK'])
        n = night.Night(d)
        n.env.state(lambda s: s['lanes'].update({l: {'head': 'x', 'dirty': False} for l in 'abdefghijk'}))
        picked = ['x: pickup started (try 1)']

        def park(i, reason, log=picked, lane=True, **extra):
            n.items[i].update(state='parked', reason=reason, log=log, tries={}, lane=i.lower() if lane else None,
                              lane_dir=str(d / 'fake-lanes' / i.lower()), **extra)
        park('A', 'pickup worker PARKED: allow writing x, a rebase conflict note')
        park('B', 'not started: the run was finishing', lane=False)
        park('C', 'pickup worker PARKED: x')                                       # lane c is not in the state: gone
        park('D', 'the product review says RETHINK: a direction for the owner')
        n.items['E'].update(state='landed')
        park('F', 'findings still open after 2 fix rounds (last review: x)')
        park('G', 'landing was interrupted; branch lane/g is kept', log=['x: land started (try 1)'])
        park('H', 'could not prepare land: x')
        park('I', 'depends on A, which was parked', lane=False)
        park('J', 'stopped mid-build when the run was finishing (3 of 10 tasks ticked)', log=['x: build started (try 1)'])
        park('K', 'no Verdict line (None)', log=['x: review started (try 1)', 'x: review started (try 2)'])
        ok, refused = n.plan_salvage(list('ABCDEFGHIJK') + ['Z'])
        self.assertEqual([(it['id'], step) for it, step in ok], [('A', 'pickup'), ('J', 'build'), ('K', 'review')])
        why = dict(refused)
        self.assertIn('never started', why['B'])
        self.assertIn('lane is gone', why['C'])
        self.assertIn('direction from the owner', why['D'])
        self.assertEqual(why['E'], 'it is landed, not parked')
        self.assertIn('did not close the review findings', why['F'])
        self.assertIn('scripts/lane.sh land g', why['G'])
        self.assertIn('stopped at land', why['H'])
        self.assertIn('never started', why['I'])
        self.assertEqual(why['Z'], 'no such item in this run')

    def test_the_command_lists_refusals_and_needs_something_to_salvage(self):
        d = self.parked({'A': {'pickup': [{'text': 'PARKED: x', 'commit': False}]}})
        n = night.Night(d)
        n.env.state(lambda s: s['lanes'].pop('a'))                    # its lane was removed since
        with self.assertRaises(SystemExit) as e:
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                self.salvage(d, 'A')
        self.assertIn('nothing to salvage', str(e.exception))
        with self.assertRaises(SystemExit) as e:
            self.salvage(d)
        self.assertIn('name the parked items', str(e.exception))

    def test_all_takes_every_parked_item_and_lists_the_ones_it_cannot(self):
        d = make([{'id': 'A', 'keep': True}, {'id': 'B', 'keep': True}],
                 {'A': {'pickup': [{'text': 'PARKED: x', 'commit': False}, {'text': 'DONE: a', 'commit': True}]},
                  'B': {'pickup': [{'text': 'PARKED: y', 'commit': False}]}}, lanes=2)
        run_until(d)
        night.Night(d).env.state(lambda s: s['lanes'].pop('b'))
        out = self.salvage(d, '--all', '--no-push')
        self.assertIn('salvage A: back to pickup', out)
        self.assertIn('NOT salvaged: B: its lane is gone', out)
        n = run_until(d)
        self.assertEqual((n.items['A']['state'], n.items['B']['state']), ('landed', 'parked'))

    def test_a_running_loop_blocks_the_salvage(self):
        d = self.parked({'A': {'pickup': [{'text': 'PARKED: x', 'commit': False}]}})
        with open(d / 'loop.lock', 'a') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            with self.assertRaises(SystemExit) as e:
                self.salvage(d, 'A')
        self.assertIn('the loop of run r1 is running', str(e.exception))

    def test_a_salvage_close_handles_only_new_rule_candidates_and_walks_only_new_items(self):
        d = make([{'id': 'A', 'keep': True}, {'id': 'B', 'keep': True}], {
            'A': {'review': [{'text': 'Verdict: APPROVE\nRule candidates:\n- Important: old rule — e.g. a.tsx:1\n'}]},
            'B': {'pickup': [{'text': 'PARKED: x', 'commit': False}, {'text': 'DONE: b', 'commit': True}]}}, lanes=2)
        run_until(d)
        self.assertEqual(steps(d, '_close').count('rules'), 1)
        self.salvage(d, 'B', '--no-push')
        run_until(d)
        close = steps(d, '_close')
        self.assertEqual(close.count('rules'), 1)                       # the old candidate is not run twice
        self.assertEqual(close.count('walk'), 2)                        # once per close ...
        walk = (d / 'items' / '_close' / 'walk.prompt.md').read_text()      # the prompt file of the latest walk
        self.assertIn('- B:', walk)
        self.assertNotIn('- A:', walk)                                  # the second walk is B alone


def record_step(root, run, item, seq, step, seconds, ended=None, **result):
    """A finished step as the script records it: a spec file (launch time = its mtime) and a result file."""
    folder = Path(root) / run / 'items' / item
    folder.mkdir(parents=True, exist_ok=True)
    ended = ended or time.time()
    spec = folder / f'{seq:02d}-{step}.spec.json'
    spec.write_text('{}')
    os.utime(spec, (ended - seconds, ended - seconds))
    (folder / f'{seq:02d}-{step}.result.json').write_text(json.dumps({'rc': 0, 'ended': ended, **result}))


class FakeTTY(io.StringIO):
    def isatty(self):
        return True


class HoldBack(unittest.TestCase):
    """Items planned to change the same code file are held back, and a Sonnet item is held on the files its planner's
    brief names. 2026-11-14: a Sonnet item had no planned files, so it was never held, and two Workflow items that both
    changed ScenarioSuiteEditView.tsx failed their tests after the second rebased onto the first. Everything else
    runs side by side (an import-only rule was tried and dropped: it serialised a one-theme queue)."""

    EDIT, STORE = ('frontend/src/features/scenarios/components/ScenarioSuiteEditView.tsx', 'frontend/src/lib/store.ts')

    def concurrent(self, d):
        seen = []
        run_until(d, lambda n: seen.append({i['id'] for i in n.active() if i.get('running')
                                            and i['running']['step'] in ('build', 'pickup')}) and False or
                  all(i['state'] == 'landed' for i in n.items.values()))
        return seen

    def test_brief_names_resolve_to_files(self):
        files = [self.EDIT, self.STORE, 'frontend/src/a/index.ts', 'frontend/src/b/index.ts', 'frontend/src/c/index.ts',
                 'frontend/src/d/index.ts', 'docs/x.md']
        text = ('Change `lib/store.ts` (2385 lines) and ScenarioSuiteEditView.tsx; new file NewThing.tsx; index.ts is '
                'everywhere; docs/x.md')
        self.assertEqual(night.resolve_touches(text, files), sorted([self.EDIT, self.STORE]))

    def test_brief_names_with_the_at_alias_resolve(self):
        files = [self.EDIT, self.STORE, 'frontend/src/other/store.ts']
        self.assertEqual(night.resolve_touches('Import from `@/lib/store.ts` only', files), [self.STORE])

    def test_items_changing_the_same_file_never_build_at_once_and_unrelated_ones_do(self):
        d = make([{'id': 'A', 'touches': self.EDIT}, {'id': 'B', 'touches': f'{self.EDIT}, {self.STORE}'},
                  {'id': 'C', 'touches': 'frontend/src/features/folders/FolderRow.tsx'}],
                 {'A': {'build': [{'sleep': 0.6, 'commit': True}]}, 'C': {'build': [{'sleep': 0.6, 'commit': True}]}})
        seen = self.concurrent(d)
        self.assertFalse(any({'A', 'B'} <= s for s in seen))
        self.assertTrue(any({'A', 'C'} <= s for s in seen))           # unrelated: side by side
        self.assertIn(f'waits for A: both change {self.EDIT}', (d / 'events.log').read_text())

    def test_a_file_that_one_imports_from_the_other_holds_nothing(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/features/scenarios/components/EndpointPicker.tsx'},
                  {'id': 'B', 'touches': self.EDIT}],
                 {'A': {'build': [{'sleep': 0.6, 'commit': True}]}, 'B': {'build': [{'sleep': 0.6, 'commit': True}]}})
        self.assertTrue(any({'A', 'B'} <= s for s in self.concurrent(d)))

    def test_a_sonnet_item_gets_planned_files_from_its_brief_and_is_held_like_any_other(self):
        brief = 'FIT: sonnet\n8 code files\nChange `lib/store.ts` and ScenarioSuiteEditView.tsx.\n'
        d = make([{'id': 'A', 'touches': self.EDIT}, {'id': 'B'}],
                 {'A': {'build': [{'sleep': 0.8, 'commit': True}]}, 'B': {'plan': [{'text': brief}],
                                                                           'pickup': [{'sleep': 0.4, 'text': 'DONE: b', 'commit': True}]}})
        night.save(d / 'fake-files.json', [self.EDIT, self.STORE])
        seen = self.concurrent(d)
        self.assertFalse(any({'A', 'B'} <= s for s in seen))
        self.assertIn('waits for A', (d / 'events.log').read_text())
        n = night.Night(d)
        self.assertEqual(sorted(n.items['B']['touches']), sorted([self.EDIT, self.STORE]))

    def test_keep_items_have_no_planned_files_and_are_not_held(self):
        d = make([{'id': 'A', 'touches': self.EDIT}, {'id': 'B', 'keep': True}],
                 {'A': {'build': [{'sleep': 0.6, 'commit': True}]}, 'B': {'pickup': [{'sleep': 0.6, 'text': 'DONE: b', 'commit': True}]}})
        self.assertTrue(any({'A', 'B'} <= s for s in self.concurrent(d)))

    def test_an_item_already_building_is_not_held_again_on_a_retry(self):
        d = make([{'id': 'A', 'touches': self.EDIT}, {'id': 'B', 'touches': self.EDIT}],
                 {'A': {'build': [{'sleep': 0.3, 'commit': True}]}})
        n = run_until(d, lambda n: n.items['A'].get('begun'))
        self.assertTrue(n.items['A']['begun'])
        self.assertFalse(n.overlaps(n.items['A']))                    # nothing can hold the one that began first
        self.assertTrue(n.overlaps(n.items['B']) or n.items['B'].get('begun'))
        run_until(d)


class RedRebase(unittest.TestCase):
    """A red rebase whose only failures are a few Vitest files gets one isolated re-run of just those files before
    parking. verify.sh's land log keeps only the last 60 lines of Vitest's output (for a Testing Library failure a DOM
    dump, no FAIL line), so the failing files come from the full log it names."""

    FILE = 'src/features/scenarios/components/ScenarioSuiteEditView.test.tsx'
    LAND = ('lane a: main moved since the lane started; rebasing\nverify: eslint ... ok\nverify: tsc (frontend) ... ok\n'
            'verify: vitest (related) ... FAILED\n'
            '----- vitest (related) (last 60 lines; full log: {full}) -----\n'
            '            <label class="flex items-center gap-2">Thread count</label>\n'
            '              <input id="suite-delay-ms" type="number" value="1" />\n'
            ' Test Files  1 failed | 110 passed (111)\n      Tests  1 failed | 2959 passed (2960)\n-----\n'
            'verify: FAILED \u2014 {names}\nlane: checks failed on the rebased lane a (log above); lane/a is rebased but '
            'not landed\n')
    FULL = ('{fails}Error: expect(element).toHaveValue(POST /users)\n{extra}'
            ' Test Files  {n} failed | 110 passed (111)\n      Tests  {n} failed | 2959 passed (2960)\n')

    def full_log(self, files=(FILE,), n=None, extra=''):
        f = tempfile.NamedTemporaryFile('w', suffix='-vitest--related-.log', delete=False)
        self.addCleanup(os.unlink, f.name)
        f.write(self.FULL.format(fails=''.join(f' FAIL   shared  {x} > edit view > rapid back-to-back selections\n'
                                              for x in files), n=len(files) if n is None else n, extra=extra))
        f.close()
        return f.name

    def land(self, full, names='vitest (related)'):
        return self.LAND.format(full=full, names=names)

    def red(self, full=None, names='vitest (related)'):
        return {'rc': 1, 'text': self.land(full or self.full_log(), names)}

    def test_failing_files_come_from_the_full_log_the_land_log_names(self):
        land = self.land(self.full_log())
        self.assertNotIn('FAIL ', land)                                     # the 60-line tail has no FAIL line
        self.assertEqual(night.failing_test_files(land), [self.FILE])
        two = self.full_log(files=(self.FILE, 'src/a/B.test.ts'))
        self.assertEqual(night.failing_test_files(self.land(two)), ['src/a/B.test.ts', self.FILE])

    def test_no_files_when_vitest_was_not_the_only_red_check_or_the_log_is_missing(self):
        full = self.full_log()
        self.assertEqual(night.failing_test_files(self.land(full, names='tsc (frontend) vitest (related)')), [])
        self.assertEqual(night.failing_test_files(self.land(full, names='phpunit')), [])
        self.assertEqual(night.failing_test_files(self.land('/no/such/vitest--related-.log')), [])
        self.assertEqual(night.failing_test_files(self.land(full).replace('full log:', 'log:')), [])

    def test_a_count_that_differs_from_the_files_found_is_no_flake(self):
        one_visible = self.full_log(files=(self.FILE,), n=2)                # Vitest says 2 files failed, one FAIL line
        self.assertEqual(night.failing_test_files(self.land(one_visible)), [])

    def test_unhandled_errors_are_no_flake(self):
        full = self.full_log(extra='Vitest caught 1 unhandled error during the test run.\n')
        self.assertEqual(night.failing_test_files(self.land(full)), [])

    def test_a_flaky_file_passes_alone_and_the_item_lands(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}], {'A': {'land': [self.red(), {'rc': 0, 'text': 'LANDED'}]}})
        n = run_until(d)
        self.assertEqual(steps(d, 'A')[-3:], ['land', 'rerun', 'land'])
        self.assertEqual(n.items['A']['state'], 'landed')
        self.assertEqual(n.items['A']['rerun_files'], [self.FILE])

    def test_the_rerun_is_isolated_on_one_worker(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}], {'A': {'land': [self.red()]}})
        n = run_until(d, lambda n: n.items['A'].get('next') == 'rerun')
        n.items['A']['lane'] = 'a'
        cmd = n.spec(n.items['A'], 'rerun')['cmd']
        self.assertEqual(cmd[:5], ['scripts/lane.sh', 'run', 'a', 'fe', 'env'])
        self.assertEqual(cmd[5:], ['VITEST_ISOLATE=1', 'npx', 'vitest', 'run', '--maxWorkers=1', self.FILE])
        run_until(d)

    def test_a_file_that_fails_alone_too_is_a_real_break_and_parks(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'land': [self.red()], 'rerun': [{'rc': 1, 'text': 'AssertionError'}]}})
        n = run_until(d)
        self.assertEqual(steps(d, 'A')[-2:], ['land', 'rerun'])
        self.assertEqual(n.items['A']['state'], 'parked')
        self.assertIn('failed again when run alone', n.items['A']['reason'])
        self.assertTrue(n.items['A']['reason'].startswith('its checks failed after rebasing'))     # salvage still refuses it

    def test_other_red_checks_park_without_a_rerun(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}], {'A': {'land': [self.red(names='tsc (frontend) vitest (related)')]}})
        n = run_until(d)
        self.assertEqual(n.items['A']['state'], 'parked')
        self.assertNotIn('rerun', steps(d, 'A'))

    def test_many_failing_files_are_no_flake(self):
        files = tuple(f'src/x/F{i}.test.ts' for i in range(night.RERUN_MAX_FILES + 1))
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}], {'A': {'land': [self.red(self.full_log(files=files))]}})
        n = run_until(d)
        self.assertEqual(n.items['A']['state'], 'parked')
        self.assertNotIn('rerun', steps(d, 'A'))


class FinishGrace(unittest.TestCase):
    """`finish` gives work in flight a time limit; past it the long work steps are stopped and parked for salvage."""

    def finish(self, d, minutes_ago=60, grace_min=10, **extra):
        night.save(d / 'FINISH', {'no_push': False, 'at': time.time() - minutes_ago * 60, 'grace_min': grace_min, **extra})

    def test_default_limit_comes_from_the_recorded_step_times(self):
        self.assertEqual(night.default_grace_s({}), 1500)                       # 1.5 x the 1000 s pickup median
        self.assertEqual(night.default_grace_s({'pickup': 100, 'fixer': 100, 'fix': 100}), 1200)   # at least 20 minutes
        self.assertEqual(night.default_grace_s({'pickup': 9000}), 2700)                            # at most 45 minutes

    def test_a_worker_still_running_past_the_deadline_is_stopped_and_parked_for_salvage(self):
        d = make([{'id': 'A', 'keep': True}], {'A': {'pickup': [{'sleep': 30, 'text': 'DONE: a', 'commit': True}]}})
        run_until(d, lambda n: (n.items['A'].get('running') or {}).get('step') == 'pickup')
        self.finish(d)
        n = run_until(d)
        a = n.items['A']
        self.assertEqual(a['state'], 'parked')
        self.assertIn('finish time limit (10 minutes after finish at', a['reason'])
        self.assertIn('ran out while pickup was running', a['reason'])
        self.assertIn('scripts/night.py salvage A', a['reason'])
        self.assertEqual(n.stopped_step(a), 'pickup')
        self.assertEqual(n.salvage_refusal(a)[0], None)                           # salvage accepts it
        self.assertNotIn('lane-rm a', calls(d))                                    # the lane and its work are kept
        self.assertEqual(night.park_group(a['reason']), 'Cut off when its finish time limit ran out')
        self.assertIn('finish time limit: 10 minutes', ' '.join(n.run['notes']))
        self.assertIn('stopped and parked with their work kept: A', (d / 'REPORT.md').read_text())

    def test_before_the_deadline_nothing_is_cut(self):
        d = make([{'id': 'A', 'keep': True}], {'A': {'pickup': [{'sleep': 1, 'text': 'DONE: a', 'commit': True}]}})
        run_until(d, lambda n: (n.items['A'].get('running') or {}).get('step') == 'pickup')
        self.finish(d, minutes_ago=1, grace_min=30)
        n = run_until(d)
        self.assertEqual(n.items['A']['state'], 'landed')

    def test_limit_zero_means_no_limit(self):
        d = make([{'id': 'A', 'keep': True}], {'A': {'pickup': [{'sleep': 1, 'text': 'DONE: a', 'commit': True}]}})
        run_until(d, lambda n: (n.items['A'].get('running') or {}).get('step') == 'pickup')
        self.finish(d, minutes_ago=600, grace_min=0)
        self.assertIsNone(night.Night(d).grace_info())
        self.assertEqual(run_until(d).items['A']['state'], 'landed')

    def test_a_review_in_flight_is_never_cut(self):
        d = make([{'id': 'A', 'keep': True}], {'A': {'review': [{'sleep': 1.5, 'text': 'Verdict: APPROVE'}]}})
        run_until(d, lambda n: (n.items['A'].get('running') or {}).get('step') == 'review')
        self.finish(d)
        self.assertEqual(run_until(d).items['A']['state'], 'landed')

    def test_a_fix_that_would_start_after_the_deadline_is_parked_instead(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'review': [{'sleep': 1.2, 'text': 'Verdict: CHANGES REQUESTED\n| 1 | Important |'}]}})
        run_until(d, lambda n: (n.items['A'].get('running') or {}).get('step') == 'review')
        self.finish(d)
        n = run_until(d)
        a = n.items['A']
        self.assertEqual(a['state'], 'parked')
        self.assertIn('ran out before fix could start', a['reason'])
        self.assertNotIn('fix', steps(d, 'A'))
        self.assertEqual(n.stopped_step(a), 'fix')
        self.assertEqual(n.salvage_refusal(a), (None, 'fix'))

    def test_a_free_step_whose_runner_is_checking_its_commit_is_left_to_end(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}], {'A': {'build': [{'sleep': 1.5, 'commit': True}]}})
        n = run_until(d, lambda n: (n.items['A'].get('running') or {}).get('step') == 'build')
        n.env.state(lambda s: s['lanes']['a'].update(phase='verify'))
        self.finish(d)
        self.assertEqual(run_until(d).items['A']['state'], 'landed')

    def test_a_killed_claude_step_has_no_cost_and_the_report_says_so(self):
        d = make([{'id': 'A', 'keep': True}], {'A': {'pickup': [{'sleep': 30, 'text': 'DONE: a', 'commit': True}]}})
        run_until(d, lambda n: (n.items['A'].get('running') or {}).get('step') == 'pickup')
        self.finish(d)
        n = run_until(d)
        self.assertEqual(n.items['A']['cost_unknown'], 1)
        self.assertNotIn('Sonnet worker', n.run.get('spend', {}))
        self.assertIn('cost of 1 stopped Claude run not counted', ' '.join(n.run['notes']))
        self.assertIn('cost of 1 stopped Claude run not counted', (d / 'REPORT.md').read_text())

    def test_the_views_show_the_deadline_and_what_happened(self):
        d = make([{'id': 'A', 'keep': True}], {'A': {'pickup': [{'sleep': 30, 'text': 'DONE: a', 'commit': True}]}})
        n = run_until(d, lambda n: (n.items['A'].get('running') or {}).get('step') == 'pickup')
        self.finish(d, minutes_ago=1, grace_min=10)
        snap = night.Night(d).snapshot()
        self.assertEqual((snap['grace']['minutes'], snap['grace']['expired']), (10, False))
        lines = '\n'.join(night.render_status(snap, night.Style(False), 160))
        self.assertIn('TIME LIMIT', lines)
        self.assertIn('10 min after finish at', lines)
        self.assertIn('stops at ~', lines)
        self.assertIn('work in flight stops ~', night.render_status(snap, night.Style(False), 160, compact=True)[0])
        self.finish(d, minutes_ago=60, grace_min=10)
        snap = night.Night(d).snapshot()
        self.assertTrue(snap['grace']['expired'])
        self.assertIn('passed at', '\n'.join(night.render_status(snap, night.Style(False), 160)))
        run_until(d)

    def test_no_view_without_a_finish(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}])
        self.assertIsNone(night.Night(d).snapshot()['grace'])

    def test_the_limit_is_decided_once_and_a_new_finish_starts_a_new_one(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}])
        self.finish(d, minutes_ago=0, grace_min=None)
        n = night.Night(d)
        g = n.grace_info(persist=True)
        self.assertEqual((g['minutes'], g['source'].startswith('default')), (25, True))
        self.assertEqual(n.grace_info()['deadline'], g['deadline'])
        self.finish(d, minutes_ago=0, grace_min=5)
        self.assertEqual(night.Night(d).grace_info()['minutes'], 5)

    def test_finish_option_env_and_salvage_keep_the_limit(self):
        ns = lambda g: type('A', (), {'grace': g})()
        self.assertEqual(night.grace_minutes(ns(15)), 15)
        self.assertEqual(night.grace_minutes(ns(0)), 0)
        self.assertIsNone(night.grace_minutes(ns(None)))
        with mock.patch.dict(os.environ, {'NIGHT_FINISH_GRACE_MIN': '40'}):
            self.assertEqual(night.grace_minutes(ns(None)), 40)
            self.assertEqual(night.grace_minutes(ns(5)), 5)                      # the option wins
        with mock.patch.dict(os.environ, {'NIGHT_FINISH_GRACE_MIN': 'soon'}), self.assertRaises(SystemExit):
            night.grace_minutes(ns(None))
        d = make([{'id': 'A', 'keep': True}], {'A': {'pickup': [{'text': 'PARKED: x', 'commit': False}]}})
        run_until(d)
        self.finish(d, grace_min=17)
        os.environ['NIGHT_DIR'] = str(d.parent)
        try:
            with mock.patch.object(night, 'spawn_loop'), contextlib.redirect_stdout(io.StringIO()):
                night.main(['salvage', '--run', d.name, '--no-wait', 'A', '--no-push'])
        finally:
            del os.environ['NIGHT_DIR']
        self.assertEqual(night.load(d / 'FINISH')['grace_min'], 17)


class Views(unittest.TestCase):
    """The terminal views: estimates, the status snapshot, the report summary, colour, watch and finish."""

    def setUp(self):
        self.env = mock.patch.dict(os.environ, {'COLUMNS': '100'})
        self.env.start()
        self.addCleanup(self.env.stop)

    def active(self, d, **changes):
        """The run `d` with item A mid-build, as the loop would leave it (nothing saved)."""
        n = night.Night(d)
        n.items['A'].update(state='active', lane='a', lane_dir=str(d / 'lane-a'), ordinal=0, model='opencode/beam-free',
                            next=None, log=['02:40 A: lane a cut; next: build', '02:41 A: build started (try 1)'],
                            running={'step': 'build', 'started': time.time() - 300, 'pid': 1, 'boot': 'x', 'spec': 's',
                                     'result': 'r'}, **changes)
        n.env.state(lambda s: s['lanes'].setdefault('a', {}).update(ticks=[4, 7]))
        return n

    # -- estimates
    def test_typical_step_durations_are_medians_of_the_recorded_steps(self):
        root = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, root, True)
        for i, secs in enumerate((60, 120, 600)):
            record_step(root, 'r0', f'I{i}', 1, 'review', secs)
        record_step(root, 'r0', 'I0', 2, 'build', 9999)                 # one sample only: not enough
        record_step(root, 'r0', 'I0', 3, 'land', 5000, limit=True)       # hit the usage limit: says nothing
        record_step(root, 'r0', 'I1', 3, 'land', 30, started=time.time() - 40)   # `started`, when recorded, wins
        record_step(root, 'r0', 'I2', 3, 'land', 50)
        med = night.step_medians(root)
        self.assertEqual(med['review'], 120)
        self.assertEqual(med['build'], night.DEFAULT_STEP_S['build'])
        self.assertAlmostEqual(med['land'], 45, delta=2)                 # median of 40 and 50

    def test_without_any_history_the_built_in_defaults_apply(self):
        root = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, root, True)
        self.assertEqual(night.step_medians(root), night.DEFAULT_STEP_S)
        self.assertEqual(night.step_medians(root / 'missing'), night.DEFAULT_STEP_S)

    def test_the_step_position_counts_the_steps_taken_and_the_ones_still_expected(self):
        log = lambda *steps: [f'02:4{i} A: {s} started (try 1)' for i, s in enumerate(steps)]
        free = {'id': 'A', 'log': log('build'), 'running': {'step': 'build'}}
        self.assertEqual(night.item_position(free)[:3], ('build', 1, 6))      # + mustfail freereview review squash land
        planned = {'id': 'A', 'log': log('plan', 'build', 'build'), 'running': {'step': 'build'}}
        self.assertEqual(night.item_position(planned)[:3], ('build', 2, 7))   # a retry counts once; the plan counted
        worker = {'id': 'A', 'keep': True, 'log': log('pickup'), 'running': {'step': 'pickup'}}
        self.assertEqual(night.item_position(worker)[:3], ('pickup', 1, 5))
        fixing = {'id': 'A', 'log': log('build', 'mustfail', 'freereview', 'prefix', 'review', 'fix'),
                  'running': {'step': 'fix'}}
        self.assertEqual(night.item_position(fixing)[:3], ('fix', 6, 9))      # + rereview squash land
        waiting = {'id': 'A', 'log': log('build', 'mustfail'), 'running': None, 'next': 'freereview'}
        self.assertEqual(night.item_position(waiting)[:3], ('freereview', 3, 6))
        self.assertIsNone(night.item_position({'id': 'A', 'log': [], 'running': None, 'next': None}))

    def test_a_running_step_has_its_typical_time_less_what_has_passed(self):
        med = {'review': 600, 'build': 1800}
        it = {'running': {'step': 'review', 'started': 1000}}
        self.assertEqual(night.step_left(it, med, 1250), 350)
        self.assertEqual(night.step_left(it, med, 5000), 150)              # over its time: a quarter of it
        build = {'running': {'step': 'build', 'started': 0}}
        self.assertEqual(night.step_left(build, med, 400, (2, 8)), 1200)   # 200 s per task, 6 tasks left
        self.assertEqual(night.step_left({'running': None, 'next': 'review'}, med, 0), 600)

    def test_the_run_ends_when_the_last_item_does_across_the_lanes(self):
        self.assertEqual(night.spread_over_lanes([100, 300], [200, 200, 200], 2), 500)
        self.assertEqual(night.spread_over_lanes([], [], 4), 0)
        self.assertEqual(night.spread_over_lanes([50], [100, 100, 100], 1), 350)

    # -- snapshot and status
    def test_the_snapshot_says_where_every_item_is_and_when_it_will_be_done(self):
        d = make([{'id': 'A'}, {'id': 'B'}, {'id': 'C', 'after': ['A']}], lanes=2)
        n = self.active(d)
        n.run.update(spend={'Opus review': 6.0, 'planner': 4.0}, peak={'min_avail_mb': 5500, 'max_lanes': 2})
        n.items['C'].update(state='landed')
        t = time.time()
        snap = n.snapshot(medians=dict(night.DEFAULT_STEP_S, build=1800), openrouter=412, t=t)
        self.assertEqual(snap['counts'], {'shipped': 1, 'in_progress': 1, 'queued': 1, 'parked': 0})
        row = snap['items'][0]
        self.assertEqual((row['id'], row['step'], row['x'], row['y']), ('A', 'build', 1, 6))
        self.assertIn('beam-free, 4/7 tasks', row['note'])
        self.assertAlmostEqual(row['eta_s'], 300 / 4 * 3, delta=2)                  # the pace of the ticked tasks
        self.assertGreater(snap['eta']['done_by'], t + row['eta_s'])                 # plus the queued item B
        self.assertEqual(snap['spend']['per_shipped'], 10.0)
        self.assertEqual((snap['openrouter'], snap['machine']['mem_low_mb']), (412, 5500))
        json.dumps(snap)                                                             # --json prints it

    def test_status_text_shows_the_layout_and_labels_estimates(self):
        d = make([{'id': 'A'}, {'id': 'B'}])
        n = self.active(d)
        (d / 'events.log').write_text('02:41 A: build started (try 1)\n')
        n.run['pause_until'] = time.time() + 19 * 60
        n.run['pauses'] = [{'from': time.time() - 60, 'until': n.run['pause_until'], 'by': 'A review'}]
        text = '\n'.join(night.render_status(n.snapshot(openrouter=412), night.Style(False), 100))
        for want in ('Night run r1 · running', '1 of 4 lanes', 'Shipped 0   In progress 1   Queued 1   Parked 0',
                     'Done by ~', 'IN PROGRESS', 'STEP ETA', 'build 1/6', 'USAGE LIMIT  paused until',
                     '(19 min left)', 'free builders keep going', 'MACHINE', 'SPEND', 'Claude $0.00',
                     'OPENROUTER   412 of 900 requests today', 'LAST EVENTS'):
            self.assertIn(want, text)
        self.assertNotIn('\x1b', text)

    def test_status_lines_fit_a_narrow_terminal_without_wrapping(self):
        d = make([{'id': 'UX-an-item-with-a-very-long-name-that-goes-on-and-on-and-on'}])
        n = night.Night(d)
        it = n.items['UX-an-item-with-a-very-long-name-that-goes-on-and-on-and-on']
        it.update(state='active', lane='l', lane_dir='x', ordinal=0, model='openrouter/nvidia/nemotron-3.5-super-vl:free',
                  next=None, log=['02:41 x: build started (try 1)'], running={'step': 'build', 'started': time.time()})
        n.run['spend'] = {'Opus review': 6.1, 'planner': 4.3, 'Sonnet worker': 3.0, 'docs writer': 1.1}
        for width in (40, 60, 80, 120):
            lines = night.render_status(n.snapshot(openrouter=None), night.Style(False), width)
            self.assertTrue(all(len(l) <= width for l in lines), [l for l in lines if len(l) > width])
        self.assertIn('…', '\n'.join(night.render_status(n.snapshot(openrouter=None), night.Style(False), 60)))

    def test_a_paused_item_waits_for_the_reset_and_gets_no_step_eta(self):
        d = make([{'id': 'A'}])
        n = self.active(d)
        n.items['A'].update(running=None, next='review')
        n.run['pause_until'] = time.time() + 3600
        snap = n.snapshot(openrouter=None)
        self.assertTrue(snap['items'][0]['paused'])
        self.assertIsNone(snap['items'][0]['eta_s'])
        self.assertIn('paused', '\n'.join(night.render_status(snap, night.Style(False), 100)))
        self.assertGreater(snap['eta']['done_by'], time.time() + 3600)              # the pause is part of the estimate

    def test_compact_snapshot_is_one_line(self):
        d = make([{'id': 'A'}])
        line, = night.render_status(self.active(d).snapshot(openrouter=None), night.Style(False), 100, compact=True)
        self.assertIn('in progress 1', line)
        self.assertIn('done by ~', line)

    # -- the report summary
    def closed_run(self, **extra):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}, {'id': 'B'}],
                 {'B': {'plan': [{'rc': 1, 'text': 'x'}] * 3}})
        run_until(d)
        n = night.Night(d)
        n.items['B'].update(state='parked', reason='pickup worker PARKED: allow writing `/home/u/p/lanes/b/x.md`')
        n.run.update(extra)
        n.save()
        return night.Night(d)

    def test_the_terminal_report_has_the_sections_and_the_pauses(self):
        now = time.time()
        n = self.closed_run(pauses=[{'from': now - 7200, 'until': now - 3600, 'by': 'A review'},
                                    {'from': now - 3000, 'until': now - 1200, 'by': None}],
                            run_yourself=['graphify update .   # skipped'])
        n.run['created'], n.run['closed_at'] = now - 7300, now - 100
        text = n.terminal_report(night.Style(False), 100)
        for want in ('Night run r1 · closed', 'Shipped 1', 'Parked 1', 'SHIPPED (1)', 'PARKED (1)',
                     'A Claude worker gave up (1)', 'pickup: allow writing', 'USAGE LIMIT PAUSES',
                     '2 pauses, 1h30m paused in total', 'first hit by A review', 'CHECKS', 'Full check run: green',
                     'RUN THESE YOURSELF', 'graphify update .', 'Full report: ' + str(d_report(n))):
            self.assertIn(want, text)
        self.assertNotIn('/home/u/p', text)                                          # paths are shortened
        self.assertNotIn('\x1b', text)

    def test_the_terminal_report_lists_no_pauses_when_there_were_none(self):
        self.assertIn('USAGE LIMIT PAUSES\n  none', self.closed_run().terminal_report(night.Style(False), 100))

    def test_a_pause_is_recorded_when_it_happens_and_report_md_lists_it(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}, {'id': 'B'}], {'B': {'plan': [{'limit': 3600}, {}]}})
        n = run_until(d, lambda n: n.run.get('pause_until', 0) > time.time() + 3000)
        self.assertEqual(len(n.run['pauses']), 1)
        self.assertEqual(n.run['pauses'][0]['by'], 'B plan')
        n.pause(None, 'A review')                                                    # same pause, only longer
        self.assertEqual(len(n.run['pauses']), 1)
        run_until(d, t=n.run['pause_until'] + 1)
        report = (d / 'REPORT.md').read_text()
        self.assertIn('## Usage-limit pauses', report)
        self.assertIn('paused 1 time(s)', report)
        self.assertIn('first hit by B plan', report)

    def test_pauses_of_an_older_run_come_from_its_event_log(self):
        created = time.mktime((2026, 11, 14, 2, 40, 0, 0, 0, -1))
        events = '\n'.join(['02:41 A: build started (try 1)',
                            '03:59 UX-a: review hit the usage limit; paused until 06:11',
                            '06:12 UX-a: review started (try 2)',
                            '08:08 UX-b: review hit the usage limit; paused until 11:11',
                            '08:08 UX-c: pickup hit the usage limit; paused until 11:11',
                            '23:50 UX-d: review hit the usage limit; paused until 00:20', ''])
        pauses = night.derive_pauses(events, created)
        self.assertEqual([(night.hhmm(p['from']), night.hhmm(p['until']), p['by']) for p in pauses],
                         [('03:59', '06:11', 'UX-a review'), ('08:08', '11:11', 'UX-b review'),
                          ('23:50', '00:20', 'UX-d review')])                        # 08:08 twice is one pause
        self.assertEqual(pauses[2]['until'] - pauses[2]['from'], 30 * 60)           # past midnight
        d = make([{'id': 'A'}])
        (d / 'events.log').write_text(events)
        n = night.Night(d)
        n.run['created'] = created
        self.assertEqual(len(n.pauses()), 3)                                         # no `pauses` in run.json: derived
        self.assertEqual(round(n.paused_seconds(created + 86400) / 60), 132 + 183 + 30)

    def test_eta_text_at_the_minute_boundaries(self):
        self.assertEqual([night.fmt_eta(x) for x in (0, 44, 45, 59, 60, 61, 1080, 3900)],
                         ['<1 min', '<1 min', '<1 min', '<1 min', '~1 min', '~1 min', '~18 min', '~1h05m'])

    def test_finish_with_the_loop_down_restarts_it_exactly_once(self):
        d = make([{'id': 'A'}])
        restarts = []
        def nap(seconds):
            night.Night(d).tick()
            time.sleep(0.02)
        env = {'NIGHT_DIR': str(d.parent), 'NIGHT_RESTART_GRACE': '3600'}
        with mock.patch.dict(os.environ, env), mock.patch.object(night, 'nap', nap), \
                mock.patch.object(night, 'restart_loop', lambda x: restarts.append(x)), \
                contextlib.redirect_stdout(io.StringIO()):
            night.main(['finish', '--run', d.name])
        self.assertEqual(restarts, [d])                                  # follow's own check did not start a second loop
        self.assertEqual(night.load(d / 'run.json')['phase'], 'closed')

    def test_a_loop_that_stays_dead_is_restarted_after_the_grace_period(self):
        d = make([{'id': 'A'}])
        night.save(d / 'FINISH', {'no_push': True})
        restarts = []
        def restart(x):
            restarts.append(x)
        with mock.patch.dict(os.environ, {'NIGHT_RESTART_GRACE': '0'}), mock.patch.object(night, 'nap', lambda s: None), \
                mock.patch.object(night, 'restart_loop', restart):
            with self.assertRaises(SystemExit) as stopped:
                night.follow(d, finishing=True, interval=0, out=io.StringIO())
        self.assertEqual(len(restarts), 3)
        self.assertIn('keeps stopping', str(stopped.exception))

    def test_a_view_that_fails_to_draw_does_not_end_the_wait(self):
        d = make([{'id': 'A'}])
        out = io.StringIO()
        naps = []
        def nap(seconds):
            naps.append(1)
            night.Night(d).tick()
            time.sleep(0.02)
        with mock.patch.object(night, 'nap', nap), mock.patch.object(night, 'render_status', side_effect=ValueError('x')), \
                mock.patch.object(night, 'loop_alive', lambda x: night.load(Path(x) / 'run.json')['phase'] != 'closed'):
            self.assertTrue(night.follow(d, interval=0, out=out))
        self.assertIn('could not draw the view', out.getvalue())
        self.assertEqual(night.load(d / 'run.json')['phase'], 'closed')

    def test_a_pause_in_an_older_run_keeps_the_pauses_its_event_log_shows(self):
        d = make([{'id': 'A'}])
        n = night.Night(d)
        n.run['created'] = time.time() - 86400
        t = time.localtime(time.time() - 7200)
        (d / 'events.log').write_text(f'{t.tm_hour:02d}:{t.tm_min:02d} A: review hit the usage limit; paused until '
                                      f'{(t.tm_hour + 1) % 24:02d}:{t.tm_min:02d}\n')
        n.pause(time.time() + 3600, 'B plan')
        self.assertEqual(len(n.run['pauses']), 2)
        self.assertEqual(n.run['pauses'][0]['by'], 'A review')

    def test_the_run_estimate_uses_the_lanes_the_run_has_really_reached(self):
        d = make([{'id': f'Q{i}'} for i in range(4)], lanes=6)
        n = night.Night(d)
        n.run['peak'] = {'min_avail_mb': 5000, 'max_lanes': 1}
        med = dict(night.DEFAULT_STEP_S)
        one = n.snapshot(medians=med, openrouter=None, t=1000.0)['eta']['done_by']
        n.run['peak'] = {'min_avail_mb': 5000, 'max_lanes': 4}
        four = n.snapshot(medians=med, openrouter=None, t=1000.0)['eta']['done_by']
        self.assertGreater(one, four)

    def test_parked_reasons_are_said_once_where_the_label_does_not_say_them(self):
        n = self.closed_run()
        for i, reason in (('P1', 'its checks failed after rebasing onto what landed before it; branch lane/a is kept'),
                          ('P2', 'its checks failed after rebasing onto what landed before it; branch lane/b is kept'),
                          ('P3', 'not started: the run was finishing'), ('P4', 'not started: the run was finishing')):
            n.items.setdefault(i, dict(n.items['B'], id=i)).update(state='parked', reason=reason, id=i)
        text = n.terminal_report(night.Style(False), 100)
        self.assertEqual(text.count('its checks failed after rebasing'), 1)       # once under the label, ids below
        self.assertEqual(text.count('not started: the run was finishing'), 0)     # the label is the reason
        self.assertIn('Not pushed yet: scripts/night.py finish pushes', text)      # only the first letter is raised

    # -- colour
    def test_colour_only_on_a_terminal_and_never_with_no_colour(self):
        plain, tty = io.StringIO(), FakeTTY()
        with mock.patch.dict(os.environ, {'TERM': 'xterm'}):
            os.environ.pop('NO_COLOR', None)
            self.assertFalse(night.style_for(plain).color)
            self.assertTrue(night.style_for(tty).color)
            os.environ['NO_COLOR'] = '1'
            self.assertFalse(night.style_for(tty).color)
        with mock.patch.dict(os.environ, {'TERM': 'dumb'}):
            os.environ.pop('NO_COLOR', None)
            self.assertFalse(night.style_for(tty).color)
        d = make([{'id': 'A'}])
        snap = self.active(d).snapshot(openrouter=None)
        self.assertIn('\x1b[1m', '\n'.join(night.render_status(snap, night.Style(True), 100)))
        self.assertNotIn('\x1b', '\n'.join(night.render_status(snap, night.Style(False), 100)))
        self.assertNotIn('\x1b', night.Style(False).bold('x'))

    def test_a_terminal_view_redraws_in_place(self):
        out = FakeTTY()
        screen = night.Screen(out)
        screen.show(['one', 'two', 'three'])
        screen.show(['one', 'TWO'])
        text = out.getvalue()
        self.assertIn('\x1b[3A\r', text)                                              # back up over the three lines drawn
        self.assertTrue(text.endswith('TWO\x1b[K\n\x1b[J'))                           # and clear what is left below
        plain = io.StringIO()
        night.Screen(plain).show(['a', 'b'])
        self.assertEqual(plain.getvalue(), 'a\nb\n')                                  # a pipe gets plain lines

    # -- watch and finish
    def ticking(self, d):
        """nap(): one loop tick instead of sleeping; and a loop that counts as alive until the run has closed."""
        def nap(seconds):
            night.Night(d).tick()
            time.sleep(0.02)
        return (mock.patch.object(night, 'nap', nap),
                mock.patch.object(night, 'loop_alive', lambda x: night.load(Path(x) / 'run.json')['phase'] != 'closed'))

    def test_watch_shows_the_run_until_it_closes_then_its_report(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}])
        out = io.StringIO()
        nap, alive = self.ticking(d)
        with nap, alive:
            self.assertTrue(night.follow(d, interval=0, out=out))
        text = out.getvalue()
        self.assertEqual(night.load(d / 'run.json')['phase'], 'closed')
        self.assertIn('Night run r1 · running', text)                                 # the full view once
        self.assertIn('in progress', text)                                            # then compact lines
        self.assertIn('SHIPPED (1)', text)                                            # and the report at the end
        self.assertIn('Full report:', text)

    def test_watch_on_a_closed_run_prints_the_report_and_returns(self):
        d = make([{'id': 'A'}])
        run_until(d)
        out = io.StringIO()
        with mock.patch.dict(os.environ, {'NIGHT_DIR': str(d.parent)}), contextlib.redirect_stdout(out):
            night.main(['watch', '--run', d.name])
        self.assertIn('SHIPPED (1)', out.getvalue())
        self.assertNotIn('IN PROGRESS', out.getvalue())

    def test_ctrl_c_stops_watching_and_leaves_the_run_alone(self):
        d = make([{'id': 'A'}])
        out = FakeTTY()
        with mock.patch.object(night, 'nap', side_effect=KeyboardInterrupt):
            self.assertFalse(night.follow(d, interval=1, out=out))
        self.assertIn('stopped watching; the run itself is not affected', out.getvalue())
        self.assertIn('\x1b[?25h', out.getvalue())                                  # the cursor is back
        self.assertEqual(night.load(d / 'run.json')['phase'], 'running')
        self.assertFalse((d / 'STOP').exists())
        self.assertFalse((d / 'FINISH').exists())

    def test_finish_shows_the_view_while_it_waits_and_ends_with_the_report(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}])
        run_until(d, lambda n: n.items['A'].get('model'))
        night.save(d / 'FINISH', {'no_push': False})
        out = io.StringIO()
        nap, alive = self.ticking(d)
        with nap, alive, mock.patch.object(night, 'restart_loop', side_effect=AssertionError('loop was alive')):
            night.follow(d, finishing=True, interval=0, out=out)
        self.assertIn('finishing', out.getvalue())
        self.assertIn('pushed to origin/main', out.getvalue().replace('Pushed', 'pushed'))
        self.assertIn('SHIPPED (1)', out.getvalue())

    def test_status_json_and_report_commands(self):
        d = self.closed_run().dir
        for argv, want in ((['status', '--json'], '"counts"'), (['status', '--report'], 'SHIPPED (1)'),
                           (['status', '--report', '--raw'], '# Night run r1'), (['status'], 'Night run r1 · closed')):
            out = io.StringIO()
            with mock.patch.dict(os.environ, {'NIGHT_DIR': str(d.parent)}), contextlib.redirect_stdout(out):
                night.main(argv + ['--run', d.name])
            self.assertIn(want, out.getvalue(), argv)


class Hardening(unittest.TestCase):
    """Small recurring problems of the 2026-11 and 2026-12 runs: a resume after a power-off, a silent memory hold,
    work from an earlier branch, an owner's edits in main, and the permissions of worker steps."""

    def test_queue_lines_with_earlier_work(self):
        q = night.parse_queue(['A - finish it from: wip/a-s9 [after: B]', 'C [from-diff: abc123..wip/c] - the rest',
                               'D plain'])
        self.assertEqual((q[0]['from'], q[0]['after'], q[0]['statement']), ('wip/a-s9', ['B'], 'finish it'))
        self.assertEqual((q[1]['from_diff'], q[1]['statement']), ('abc123..wip/c', 'the rest'))
        self.assertNotIn('from', q[2])

    def test_earlier_work_is_applied_into_the_lane_and_the_worker_is_told(self):
        d = make([{'id': 'A', 'from': 'wip/a-s9', 'statement': 'finish it'}])
        n = run_until(d)
        self.assertEqual(n.items['A']['state'], 'landed')
        self.assertIn('apply-origin a wip/a-s9', calls(d))
        self.assertEqual(steps(d, 'A')[0], 'pickup')
        self.assertIn('already applied', (d / 'items' / 'A' / 'pickup.prompt.md').read_text())
        self.assertIn('earlier work applied in the lane', (d / 'events.log').read_text())

    def test_earlier_work_that_does_not_apply_parks_without_a_worker(self):
        d = make([{'id': 'A', 'from_diff': 'x..y'}])
        with mock.patch.dict(os.environ, {'NIGHT_FAKE_APPLY_FAIL': 'patch does not apply'}):
            n = run_until(d)
        self.assertEqual(n.items['A']['state'], 'parked')
        self.assertIn('could not cut a lane with the earlier work applied (x..y): patch does not apply',
                      n.items['A']['reason'])
        self.assertEqual(steps(d, 'A'), [])

    def test_workers_may_read_git_and_run_the_checks(self):
        for tool in ('Bash(git status*)', 'Bash(git diff --stat)', 'Bash(git show HEAD)', 'Bash(git ls-tree*)',
                     'Bash(scripts/verify.sh *)'):
            for step in ('pickup', 'fixer', 'resolve'):
                self.assertIn(tool, night.CLAUDE[step][3][1].split(','), (tool, step))
        self.assertNotIn('Bash(git cherry-pick', night.WORKER_TOOLS)

    def test_git_reads_that_can_write_a_file_are_exact_forms_only(self):
        # `git diff|show|log --output=<file>` writes a file: only status and ls-tree may take a free tail.
        for tool in night.WORKER_TOOLS.split(','):
            m = re.match(r'Bash\(git (diff|show|log|status|ls-tree)\b(.*)\)$', tool)
            if m:
                self.assertTrue('*' not in tool or m.group(1) in ('status', 'ls-tree'), tool)
        self.assertNotIn('--output', night.WORKER_TOOLS)

    def test_a_memory_hold_is_visible_and_noted_once(self):
        d = make([{'id': 'A'}, {'id': 'B'}], lanes=3)
        with mock.patch.dict(os.environ, {'NIGHT_FAKE_MEM_MB': '1000'}):
            n = run_until(d, lambda n: n.run.get('hold'))
            for _ in range(3):
                n = night.Night(d)
                n.tick()
            snap = night.Night(d).snapshot()
            self.assertEqual(snap['hold']['queued'], 2)
            self.assertIn('memory: 1000 MB free, a new lane needs', snap['hold']['why'])
            self.assertIn('HELD', '\n'.join(night.Night(d).status_lines()))
        n = run_until(d)
        log = (d / 'events.log').read_text()
        self.assertEqual((log.count('HELD:'), log.count('hold ended')), (1, 1))
        self.assertIsNone(n.run.get('hold'))
        self.assertEqual({i['state'] for i in n.items.values()}, {'landed'})

    def test_a_load_hold_names_the_load(self):
        d = make([{'id': 'A'}])
        with mock.patch.dict(os.environ, {'NIGHT_FAKE_LOAD': '9.5'}):
            n = run_until(d, lambda n: n.run.get('hold'))
        self.assertIn('load 9.5 is above 7', n.run['hold']['why'])

    def land_waiting(self):
        """A run whose only item has met the owner's edits in main at its first land (the wait is on)."""
        busy = 'lane: /repo (where main is checked out) has uncommitted changes to tracked files; nothing landed'
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}], {'A': {'land': [{'rc': 1, 'text': busy}] * 50}})
        night.Night(d).env.state(lambda s: s.__setitem__('main_dirty', ['notes.md']))
        return d, run_until(d, lambda n: n.run.get('land_wait'))

    def test_landing_stops_waiting_for_the_owner_after_six_hours(self):
        d, n = self.land_waiting()
        n.run['land_wait']['since'] = time.time() - night.LAND_DIRTY_MAX_S - 60
        n.items['A']['wait_until'] = 0
        n.save()
        n = run_until(d)
        it = n.items['A']
        self.assertEqual(it['state'], 'parked')
        self.assertIn('landing waited 6h', it['reason'])
        self.assertIn('scripts/lane.sh land a', it['reason'])
        self.assertTrue(n.env.lane_kept('a', it['lane_dir']))
        self.assertIsNone(n.run.get('land_wait'))

    def test_landing_stops_waiting_once_the_finish_time_limit_has_passed(self):
        d, n = self.land_waiting()
        night.save(d / 'FINISH', {'no_push': True, 'at': time.time() - 3600, 'grace_min': 1})
        n.items['A']['wait_until'] = 0
        n.save()
        n = run_until(d)
        self.assertEqual(n.items['A']['state'], 'parked')
        self.assertIn('the finish time limit ran out', n.items['A']['reason'])

    def test_the_wait_survives_a_failing_dirty_file_list(self):
        busy = 'lane: /repo (where main is checked out) has uncommitted changes to tracked files; nothing landed'
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}], {'A': {'land': [{'rc': 1, 'text': busy}] * 50}})
        with mock.patch.object(night.FakeEnv, 'main_dirty', side_effect=RuntimeError('index.lock')):
            n = run_until(d, lambda n: n.run.get('land_wait'))
        self.assertEqual(n.run['land_wait']['files'], [])
        self.assertEqual(n.items['A']['state'], 'active')

    def test_another_land_failure_still_spends_its_tries_and_parks(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}], {'A': {'land': [{'rc': 1, 'text': 'boom'}] * 5}})
        saved = night.LAND_RETRY_S
        night.LAND_RETRY_S = 0
        try:
            n = run_until(d)
        finally:
            night.LAND_RETRY_S = saved
        self.assertEqual(steps(d, 'A').count('land'), 2)       # one retry, then the park, as before
        self.assertEqual(n.items['A']['state'], 'parked')
        self.assertTrue(n.items['A']['reason'].startswith('land failed: boom'))
        self.assertNotIn('landing waits', (d / 'events.log').read_text())

    def test_a_long_docker_outage_is_noted_once_and_a_finish_still_parks_the_item(self):
        d = make([{'id': 'A'}])
        (d / 'docker-down').write_text('')
        with mock.patch.dict(os.environ, {'NIGHT_FAKE_LANE_FAIL': 'a'}):
            n = run_until(d, lambda n: n.items['A'].get('docker_wait'))
            later = n.items['A']['docker_wait'] + night.DOCKER_WAIT_S + 120
            night.Night(d).tick(later)
            night.Night(d).tick(later + 120)
            self.assertEqual((d / 'events.log').read_text().count('Docker has been down for'), 1)
            night.save(d / 'FINISH', {'no_push': True, 'at': time.time()})
            n = run_until(d)
        self.assertEqual(n.items['A']['state'], 'parked')
        self.assertIn('not started', n.items['A']['reason'])

    def test_apply_origin_against_a_real_repository(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp)

            def git(*a):
                return subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false',
                                       *a], cwd=repo, capture_output=True, text=True, check=True).stdout

            git('init', '-q', '-b', 'main')
            (repo / 'a.txt').write_text('one\n')
            git('add', '.')
            git('commit', '-q', '-m', 'first')
            git('checkout', '-q', '-b', 'wip')
            (repo / 'a.txt').write_text('two\n')
            (repo / 'b.txt').write_text('new\n')
            git('add', '.')
            git('commit', '-q', '-m', 'earlier work')
            git('checkout', '-q', 'main')
            env = night.RealEnv({'main_root': tmp, 'common': tmp})
            self.assertEqual(env.apply_origin(repo, 'wip', None), (True, ''))          # one commit, no commit made
            self.assertEqual((git('rev-parse', 'HEAD'), (repo / 'a.txt').read_text()), (git('rev-parse', 'main'), 'two\n'))
            self.assertIn('b.txt', git('status', '--porcelain'))
            git('reset', '-q', '--hard', 'HEAD')
            git('clean', '-fdq')
            self.assertEqual(env.apply_origin(repo, None, 'main..wip'), (True, ''))    # a diff between two refs
            self.assertEqual((repo / 'b.txt').read_text(), 'new\n')
            git('reset', '-q', '--hard', 'HEAD')
            git('clean', '-fdq')
            (repo / 'a.txt').write_text('three\n')                                     # main moves on: a conflict
            git('commit', '-q', '-am', 'main moved')
            for ref, diff in (('wip', None), (None, 'main~1..wip')):
                ok, text = env.apply_origin(repo, ref, diff)
                self.assertFalse(ok, (ref, diff))
                self.assertTrue(text)
                self.assertEqual(git('status', '--porcelain'), '')                      # the lane is left as it was
            ok, text = env.apply_origin(repo, '--output=owned.txt', None)
            self.assertFalse(ok)
            self.assertFalse((repo / 'owned.txt').exists())
            self.assertIn('not a commit', text)
            for bad in ('wip', 'main..', '..wip'):
                self.assertIn('from-diff needs <base>..<ref>', env.apply_origin(repo, None, bad)[1])
            self.assertIn('not a commit', env.apply_origin(repo, None, 'main..--output=x')[1])

    def test_landing_waits_for_the_owners_edits_in_main_without_using_a_try(self):
        busy = 'lane: /repo (where main is checked out) has uncommitted changes to tracked files; nothing landed'
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}], {'A': {'land': [{'rc': 1, 'text': busy}] * 3 + [{'rc': 0}]}})
        night.Night(d).env.state(lambda s: s.__setitem__('main_dirty', ['notes.md', 'src/x.php']))
        saved = night.LAND_DIRTY_WAIT_S
        night.LAND_DIRTY_WAIT_S = 3600
        try:
            n = run_until(d, lambda n: n.run.get('land_wait'))
            text = '\n'.join(n.status_lines())
            self.assertIn('landing waits for your uncommitted changes in main: notes.md, src/x.php', text)
            self.assertEqual(n.snapshot()['land_wait']['files'], ['notes.md', 'src/x.php'])
            night.LAND_DIRTY_WAIT_S = 0
            n.items['A']['wait_until'] = 0
            n.save()
            n = run_until(d)
        finally:
            night.LAND_DIRTY_WAIT_S = saved
        self.assertEqual(n.items['A']['state'], 'landed')
        log = (d / 'events.log').read_text()
        self.assertEqual((log.count('landing waits for your uncommitted'), log.count('landing goes on')), (1, 1))
        self.assertEqual(steps(d, 'A').count('land'), 4)
        self.assertLessEqual(n.items['A']['tries']['land'], 1)       # none of the waits used the land try budget

    def test_a_lane_cut_while_docker_is_down_waits_instead_of_counting(self):
        d = make([{'id': 'A'}])
        (d / 'docker-down').write_text('')
        with mock.patch.dict(os.environ, {'NIGHT_FAKE_LANE_FAIL': 'a'}):
            n = run_until(d, lambda n: n.items['A'].get('docker_wait'))
            night.Night(d).tick()
        self.assertEqual((n.items['A']['state'], n.items['A'].get('lane_failures', 0)), ('queued', 0))
        self.assertEqual((d / 'events.log').read_text().count('Docker is not up'), 1)

    def test_resume_if_interrupted_only_resumes_a_cut_off_run(self):
        d = make([{'id': 'A'}])
        argv = ['resume', '--if-interrupted']
        with mock.patch.dict(os.environ, {'NIGHT_DIR': str(d.parent)}), \
                mock.patch.object(night, 'restart_loop') as restart:
            night.main(argv)
            restart.assert_called_once_with(d)                       # open run, loop gone, no stop
            restart.reset_mock()
            (d / 'STOP').write_text('1')
            night.main(argv)                                         # the owner stopped it: it stays stopped
            (d / 'STOP').unlink()
            with open(d / 'loop.lock', 'a') as held:
                fcntl.flock(held, fcntl.LOCK_EX)
                night.main(argv)                                     # the loop is alive
            run = night.load(d / 'run.json')
            night.save(d / 'run.json', {**run, 'phase': 'closed'})
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                night.main(argv)                                     # closed: nothing, and quietly
            restart.assert_not_called()
            self.assertEqual(out.getvalue(), '')

    def test_autoresume_writes_and_removes_the_user_unit(self):
        with tempfile.TemporaryDirectory() as unit_dir, \
                mock.patch.dict(os.environ, {'NIGHT_UNIT_DIR': unit_dir, 'PATH': '/opt/a%b:/usr/bin'}), \
                mock.patch.object(night, 'git_common', return_value=Path('/home/x/repo/.git')), \
                mock.patch.object(night, 'systemctl', return_value=mock.Mock(returncode=0, stdout='enabled\n', stderr='')) as ctl:
            night.main(['autoresume', 'install'])
            text = (Path(unit_dir) / 'night-resume.service').read_text()
            self.assertEqual(text, (
                '[Unit]\nDescription=Resume an interrupted overnight run (scripts/night.py)\n\n'
                '[Service]\nType=oneshot\nKillMode=process\nTimeoutStartSec=1200\nWorkingDirectory=/home/x/repo\n'
                'Environment="PATH=/opt/a%%b:/usr/bin"\n'
                'ExecStart=/home/x/repo/scripts/night.py resume --if-interrupted\n\n'
                '[Install]\nWantedBy=default.target\n'))
            self.assertEqual([c.args for c in ctl.call_args_list],
                             [('daemon-reload',), ('enable', 'night-resume.service')])
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                night.main(['autoresume', 'status'])
            self.assertIn('enabled', out.getvalue())
            night.main(['autoresume', 'remove'])
            self.assertFalse((Path(unit_dir) / 'night-resume.service').exists())
            self.assertIn(('disable', 'night-resume.service'), [c.args for c in ctl.call_args_list])


def d_report(n):
    return n.dir / 'REPORT.md'


class Parsing(unittest.TestCase):
    def test_queue_lines(self):
        q = night.parse_queue(['# tonight', '', 'F28', '- F40 — shorter dialog [after: F28]',
                               'R12 keep: rotate tokens', '3. UX-x - fix it (after: F28, R12)'])
        self.assertEqual([(i['id'], i['keep'], i['after']) for i in q],
                         [('F28', False, []), ('F40', False, ['F28']), ('R12', True, []),
                          ('UX-x', False, ['F28', 'R12'])])
        self.assertEqual(q[1]['statement'], 'shorter dialog')
        self.assertEqual(q[2]['statement'], 'rotate tokens')

    def test_claude_log_usage_limit(self):
        with tempfile.NamedTemporaryFile('w', suffix='.jsonl', delete=False) as f:
            f.write(json.dumps({'type': 'rate_limit_event', 'rate_limit_info': {'status': 'rejected',
                                                                                'resetsAt': 1794593400}}) + '\n')
            f.write(json.dumps({'type': 'result', 'result': "You've hit your limit", 'is_error': True,
                                'total_cost_usd': 0}) + '\n')
        out = night.parse_claude_log(f.name)
        self.assertTrue(out['limit'])
        self.assertEqual(out['reset'], 1794593400)

    def test_one_pass_review_lines(self):
        text = '## Review\n\n**Code:** CHANGES REQUESTED\nProduct: SHIP WITH CHANGES\n\nRule candidates:\n' \
               '- Important: a tooltip-only explanation — e.g. a.tsx:3\n- none\n\nRecord:\n- features.md: x\n'
        self.assertEqual(night.verdict(text), 'CHANGES REQUESTED')
        self.assertEqual(night.product_verdict(text), 'SHIP WITH CHANGES')
        self.assertEqual(night.rule_candidates(text), ['Important: a tooltip-only explanation — e.g. a.tsx:3'])
        self.assertEqual(night.verdict('Verdict: APPROVE'), 'APPROVE')          # code-only reviews still read
        self.assertIsNone(night.product_verdict('Verdict: APPROVE'))
        self.assertEqual(night.product_verdict('Product: n/a — backend only'), 'N/A')
        self.assertEqual(night.rule_candidates('Rule candidates:\n- none\n'), [])
        self.assertEqual(night.rule_candidates('**Rule candidates:**\n\n- Important: x\n  continued\n- Suggestion: y'
                                               '\n\nRecord:\n- features.md: z\n'),
                         ['Important: x continued', 'Suggestion: y'])
        self.assertEqual(night.rule_candidates('Rule candidates: none\n'), [])
        self.assertEqual(night.product_verdict('**Product:** **SHIP WITH CHANGES**'), 'SHIP WITH CHANGES')

    def test_openrouter_cap_leaves_its_models_out(self):
        roster = ['opencode/a-free', 'openrouter/x/b:free', 'opencode/c-free', 'openrouter/y/d:free']
        self.assertEqual(night.rank_models(roster, 1, 899),
                         ['openrouter/x/b:free', 'openrouter/y/d:free', 'opencode/a-free', 'opencode/c-free'])
        self.assertEqual(night.rank_models(roster, 0, None), ['opencode/a-free', 'opencode/c-free',
                                                              'openrouter/x/b:free', 'openrouter/y/d:free'])
        self.assertEqual(night.rank_models(roster, 1, 900), ['opencode/a-free', 'opencode/c-free'])
        self.assertEqual(night.rank_models(roster[1::2], 0, 950), [])
        self.assertEqual(night.model_env([]), '\n')              # never '' (the runner would use the whole file)

    def test_steps_get_no_openrouter_model_past_the_cap(self):
        # RealEnv.free_models is what every build, fix and free review step gets as FREE_AGENT_MODEL.
        with tempfile.TemporaryDirectory() as d:
            (Path(d) / 'docs' / 'plans').mkdir(parents=True)
            roster = Path(d) / 'docs' / 'plans' / 'free-models.txt'
            roster.write_text('# ranked\nopencode/a-free\nopenrouter/x/b:free\n')
            env = night.RealEnv({'main_root': d, 'common': d})
            with mock.patch.dict(os.environ, {'NIGHT_FAKE_OPENROUTER': '899'}):
                self.assertEqual(env.free_models(1), 'openrouter/x/b:free\nopencode/a-free')
            with mock.patch.dict(os.environ, {'NIGHT_FAKE_OPENROUTER': '900'}):
                self.assertEqual(env.free_models(1), 'opencode/a-free')
                roster.write_text('openrouter/x/b:free\n')
                self.assertEqual(env.free_models(0), '\n')

    def test_openrouter_requests_counted_from_opencode_db(self):
        with tempfile.TemporaryDirectory() as d:
            db = Path(d) / 'opencode.db'
            con = sqlite3.connect(db)
            con.execute('CREATE TABLE session_message (id TEXT, type TEXT, time_created INTEGER, data TEXT)')
            fixed = 1794571031.0                                          # 2026-11-13, mid-day UTC
            today = int(fixed // 86400 * 86400 * 1000)
            rows = [('assistant', today + 1000, 'openrouter'), ('assistant', today + 2000, 'openrouter'),
                    ('assistant', today + 3000, 'opencode'), ('user', today + 4000, 'openrouter'),
                    ('assistant', today - 1000, 'openrouter')]           # yesterday (UTC) doesn't count
            con.executemany('INSERT INTO session_message VALUES (?, ?, ?, ?)',
                            [(str(i), t, at, json.dumps({'model': {'providerID': p}}))
                             for i, (t, at, p) in enumerate(rows)])
            con.execute("INSERT INTO session_message VALUES ('bad', 'assistant', ?, '{\"model\": ')", (today + 5000,))
            con.commit()
            con.close()
            with mock.patch.object(night, 'FAKE', False), mock.patch.object(night, 'now', lambda: fixed):
                self.assertEqual(night.openrouter_requests_today(db), 2)
                self.assertIsNone(night.openrouter_requests_today(Path(d) / 'missing.db'))
        self.assertIn('unknown', night.openrouter_line(None))
        self.assertIn('past the cap', night.openrouter_line(900))

    def test_claude_log_success_is_not_a_limit(self):
        with tempfile.NamedTemporaryFile('w', suffix='.jsonl', delete=False) as f:
            f.write(json.dumps({'type': 'rate_limit_event', 'rate_limit_info': {'status': 'allowed'}}) + '\n')
            f.write(json.dumps({'type': 'result', 'result': 'Verdict: APPROVE', 'is_error': False,
                                'total_cost_usd': 1.25}) + '\n')
        out = night.parse_claude_log(f.name)
        self.assertNotIn('limit', out)
        self.assertEqual((out['cost'], night.verdict(out['text'])), (1.25, 'APPROVE'))


if __name__ == '__main__':
    unittest.main()
