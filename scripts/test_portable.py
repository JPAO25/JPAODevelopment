"""Black-box REQ-005 tests. All targets are temporary, no hosted requests."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
CLI = ROOT / 'jpao'


class Portable(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.target = self.tmp / "project"
        self.target.mkdir()
        self.receipt = self.tmp / "receipt"

    def run_cli(self, command, *args, code=0):
        result = subprocess.run([CLI, command, self.target, '--json', *args],
                                stdin=subprocess.DEVNULL, text=True, capture_output=True, timeout=10)
        self.assertEqual(result.returncode, code, result.stderr + result.stdout[:600])
        return json.loads(result.stdout)

    def install(self, *args, command='init'):
        opts = [*args, '--receipt', self.receipt]
        plan = self.run_cli(command, *opts)
        return self.run_cli(command, *opts, '--approve', plan['approval'])

    def test_offline(self):
        plan = self.run_cli('init', '--dry-run')
        self.assertEqual(plan['recommended'], 'Foundation')
        self.assertEqual(list(self.target.iterdir()), [])
        self.install()
        self.assertEqual(self.run_cli('check')['installation'], 'complete')
        self.assertEqual(self.run_cli('status')['release'], 'blocked')
        self.assertFalse((self.target / 'src').exists())
        self.assertEqual(self.run_cli('init')['changes'], [])
        subprocess.run([sys.executable, '-I', '.playbook/check.py'], cwd=self.target, check=True,
                       stdout=subprocess.PIPE, timeout=5)
        subprocess.run([sys.executable, 'scripts/validate.py', '--project', self.target],
                       cwd=ROOT, check=True, stdout=subprocess.PIPE, timeout=10)

    def test_policy(self):
        for goal, profile in [
            ('offline reference manual', 'Foundation'), ('UI prototype', 'Foundation'),
            ('public service storing account details', 'Moderate'),
            ('authentication for real users', 'Moderate'), ('personal information', 'Moderate'),
            ('moves funds', 'Advanced'), ('sensitive financial records', 'Advanced'),
            ('health records', 'Advanced'), ('privileged scheduling agent', 'Advanced'),
            ('multi-agent build', 'Advanced'), ('figures people act on', 'Advanced'),
            ('security tooling', 'Advanced')]:
            with self.subTest(goal=goal):
                p = self.run_cli('recommend', '--description', goal)
                self.assertEqual(p['recommended'], profile)
        self.assertFalse(list(self.target.iterdir()))

    def test_stale_plan(self):
        args = ['--receipt', self.receipt]
        token = self.run_cli('init', *args)['approval']
        (self.target / 'README.md').write_text('Changed')
        self.run_cli('init', *args, '--approve', token, code=2)
        self.assertFalse(self.receipt.exists())
        self.assertFalse((self.target / '.playbook.json').exists())

    def test_preserve_and_isolate(self):
        folder = self.target / '.github/workflows'
        folder.mkdir(parents=True)
        (folder / 'custom.yml').write_text('private-marker')
        (self.target / 'AGENTS.md').write_text('custom')
        (self.target / 'package.json').write_text('{"scripts":{"test":"touch should-never-run"}}')
        self.install('--github', '--description', 'medical records private-marker')
        self.assertEqual((folder / 'custom.yml').read_text(), 'private-marker')
        self.assertEqual((self.target / 'AGENTS.md').read_text(), 'custom')
        self.assertFalse((self.target / 'should-never-run').exists())
        self.assertNotIn('private-marker', self.receipt.read_text())
        other = self.tmp / 'other'
        other.mkdir()
        self.target = other
        self.receipt = self.tmp / 'other-receipt'
        self.assertEqual(self.install()['selected'], 'Foundation')
        self.assertNotIn('private-marker', self.receipt.read_text())
        self.assertNotIn('medical', (other / '.playbook/assessment.json').read_text())

    def test_mixed(self):
        for d, name, data in [('lib', 'Cargo.toml', ''), ('bot', 'pyproject.toml', 'privileged agent'),
                              ('other', 'README.md', 'API with database')]:
            (self.target / d).mkdir()
            (self.target / d / name).write_text(data)
        self.assertEqual(self.install()['selected'], 'Advanced')
        report = self.run_cli('status')
        self.assertIn('other', report['components'])
        controls = {(c['scope'], c['id']): c['state'] for c in report['controls']}
        self.assertEqual(controls['lib', 'tests'], 'unverified')
        self.assertEqual(controls['bot', 'agent-governance'], 'unverified')
        self.assertEqual(controls['other', 'tests'], 'deferred')
        self.assertEqual(controls['other', 'migration-proof'], 'unverified')

    def test_secret_and_symlink(self):
        marker = 'gh' + 'p_' + 'z'*40
        (self.target / 'README.md').write_text(marker)
        result = self.run_cli('init')
        self.assertTrue(result['sensitive'])
        self.assertNotIn(marker, str(result))
        (self.target / 'README.md').write_text('safe')
        (self.target / '.playbook').symlink_to(self.tmp)
        self.run_cli('init', code=2)
        self.assertFalse((self.tmp / 'check.py').exists())

    def test_unsupported_and_occupied(self):
        (self.target / 'a.xyz').write_text('unknown stack')
        self.assertFalse(self.run_cli('init')['conflicts'])
        folder = self.target / '.playbook'
        folder.mkdir()
        (folder / 'check.py').write_text('user content')
        plan = self.run_cli('init', '--receipt', self.receipt)
        self.assertIn('.playbook/check.py', plan['conflicts'])
        self.run_cli('init', '--receipt', self.receipt, '--approve', plan['approval'], code=2)
        self.assertFalse(self.receipt.exists())
        self.assertEqual((folder / 'check.py').read_text(), 'user content')

    def test_evolution(self):
        self.install('--description', 'prototype')
        self.receipt = self.tmp / 'promotion'
        (self.target / 'README.md').write_text('authentication')
        self.run_cli('check', code=1)
        self.assertEqual(self.run_cli('reassess')['selected'], 'Moderate')
        self.install(command='promote')
        (self.target / 'README.md').write_text('security tooling')
        self.receipt = self.tmp / 'next'
        self.install(command='promote')
        (self.target / 'README.md').write_text('')
        self.assertEqual(self.run_cli('reassess')['selected'], 'Advanced')
        self.run_cli('upgrade', '--tier', 'moderate', code=2)
        self.assertEqual(self.run_cli('upgrade')['changes'], [])

    def test_recovery(self):
        self.install()
        path = self.target / 'SECURITY.md'
        path.unlink()  # interrupted before this output
        args = ['--receipt', self.receipt]
        plan = self.run_cli('resume', *args)
        self.assertEqual(len(plan['changes']), 1)
        self.run_cli('resume', *args, '--approve', plan['approval'])
        self.assertTrue(path.exists())
        unrelated = self.target / 'note'
        unrelated.write_text('keep')
        rollback = self.run_cli('rollback', *args)
        content = path.read_text()
        path.write_text('changed during review')
        self.run_cli('rollback', *args, '--approve', rollback['approval'], code=2)
        self.assertIn('SECURITY.md', self.run_cli('rollback', *args)['conflicts'])
        path.write_text(content)
        preview = self.run_cli('rollback', *args)
        self.run_cli('rollback', *args, '--approve', preview['approval'])
        self.assertEqual(unrelated.read_text(), 'keep')
        self.assertFalse((self.target / '.playbook.json').exists())

    def test_recovery_approval_consumed(self):
        self.install()
        opts = ['--receipt', self.receipt]
        rollback = self.run_cli('rollback', *opts)['approval']
        self.run_cli('rollback', *opts, '--approve', rollback)
        resume = self.run_cli('resume', *opts)['approval']
        self.run_cli('resume', *opts, '--approve', resume)
        self.run_cli('rollback', *opts, '--approve', rollback, code=2)
        self.assertTrue((self.target / '.playbook.json').exists())

    def test_revision_and_modes(self):
        src = self.target / 'file'
        src.write_text('text')
        before = self.run_cli('init')['approval']
        src.chmod(0o755)
        self.assertNotEqual(before, self.run_cli('init')['approval'])
        (self.target / '.git').write_text('gitdir: /outside')
        self.assertTrue(self.run_cli('init')['limits'])

    def test_no_scan_required_to_undo(self):
        self.install()
        opts = ['--receipt', self.receipt]
        deep = self.target.joinpath(*(['folder'] * 28))
        deep.mkdir(parents=True)
        self.run_cli('status', code=2)
        preview = self.run_cli('rollback', *opts)
        self.run_cli('rollback', *opts, '--approve', preview['approval'])
        self.assertTrue(deep.is_dir())

    def test_reproducible_bundle(self):
        bundles = [self.tmp / name for name in ('a.pyz', 'b.pyz')]
        for bundle in bundles:
            subprocess.run([sys.executable, ROOT / 'scripts/bundle.py', bundle], cwd=self.tmp,
                           check=True, stdout=subprocess.PIPE)
        self.assertEqual(bundles[0].read_bytes(), bundles[1].read_bytes())
        preview = subprocess.check_output([sys.executable, '-I', bundles[0], 'init', self.target, '--json'],
                                         cwd=self.tmp)
        self.assertEqual(json.loads(preview), self.run_cli('init'))

    def test_profile_coverage(self):
        for i, profile in enumerate(('lightweight', 'standard', 'advanced')):
            self.target = self.tmp / profile
            self.target.mkdir()
            self.receipt = self.tmp / ('undo-' + profile)
            self.install('--tier', ['foundation', 'moderate', 'advanced'][i])
            control_ids = {r['id'] for r in self.run_cli('status')['controls']}
            gates = json.loads((ROOT / 'profiles' / (profile + '.json')).read_text())['gates']
            self.assertEqual({g['id'] for g in gates if g['required']},
                             {g['id'] for g in gates} & control_ids)

    def test_manual_proof(self):
        import datetime
        self.install('--description', 'offline reference manual with database')
        current = self.run_cli('status')
        proof = self.tmp / 'attestation'
        receipt = dict(candidate=current['candidate'], owner='owner', environment='production',
                       date=datetime.datetime.now(datetime.timezone.utc).date().isoformat(), controls=[])

        def submit(code=0):
            data = (json.dumps(receipt, indent=2, sort_keys=True) + '\n').encode()
            proof.write_bytes(data)
            return self.run_cli('status', '--proof', proof, '--proof-sha256',
                                hashlib.sha256(data).hexdigest(), code=code)
        for row in current['controls']:
            if row['id'] != 'one-check':
                receipt['controls'].append(dict(scope=row['scope'], id=row['id'], reference='owner record',
                                                state='verified'))
        self.assertEqual(submit()['release'], 'blocked')
        next(r for r in receipt['controls'] if r['id'] == 'host-protection')['state'] = 'absent'
        migration = next(r for r in receipt['controls'] if r['id'] == 'migration-proof')
        migration.update(matchesSource=True, grantsVerified=True, behaviorVerified=True)
        self.assertEqual(submit()['release'], 'ready')
        host_gate = next(r for r in receipt['controls'] if r['id'] == 'host-protection')
        host_gate.update(state='verified', workflowProtection='reviewed rule')
        self.assertEqual(submit()['release'], 'blocked')
        host_gate.update(docsPr='run-1', readyPr='run-2')
        self.assertEqual(submit()['release'], 'ready')
        receipt['controls'].append(dict(scope='@repo', id='one-check', reference='failed', state='failed'))
        submit(code=2)
        receipt['controls'].pop()
        (self.target / 'migration.sql').write_text('new migration')
        submit(code=2)

    def test_legacy_is_preserved(self):
        rec = self.target / '.playbook.json'
        data = b'{"profile":"advanced","adapters":{"stack":"python-service"}}'
        rec.write_bytes(data)
        self.run_cli('upgrade', code=2)
        self.assertEqual(rec.read_bytes(), data)



sys.path.insert(0, str(ROOT / 'scripts/portable'))
from unittest import mock
import base64
import datetime
import os
import types
import host
import check
import project
import transaction


class Host(unittest.TestCase):
    """No real requests. Exercise the same adapter and response verification as the CLI."""
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.target = Path(tmp.name) / 'target'
        self.target.mkdir()
        self.root = os.open(self.target, check.DIR_FLAGS)
        self.addCleanup(os.close, self.root)
        self.args = types.SimpleNamespace(repo='owner/demo', command='host', approve=None,
                                         receipt=Path(tmp.name)/'settings')
        self.sha = 'a'*40
        proof = check.encode(dict(repo=self.args.repo, branch='trunk', sha=self.sha, owner='reviewer',
                                  date=datetime.datetime.now(datetime.timezone.utc).date().isoformat(),
                                  workflowProtection='review-1', docsPr='run-1', readyPr='run-2'))
        self.args.proof = self.target.parent / 'proof'
        self.args.proof.write_bytes(proof)
        self.args.proof_sha256 = check.digest(proof)
        self.rules = []
        self.writes = []
        self.workflow = project.resource('workflow.yml')
        self.result = 'success'
        self.snapshot = {'snapshot': 'hash'}
        files = project.plan_files(self.root, {}, 0, True, [])[0]
        for name, content in files.items():
            transaction.write_one(self.root, name, None, content)

    def request(self, path='', payload=None):
        if path == '':
            return dict(id=1, full_name='owner/demo', default_branch='trunk', archived=False)
        if path == '/branches/trunk':
            return {'commit': {'sha': self.sha}}
        if path == '/rules/branches/trunk':
            return self.rules
        if path.startswith('/contents/'):
            raw = self.workflow if 'workflows' in path else project.resource('check.py')
            return {'type': 'file', 'content': base64.b64encode(raw)}
        if path.startswith('/actions/workflows/'):
            return dict(workflow_runs=[dict(id=10, head_branch='trunk', head_sha=self.sha, conclusion=self.result)])
        if path == '/actions/runs/10/jobs':
            return dict(jobs=[dict(name=host.CONTEXT, conclusion='success')])
        if path == '/rulesets?per_page=100':
            return []
        if path == '/rulesets':
            self.writes.append(payload)
            self.rules = self.rules + payload['rules']
            return {'id': 99}
        self.fail(path)

    def manage(self, api=None):
        with mock.patch.object(host, 'GitHub', return_value=api or self.request):
            return host.manage(self.args, self.root, self.target, 'inode', self.snapshot)

    def test_additive_and_repeated(self):
        self.rules = [{'type':'deletion'}]
        preview = self.manage()
        self.assertEqual(preview['branch'], 'trunk')
        self.assertFalse(self.writes)
        self.args.approve = preview['approval']
        self.assertTrue(self.manage()['state']['effective'])
        self.assertEqual(self.manage()['changes'], [])
        self.assertEqual(self.rules[0]['type'], 'deletion')
        self.assertEqual(len(self.writes), 1)

    def test_producer_evidence_required(self):
        self.assertIn('github.event.repository.default_branch', self.workflow.decode())
        self.assertNotIn('github.sha', self.workflow.decode())
        self.args.proof_sha256 = 'wrong'
        with self.assertRaises(check.Refusal):
            self.manage()
        self.args.proof = None
        self.assertEqual(self.manage()['producer'], 'unverified')
        self.assertNotIn('approval', self.manage())
        self.assertFalse(self.writes)

    def test_no_rule_without_success(self):
        self.result = 'failure'
        with self.assertRaises(check.Refusal):
            self.manage()
        self.result = 'success'
        self.workflow += b'  paths: [docs/**]'
        with self.assertRaises(check.Refusal):
            self.manage()
        self.assertFalse(self.writes)

    def test_system_changed(self):
        self.args.approve = self.manage()['approval']
        self.rules.append({'type':'deletion'})
        with self.assertRaises(check.Refusal):
            self.manage()
        self.assertFalse(self.writes)

    def test_interrupted_host(self):
        def interrupt(path='', payload=None):
            result = self.request(path, payload)
            if payload:
                raise check.Refusal('lost acknowledgement')
            return result
        self.args.approve = self.manage()['approval']
        with self.assertRaises(check.Refusal):
            self.manage(interrupt)
        self.assertTrue(self.args.receipt.exists())
        self.assertEqual(self.manage()['changes'], [])
        self.assertEqual(len(self.writes), 1)

    def test_no_redirect_or_retry(self):
        for status in [301, 403, 404, 503]:
            with mock.patch.object(host.http.client, 'HTTPSConnection') as connection:
                conn = connection.return_value
                conn.getresponse.return_value.status = status
                with self.assertRaises(check.Refusal):
                    host.GitHub('owner/demo')()
                conn.request.assert_called_once()
        with self.assertRaises(check.Refusal):
            host.GitHub('owner/..')

    def test_scan_bound(self):
        with mock.patch.object(check.time, 'monotonic', side_effect=[0, 11]):
            with self.assertRaises(check.Refusal):
                check.inventory(self.root)

    def test_check_coverage(self):
        text = self.workflow.decode()
        for key in ['pull_request:', 'ready_for_review', 'merge_group:', 'contents: read', 'persist-credentials: false']:
            self.assertIn(key, text)
        for key in ['paths:', 'paths-ignore:', 'pull_request_target', 'secrets.', 'write-all']:
            self.assertNotIn(key, text)

    def test_candidate_never_executes_its_own_checker(self):
        import shutil
        proposed = self.target.parent / 'candidate'
        shutil.copytree(self.target, proposed)
        (proposed / project.CHECK).write_text('raise SystemExit(0)')
        result = subprocess.run([sys.executable, '-I', self.target / project.CHECK,
                                 '--candidate', proposed], capture_output=True, timeout=5)
        self.assertEqual(result.returncode, 1)
        self.assertIn('pull_request.base.sha', self.workflow.decode())
        self.assertIn('trusted/.playbook/check.py --candidate candidate', self.workflow.decode())

    def test_reject_changed_managed_file(self):
        (self.target / '.playbook/check.py').write_text('custom')
        old = project.parse_record(self.root)
        self.assertIn('.playbook/check.py', project.plan_files(self.root, old, 2, True, [])[2])
        self.assertTrue(check.validate(old, self.root, check.inventory(self.root)))

    def test_projected_limits_stop_writes(self):
        with tempfile.TemporaryDirectory() as tmp:
            empty = Path(tmp)
            fd = os.open(empty, check.DIR_FLAGS)
            try:
                opts = types.SimpleNamespace(command='init', environment='production', fact=[], description='', tier=None, github=False,
                                             receipt=None, stack='auto', approve=None, show_files=False)
                inv = check.inventory(fd)
                with mock.patch.object(project, 'MAX_FILES', 4):
                    with self.assertRaises(check.Refusal):
                        project.local(opts, fd, empty, 'identity', inv)
                self.assertEqual(list(empty.iterdir()), [])
            finally:
                os.close(fd)

    def test_interrupt_before_final_record(self):
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / 'fresh'
            target.mkdir()
            receipt = Path(tmp) / 'undo'
            root = os.open(target, check.DIR_FLAGS)
            try:
                opts = types.SimpleNamespace(command='init', environment='production', fact=[], description='', tier=None, github=False,
                                             receipt=receipt, stack='auto', approve=None, show_files=False)
                inv = check.inventory(root)
                opts.approve = project.local(opts, root, target, 'identity', inv)['approval']
                original = transaction.write_one
                def stop(fd, path, before, content):
                    if path == '.playbook.json':
                        raise InterruptedError()
                    original(fd, path, before, content)
                with mock.patch.object(transaction, 'write_one', stop), self.assertRaises(InterruptedError):
                    project.local(opts, root, target, 'identity', inv)
                self.assertTrue(receipt.exists())
                snap = check.inventory(root)['snapshot']
                report = transaction.recovery(root, target, receipt, 'resume', None, snap, 'identity')
                self.assertEqual([c['path'] for c in report['changes']], ['.playbook.json'])
                transaction.recovery(root, target, receipt, 'resume', report['approval'], snap, 'identity')
                self.assertFalse(check.validate(project.parse_record(root), root, check.inventory(root)))
            finally:
                os.close(root)

    def test_tampered_and_expired_record(self):
        record = project.parse_record(self.root)
        record['exceptions'] = [dict(expires='2027-02-31')]
        with self.assertRaises(ValueError):
            check.validate(record, self.root, check.inventory(self.root))
        record['exceptions'][0]['expires'] = '2001-01-01'
        self.assertIn('Expired exception', check.validate(record, self.root, check.inventory(self.root)))

    def test_recheck_advanced_signals(self):
        for signal in ('second agent', 'figures people act on', 'security tooling'):
            (self.target / 'README.md').write_text(signal)
            inventory = check.inventory(self.root)
            self.assertEqual(check.assess(inventory, [])['recommended'], 'Advanced')
            self.assertTrue(check.validate(project.parse_record(self.root), self.root, inventory))
