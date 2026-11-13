"""State-machine tests for scripts/night.py with fake runners (NIGHT_FAKE=1: no git, Docker, OpenCode or Claude).

Run: python3 scripts/night/test_night.py   (standard library only; about half a minute)

Every step still runs as a real detached process (`night.py _step` -> `night.py _fake`), so the tests cover
the process bookkeeping too: result files, dead-step detection, restarts.
"""

import importlib.util
import json
import os
import shutil
import signal
import tempfile
import time
import unittest
from pathlib import Path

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
        self.assertEqual(steps(d, 'A'), ['build', 'review', 'squash', 'land'])        # a plan was given
        self.assertEqual(steps(d, 'B'), ['plan', 'build', 'review', 'squash', 'land'])
        self.assertIn('lane-rm a', calls(d))
        self.assertGreater(n.run['spend']['Opus review'], 0)

    def test_changes_requested_free_fix_then_narrow_rereview(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'review': [{'text': 'Verdict: CHANGES REQUESTED\n| 1 | Important |'}]}})
        n = run_until(d)
        self.assertEqual(steps(d, 'A'), ['build', 'review', 'fix', 'rereview', 'squash', 'land'])
        self.assertEqual(n.items['A']['fixes'], 1)
        self.assertTrue(Path(n.items['A']['findings']).read_text().startswith('Verdict: CHANGES'))

    def test_findings_open_after_two_fix_rounds_park(self):
        cr = [{'text': 'Verdict: CHANGES REQUESTED'}]
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}], {'A': {'review': cr, 'rereview': cr}})
        n = run_until(d)
        self.assertEqual(steps(d, 'A'), ['build', 'review', 'fix', 'rereview', 'fixer', 'rereview'])
        self.assertEqual(n.items['A']['state'], 'parked')
        self.assertIn('2 fix rounds', n.items['A']['reason'])

    def test_free_failure_goes_to_one_sonnet_pickup_from_the_tree(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}],
                 {'A': {'build': [{'rc': 11, 'text': 'FAILED A: tsc red', 'commit': True}]}})
        n = run_until(d)
        self.assertEqual(steps(d, 'A'), ['build', 'pickup', 'review', 'squash', 'land'])
        self.assertTrue(any(c.startswith('reset-soft a') for c in calls(d)))   # its commit became tree work
        self.assertIn('tsc red', (d / 'items' / 'A' / 'pickup.prompt.md').read_text())
        self.assertEqual(n.items['A']['state'], 'landed')

    def test_planner_fit_sonnet_skips_the_free_agent(self):
        d = make([{'id': 'A'}], {'A': {'plan': [{'text': 'FIT: sonnet\n12 code files\nBrief: copy X'}]}})
        run_until(d)
        self.assertEqual(steps(d, 'A'), ['plan', 'pickup', 'review', 'squash', 'land'])
        self.assertIn('Brief: copy X', (d / 'items' / 'A' / 'pickup.prompt.md').read_text())

    def test_keep_item_goes_straight_to_a_worker(self):
        d = make([{'id': 'A', 'keep': True}])
        run_until(d)
        self.assertEqual(steps(d, 'A'), ['pickup', 'review', 'squash', 'land'])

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

    def test_land_conflict_parks_and_keeps_the_branch(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}], {'A': {'land': [{'rc': 3, 'text': 'CONFLICT lane a'}]}})
        n = run_until(d)
        self.assertEqual(n.items['A']['state'], 'parked')
        self.assertNotIn('lane-rm a', calls(d))

    def test_squash_message_keeps_the_report_and_adds_trailers(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}])
        run_until(d)
        msg = (d / 'items' / 'A' / 'commit-message.txt').read_text()
        self.assertIn('review: APPROVE after 1 Opus round(s)', msg)
        self.assertTrue(msg.rstrip().endswith(night.CO_AUTHOR))
        self.assertIn('Agent: opencode (fake/model-free)', msg)
        self.assertEqual(msg.count('Verification:'), 1)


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
        self.assertEqual(steps(d, 'A'), ['build', 'review', 'squash', 'land'])   # the killed try left no call
        self.assertEqual(n.items['A']['tries']['review'], 2)
        self.assertIn('review died without a result; restarting', (d / 'events.log').read_text())

    def test_killed_build_with_work_in_the_tree_goes_to_pickup(self):
        d = make([{'id': 'A', 'touches': 'frontend/src/a.tsx'}], {'A': {'build': [{'sleep': 30}]}})
        n = run_until(d, lambda n: (n.items['A'].get('running') or {}).get('step') == 'build')
        n.env.state(lambda s: s['lanes']['a'].__setitem__('dirty', True))      # it had edited files
        os.killpg(n.items['A']['running']['pid'], signal.SIGKILL)
        time.sleep(0.2)
        run_until(d)
        self.assertEqual(steps(d, 'A'), ['pickup', 'review', 'squash', 'land'])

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
        self.assertEqual(steps(d, 'B'), ['plan', 'plan', 'build', 'review', 'squash', 'land'])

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
        self.assertEqual(n.items['A']['next'], 'review')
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
        self.assertEqual(steps(d, 'A'), ['build', 'review', 'squash', 'land'])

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
        self.assertEqual(steps(d, 'A'), ['build', 'review', 'fix', 'fixer', 'rereview', 'squash', 'land'])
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
        self.assertEqual(steps(d, 'A'), ['pickup', 'review', 'squash', 'land'])   # 6 of 10 ticked: Sonnet finishes it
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
        self.assertEqual(steps(d, 'A'), ['build', 'review', 'squash', 'land'])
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
