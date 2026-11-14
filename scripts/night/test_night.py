"""State-machine tests for scripts/night.py with fake runners (NIGHT_FAKE=1: no git, Docker, OpenCode or Claude).

Run: python3 scripts/night/test_night.py   (standard library only; about half a minute)

Every step still runs as a real detached process (`night.py _step` -> `night.py _fake`), so the tests cover
the process bookkeeping too: result files, dead-step detection, restarts.
"""

import contextlib
import fcntl
import importlib.util
import io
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
