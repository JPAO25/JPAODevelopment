"""Black-box REQ-005 tests. All targets are temporary, no hosted requests."""
import base64
import datetime
import errno
import fcntl
import hashlib
import json
import os
import shutil
import stat
import subprocess
import sys
import tempfile
import time
import types
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent / 'portable'))
import authority
import check
import host
import project
import transaction

ROOT = Path(__file__).resolve().parents[1]
CLI = ROOT / 'jpao'


class SignedCase(unittest.TestCase):
    def keys(self):
        for role in ('owner', 'scanner'):
            subprocess.run(['/usr/bin/ssh-keygen', '-q', '-t', 'ed25519', '-N', '', '-f', self.tmp / role],
                           check=True, timeout=5)
        self.key = lambda role: (self.tmp / (role + '.pub')).read_bytes()
        patch = mock.patch.object(authority, 'trusted_key', side_effect=self.key)
        patch.start()
        self.addCleanup(patch.stop)
        # These suites exercise Managed mode. Individual mode has its own suite.
        for module in (authority, transaction, host):
            patch = mock.patch.object(module, 'managed', return_value=True)
            patch.start()
            self.addCleanup(patch.stop)

    def sign(self, path, purpose, role='owner'):
        sig = Path(str(path) + '.sig')
        sig.unlink(missing_ok=True)
        path.chmod(0o600)
        subprocess.run(['/usr/bin/ssh-keygen', '-Y', 'sign', '-q', '-f', self.tmp / role,
                        '-n', 'jpao-' + purpose, path], check=True, timeout=5)
        sig.chmod(0o600)
        return path

    def permit(self, plan, purpose='approve', offset=0):
        start = int(time.time()) + offset
        path = self.tmp / 'authorization'
        path.write_bytes(check.encode(dict(plan=plan, issued=start, expires=start + 300)))
        return self.sign(path, purpose)


class Portable(SignedCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name).resolve()
        self.keys()
        self.target = self.tmp / "project"
        self.target.mkdir()
        self.receipt = self.tmp / "receipt"

    individual = False

    def run_cli(self, command, *args, code=0):
        if self.individual:
            cli = [CLI]
        else:
            if '--approve' in args and '--authorization' not in args and code == 0:
                args = (*args, '--authorization', self.permit(args[args.index('--approve') + 1]))
            # Managed mode with test trust roots injected from outside the package.
            # Real OpenSSH verifies every signature.
            harness = """import runpy, sys, pathlib
sys.path.insert(0, sys.argv.pop(1))
import authority
keys = pathlib.Path(sys.argv.pop(1))
authority.trusted_key = lambda role: (keys / (role + '.pub')).read_bytes()
authority.managed = lambda: True
runpy.run_path(sys.path[0] + '/__main__.py', run_name='__main__')
"""
            cli = [sys.executable, '-I', '-B', '-c', harness, ROOT / 'scripts/portable', self.tmp]
        home = self.tmp / 'home'
        home.mkdir(mode=0o700, exist_ok=True)
        env = dict(os.environ, HOME=str(home))
        result = subprocess.run([*cli, command, self.target, '--json', *args], env=env,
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
        result = self.run_cli('init', *args, '--approve', token, '--authorization', self.permit(token), code=2)
        self.assertIn('Plan changed', str(result))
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
        result = self.run_cli('init', '--receipt', self.receipt, '--approve', plan['approval'],
                              '--authorization', self.permit(plan['approval']), code=2)
        self.assertIn('conflict', str(result))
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
        result = self.run_cli('rollback', *args, '--approve', rollback['approval'],
                              '--authorization', self.permit(rollback['approval']), code=2)
        self.assertIn('Changed plan', str(result))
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
        permit = self.permit(rollback)
        saved = self.tmp / 'saved'
        for suffix in ('', '.sig'):
            Path(str(permit)+suffix).rename(str(saved)+suffix)
        self.run_cli('rollback', *opts, '--approve', rollback, '--authorization', saved)
        resume = self.run_cli('resume', *opts)['approval']
        self.run_cli('resume', *opts, '--approve', resume)
        result = self.run_cli('rollback', *opts, '--approve', rollback, '--authorization', saved, code=2)
        self.assertIn('Changed plan', str(result))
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
        (self.tmp / 'home').mkdir(mode=0o700, exist_ok=True)
        preview = subprocess.check_output([sys.executable, '-I', bundles[0], 'init', self.target, '--json'],
                                         cwd=self.tmp, env=dict(os.environ, HOME=str(self.tmp / 'home')))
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
        self.install('--description', 'offline reference manual with database')
        current = self.run_cli('status')
        proof = self.tmp / 'attestation'
        receipt = dict(candidate=current['candidate'], owner='owner', environment='production',
                       date=datetime.datetime.now(datetime.UTC).date().isoformat(), controls=[])

        def submit(code=0):
            data = (json.dumps(receipt, indent=2, sort_keys=True) + '\n').encode()
            proof.write_bytes(data)
            self.sign(proof, "evidence")
            return self.run_cli('status', '--proof', proof, '--proof-sha256',
                                hashlib.sha256(data).hexdigest(), code=code)
        for row in current['controls']:
            if row['id'] not in ('one-check', 'owner-release', 'secret-scan'):
                receipt['controls'].append(dict(scope=row['scope'], id=row['id'], reference='owner record',
                                                state='verified', registerReviewed=True, noOpenHighOrCritical=True))
        self.assertEqual(submit()['release'], 'blocked')
        next(r for r in receipt['controls'] if r['id'] == 'host-protection')['state'] = 'absent'
        migration = next(r for r in receipt['controls'] if r['id'] == 'migration-proof')
        migration.update(matchesSource=True, grantsVerified=True, behaviorVerified=True)
        self.assertEqual(submit()['release'], 'verified')
        host_gate = next(r for r in receipt['controls'] if r['id'] == 'host-protection')
        host_gate.update(state='verified', workflowProtection='reviewed rule')
        self.assertEqual(submit()['release'], 'pending_review')
        host_gate.update(docsPr='run-1', readyPr='run-2', rulesVerified=True)
        self.assertEqual(submit()['release'], 'verified')
        decision = self.permit(submit()['releasePlan'], 'release')
        self.assertEqual(self.run_cli('status', '--proof', proof, '--release-authorization', decision)['release'],
                         'authorized')
        self.sign(decision, 'approve')
        self.run_cli('status', '--proof', proof, '--release-authorization', decision, code=2)
        receipt['controls'].append(dict(scope='@repo', id='one-check', reference='failed', state='failed'))
        submit(code=2)
        receipt['controls'].pop()
        (self.target / 'migration.sql').write_text('new migration')
        submit(code=2)

    def test_verifier_uses_only_pipes(self):
        plan = 'a' * 64
        path = self.permit(plan)
        real_run = subprocess.run
        inherited = []

        def inspect(command, **options):
            self.assertEqual(command[:3], ['/usr/bin/ssh-keygen', '-Y', 'verify'])
            self.assertFalse(options.get('shell', False))
            self.assertEqual(options['env'], {})
            self.assertEqual(options['cwd'], '/')
            inherited.extend(options['pass_fds'])
            self.assertEqual(len(inherited), 2)
            for flag, fd in zip(('-f', '-s'), inherited, strict=True):
                self.assertEqual(command[command.index(flag) + 1], f'/dev/fd/{fd}')
                self.assertTrue(stat.S_ISFIFO(os.fstat(fd).st_mode))
            return real_run(command, **options)

        with (mock.patch.object(subprocess, 'run', side_effect=inspect),
              mock.patch.object(tempfile, 'TemporaryDirectory', side_effect=AssertionError('disk staging'))):
            self.assertEqual(authority.signed(path, 'approve')['plan'], plan)
        self.assertEqual(len(inherited), 2)
        for fd in inherited:
            with self.assertRaises(OSError):
                os.fstat(fd)

    def test_verifier_refuses_oversized_and_partial_input(self):
        path = self.permit('b' * 64)
        real_pipe = os.pipe
        descriptors = []

        def track_pipe():
            pair = real_pipe()
            descriptors.extend(pair)
            return pair

        with (mock.patch.object(os, 'pipe', side_effect=track_pipe),
              mock.patch.object(os, 'fpathconf', return_value=128),
              mock.patch.object(subprocess, 'run') as run,
              self.assertRaisesRegex(check.Refusal, 'oversized')):
            authority.signed(path, 'approve')
        run.assert_not_called()
        self.assertEqual(len(descriptors), 4)
        for fd in descriptors:
            with self.assertRaises(OSError) as closed:
                os.fstat(fd)
            self.assertEqual(closed.exception.errno, errno.EBADF)
        with (mock.patch.object(os, 'write', return_value=1),
              mock.patch.object(subprocess, 'run') as run,
              self.assertRaisesRegex(check.Refusal, 'Incomplete')):
            authority.signed(path, 'approve')
        run.assert_not_called()

    def test_verifier_closes_descriptors_on_timeout(self):
        path = self.permit('c' * 64)
        timeout = subprocess.TimeoutExpired('ssh-keygen', 5)
        with (mock.patch.object(subprocess, 'run', side_effect=timeout) as run,
              self.assertRaisesRegex(check.Refusal, 'OpenSSH verifier')):
            authority.signed(path, 'approve')
        for fd in run.call_args.kwargs['pass_fds']:
            with self.assertRaises(OSError):
                os.fstat(fd)

    def test_authorization_boundary(self):
        opts = ['--receipt', self.receipt]
        plan = self.run_cli('init', *opts)['approval']
        opts += ['--approve', plan]
        self.run_cli('init', *opts, code=2)
        for purpose, offset in [('approve', -3600), ('approve', 30), ('host', 0)]:
            path = self.permit(plan, purpose, offset)
            self.run_cli('init', *opts, '--authorization', path, code=2)
        path = self.permit(plan)
        self.sign(path, 'approve', 'scanner')
        self.run_cli('init', *opts, '--authorization', path, code=2)
        self.sign(path, 'approve')
        path.write_bytes(path.read_bytes() + b' ')
        self.run_cli('init', *opts, '--authorization', path, code=2)
        self.assertFalse(self.receipt.exists())
        self.assertFalse(list(self.target.iterdir()))

    def test_private_inputs_and_lock(self):
        self.tmp.chmod(0o755)
        self.run_cli('init', '--receipt', self.receipt, code=2)
        self.tmp.chmod(0o700)
        opts = ['--receipt', self.receipt]
        plan = self.run_cli('init', *opts)['approval']
        root = os.open(self.target, check.DIR_FLAGS)
        self.addCleanup(os.close, root)
        with check.directory(root, '') as root:
            fcntl.flock(root, fcntl.LOCK_EX)
            result = self.run_cli('init', *opts, '--approve', plan, '--authorization', self.permit(plan), code=2)
            self.assertIn('lock', str(result))
            fcntl.flock(root, fcntl.LOCK_UN)
        self.assertFalse(self.receipt.exists())
        self.install()
        self.receipt.chmod(0o644)
        self.run_cli('rollback', *opts, code=2)
        self.receipt.chmod(0o600)
        os.link(self.receipt, self.tmp / 'other')
        self.run_cli('rollback', *opts, code=2)

    def test_preserve_permissions_and_audit(self):
        result = self.install()
        audit = self.tmp / 'receipt.audit'
        for file in (self.receipt, audit, self.target / 'SECURITY.md'):
            self.assertEqual(stat.S_IMODE(file.stat().st_mode), 0o600)
        self.assertEqual(json.loads(audit.read_text()), result['audit'])
        self.assertNotIn(str(self.tmp), audit.read_text())
        self.assertEqual(result['audit']['outcome'], 'applied')
        manifest = self.target / '.playbook.json'
        manifest.chmod(0o640)
        self.receipt = self.tmp / 'promotion'
        self.install('--tier', 'moderate', command='promote')
        self.assertEqual(stat.S_IMODE(manifest.stat().st_mode), 0o640)
        opts = ['--receipt', self.receipt]
        plan = self.run_cli('rollback', *opts)
        manifest.chmod(0o600)
        self.assertIn('.playbook.json', self.run_cli('rollback', *opts)['conflicts'])
        self.run_cli('rollback', *opts, '--approve', plan['approval'], '--authorization',
                     self.permit(plan['approval']), code=2)
        manifest.chmod(0o640)
        self.run_cli('rollback', *opts, '--approve', plan['approval'])
        self.assertEqual(stat.S_IMODE(manifest.stat().st_mode), 0o640)

    def test_risk_register(self):
        self.install('--fact', 'accounts')
        risks = self.target / '.playbook/risk.md'
        header = risks.read_text()
        for line in ('malformed', '| access | High | Open | team | 2030-02-01 | fix | link |',
                     '| access | Critical | Open | team | 2030-02-01 | fix | link |'):
            risks.write_text(header + line + '\n')
            self.assertEqual(self.run_cli('check', code=1)['release'], 'blocked')
        risks.write_text(header + '| access | High | Closed | team | 2030-02-01 | fix | link |\n')
        self.assertEqual(self.run_cli('check')['release'], 'pending_review')
        risks.unlink()
        self.run_cli('check', code=1)

    def test_secret_redaction(self):
        for name, data in [('.env.prod', 'private-marker'), ('id_ed25519', 'private-marker'),
                           ('credentials.json', 'private-marker'), ('README.md', 'api_key=' + 'x' * 24),
                           ('github_' + 'pat_' + 'x'*48, 'private-filename-canary')]:
            path = self.target / name
            path.write_text(data)
            result = self.run_cli('init')
            self.assertTrue(result['sensitive'])
            self.assertNotIn(name, str(result))
            self.assertNotIn(data, str(result))
            path.unlink()

    def test_independent_scanner(self):
        self.install('--fact', 'money')
        current = self.run_cli('status')
        scan = self.tmp / 'scan'
        today = datetime.datetime.now(datetime.UTC).date().isoformat()
        doc = dict(candidate=current['candidate'], date=today, source='passed', history='passed',
                   artifacts='passed', complete=True, scanner='approved tool', findings=0, manifestSha256='f'*64)
        scan.write_bytes(check.encode(doc))
        self.sign(scan, 'scan')
        self.run_cli('status', '--scan', scan, code=2)
        self.sign(scan, 'scan', 'scanner')
        self.assertEqual(next(row for row in self.run_cli('status', '--scan', scan)['controls']
                              if row['id'] == 'secret-scan')['state'], 'verified')
        for override in (dict(complete=False), dict(findings=1), dict(date='2000-01-01'), dict(history='skipped'),
                         dict(candidate='other'), dict(artifacts='missing')):
            scan.write_bytes(check.encode({**doc, **override}))
            self.sign(scan, 'scan', 'scanner')
            self.assertEqual(self.run_cli('status', '--scan', scan)['release'], 'blocked')

    def test_provenance_precedes_publication(self):
        flow = (ROOT / '.github/workflows/release.yml').read_text()
        build, publish = flow.split('\n  release:\n')
        self.assertNotIn(': write', build)
        # Retrying just publication must consume the successful build's original artifact.
        self.assertIn('artifact: release-${{ github.run_attempt }}', build)
        self.assertIn('name: release-${{ github.run_attempt }}', build)
        self.assertIn('name: ${{ needs.build.outputs.artifact }}', publish)
        self.assertNotIn('github.run_attempt', publish)
        self.assertIn('id-token: write', publish)
        self.assertNotIn('scripts/selftest.sh', publish)
        self.assertLess(publish.index('test "$EXPECTED" = "$digest"'), publish.index('actions/attest@'))
        self.assertRegex(flow, r'uses: actions/attest@[a-f0-9]{40} ')
        self.assertLess(flow.index('actions/attest@'), flow.index('gh release create'))
        for asset in ('dist/*.skill', 'dist/jpao.pyz', 'dist/jpao.pyz.sha256'):
            self.assertIn(asset, flow.split('subject-path: |')[1].split('      - name:')[0].split())
        self.assertIn('github.triggering_actor == github.repository_owner', flow)
        self.assertNotIn('id-token: write', (ROOT / '.github/workflows/check.yml').read_text())


    def test_partial_rollback_still_requires_clearance(self):
        self.install('--github')
        (self.target / transaction.WORKFLOW).unlink()
        opts = ['--receipt', self.receipt]
        plan = self.run_cli('rollback', *opts)
        self.assertIn(transaction.WORKFLOW, plan['completed'])
        self.assertTrue(plan['requiresClearance'])
        token = plan['approval']
        self.run_cli('rollback', *opts, '--approve', token, '--authorization', self.permit(token), code=2)
        self.assertTrue((self.target / project.CHECK).exists())
        self.assertFalse((self.tmp / 'receipt.used-0').exists())

    def test_clearance_before_rollback(self):
        self.install('--github')
        opts = ['--receipt', self.receipt]
        plan = self.run_cli('rollback', *opts)
        self.assertTrue(plan['requiresClearance'])
        token = plan['approval']
        opts += ['--approve', token, '--authorization', self.permit(token)]
        self.run_cli('rollback', *opts, code=2)
        workflow = self.target / transaction.WORKFLOW
        before = self.run_cli('status')['snapshot']
        proof = self.tmp / 'retirement'
        for state, age, expected in [('active', 0, 2), ('unknown', 0, 2), ('removed', 901, 2), ('removed', 0, 0)]:
            proof.write_bytes(check.encode(dict(plan=token, issued=int(time.time()) - age,
                                                requirements=state, reference='settings readback')))
            self.sign(proof, 'retire')
            self.run_cli('rollback', *opts, '--proof', proof, code=expected)
            if expected:
                self.assertEqual(before, self.run_cli('status')['snapshot'])
                self.assertTrue(workflow.exists())
        self.assertFalse(workflow.exists())

    def test_resume_requires_safe_inputs_and_final_validation(self):
        (self.target / '.playbook').mkdir()
        (self.target / '.playbook/risk.md').write_text(check.RISK_HEADER)
        self.install('--fact', 'accounts')
        opts = ['--receipt', self.receipt]
        output = self.target / 'SECURITY.md'
        output.unlink()
        warning = self.target / '.env.local'
        warning.write_text('private-canary')
        self.run_cli('resume', *opts, code=2)
        warning.unlink()
        warning.symlink_to(self.tmp)
        self.run_cli('resume', *opts, code=2)
        warning.unlink()
        git = self.target / '.git'
        git.mkdir()
        (git / 'HEAD').write_text('0'*40)
        self.run_cli('resume', *opts, code=2)
        (git / 'HEAD').unlink()
        self.assertFalse(output.exists())
        # An existing project-owned register is outside the receipt.
        plan = self.run_cli('resume', *opts)
        self.run_cli('resume', *opts, '--approve', plan['approval'])
        (self.target / '.playbook/risk.md').write_text('invalid register')
        plan = self.run_cli('resume', *opts)
        self.assertFalse(plan['changes'])
        result = self.run_cli('resume', *opts, '--approve', plan['approval'], '--authorization',
                              self.permit(plan['approval']), code=1)
        self.assertEqual(result['audit']['outcome'], 'incomplete')

    def test_trusted_first_workflow(self):
        self.install()
        base = self.tmp / 'base'
        shutil.copytree(self.target, base)
        self.receipt = self.tmp / 'second'
        self.install('--github', command='upgrade')
        def verdict():
            return subprocess.run([sys.executable, '-I', base / project.CHECK,
                                   '--candidate', self.target], capture_output=True, timeout=5)
        self.assertEqual(verdict().returncode, 0)
        for name in (transaction.WORKFLOW, project.CHECK):
            with self.subTest(control=name):
                original = (self.target / name).read_bytes()
                manifest = self.target / transaction.RECORD
                raw = manifest.read_bytes()
                record = json.loads(raw)
                altered = original + b'\n# inert revision\n'
                record['files'][name]['base'] = check.digest(altered)
                manifest.write_bytes(check.encode(record))
                for prefix in ('', project.BASE):
                    (self.target / (prefix + name)).write_bytes(altered)
                self.assertEqual(verdict().returncode, 1)
                for prefix in ('', project.BASE):
                    (self.target / (prefix + name)).write_bytes(original)
                manifest.write_bytes(raw)


    def test_legacy_is_preserved(self):
        rec = self.target / '.playbook.json'
        data = b'{"profile":"advanced","adapters":{"stack":"python-service"}}'
        rec.write_bytes(data)
        self.run_cli('upgrade', code=2)
        self.assertEqual(rec.read_bytes(), data)


class Host(SignedCase):
    """No real requests. Exercise the same adapter and response verification as the CLI."""
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name).resolve()
        self.keys()
        self.target = self.tmp / 'target'
        self.target.mkdir()
        self.root = os.open(self.target, check.DIR_FLAGS)
        self.addCleanup(os.close, self.root)
        self.args = types.SimpleNamespace(repo='owner/demo', command='host', approve=None,
                                         receipt=self.tmp/'settings', authorization=None)
        self.sha = 'a'*40
        proof = check.encode(dict(repo=self.args.repo, branch='trunk', sha=self.sha, owner='reviewer', repositoryId=1, profile='Foundation', eligibleReviewer=True,
                                  date=datetime.datetime.now(datetime.UTC).date().isoformat(),
                                  workflowProtection='review-1', docsPr='run-1', readyPr='run-2'))
        self.args.supplier = self.tmp / 'supplier'
        self.args.supplier.write_bytes(check.encode(dict(repo=self.args.repo, origin='https://api.github.com',
            date=datetime.datetime.now(datetime.UTC).date().isoformat())))
        self.sign(self.args.supplier, 'supplier')
        self.args.proof = self.target.parent / 'proof'
        self.args.proof.write_bytes(proof)
        self.sign(self.args.proof, 'host')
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
            return {'name': 'trunk', 'commit': {'sha': self.sha}}
        if path == '/rules/branches/trunk':
            return self.rules
        if path.startswith('/contents/.playbook.json'):
            return {'type': 'file', 'content': base64.b64encode((self.target / '.playbook.json').read_bytes())}
        if path.startswith('/contents/'):
            raw = self.workflow if 'workflows' in path else project.resource('check.py')
            return {'type': 'file', 'content': base64.b64encode(raw)}
        if path.startswith('/actions/workflows/'):
            return dict(workflow_runs=[dict(id=10, head_branch='trunk', head_sha=self.sha, conclusion=self.result)])
        if path == '/actions/runs/10/jobs':
            return dict(jobs=[dict(name=host.CONTEXT, conclusion='success')])
        if path == '/rulesets?per_page=100':
            return []
        if path == '/rulesets/99':
            return dict(self.writes[-1], id=99)
        if path == '/rulesets':
            self.writes.append(payload)
            self.rules = self.rules + [dict(r, ruleset_id=99) for r in payload['rules']]
            return {'id': 99}
        self.fail(path)

    def manage(self, api=None):
        if self.args.approve:
            self.args.authorization = self.permit(self.args.approve)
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
        self.args.command, self.args.approve = 'host-rollback', None
        self.assertEqual(self.manage()['settings'], preview['settings'])

    def test_individual_uses_github_sign_in(self):
        """ADR-0007 Individual: no signed supplier, evidence or authorization files."""
        self.args.supplier = self.args.proof = self.args.proof_sha256 = self.args.receipt = None
        home = self.tmp / 'home'
        home.mkdir(mode=0o700)
        with (mock.patch.object(host, 'managed', return_value=False),
              mock.patch.object(transaction, 'managed', return_value=False),
              mock.patch.object(authority, 'managed', return_value=False),
              mock.patch.dict(os.environ, HOME=str(home)),
              mock.patch.object(host, 'GitHub', return_value=self.request)):
            preview = host.manage(self.args, self.root, self.target, 'inode', self.snapshot)
            self.assertEqual(preview['producer'], 'checked from GitHub')
            self.assertFalse(self.writes)
            self.args.approve = preview['approval']
            done = host.manage(self.args, self.root, self.target, 'inode', self.snapshot)
        self.assertTrue(done['applied'])
        self.assertEqual(len(self.writes), 1)
        self.assertTrue(Path(preview['receipt']).is_relative_to(home / '.jpao' / 'receipts'))
        self.assertTrue(Path(preview['receipt']).exists())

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

    def test_strict_protection(self):
        rules = host.desired('trunk', 2)['rules']
        self.assertTrue(host.effective(rules, 2))
        for rule in rules:
            for key in rule.get('parameters', {}):
                with self.subTest(key=key), mock.patch.dict(rule['parameters'], {key: [] if key == 'required_status_checks' else False}):
                    self.assertFalse(host.effective(rules, 2))
        self.assertFalse(host.effective(host.desired('trunk', 0)['rules'], 2))
        self.assertFalse(host.effective(rules[1:], 2))

    def test_readback_mismatch(self):
        def incomplete(path='', payload=None):
            data = self.request(path, payload)
            if path == '/rulesets/99':
                data['bypass_actors'] = [{'actor_type': 'RepositoryRole'}]
            return data
        self.args.approve = self.manage()['approval']
        with self.assertRaises(check.Refusal):
            self.manage(incomplete)
        self.assertEqual(len(self.writes), 1)
        self.assertEqual(json.loads((self.tmp / 'settings.audit').read_text())['outcome'], 'interrupted')
        self.args.approve = None
        with self.assertRaises(check.Refusal):
            self.manage(incomplete)

    def test_supplier_before_requests(self):
        api = mock.Mock()
        valid = self.args.supplier
        for command in ('host', 'host-rollback'):
            self.args.command = command
            self.args.supplier = None
            with self.assertRaises(check.Refusal):
                self.manage(api)
            self.args.supplier = valid
            for repo, date in (('other/repo', datetime.datetime.now(datetime.UTC).date().isoformat()),
                               (self.args.repo, '2000-01-01')):
                valid.write_bytes(check.encode(dict(origin='https://api.github.com', repo=repo, date=date)))
                self.sign(valid, 'supplier')
                with self.assertRaises(check.Refusal):
                    self.manage(api)
        api.assert_not_called()

    def test_remote_profile_mismatch(self):
        def advanced(path='', payload=None):
            if path.startswith('/contents/.playbook.json'):
                remote = project.parse_record(self.root)
                remote['profile'] = 'advanced'
                return dict(type='file', content=base64.b64encode(check.encode(remote)))
            return self.request(path, payload)
        with self.assertRaisesRegex(check.Refusal, 'record'):
            self.manage(advanced)
        self.assertFalse(self.writes)

    def test_generation_limit(self):
        old = project.parse_record(self.root)
        old['values']['TEST'] = 'x' * 40000
        before = check.encode(old)
        (self.target / transaction.RECORD).write_bytes(before)
        with mock.patch.object(project, 'MAX_FILE', len(before) + 1):
            self.assertEqual(project.plan_files(self.root, old, 0, True, [])[0][transaction.RECORD], before)
            with self.assertRaisesRegex(check.Refusal, 'per-file'):
                project.plan_files(self.root, old, 2, True, [])
        self.assertEqual((self.target / transaction.RECORD).read_bytes(), before)
        self.assertFalse(self.args.receipt.exists())

    def test_exclusive_publish(self):
        path = self.target / 'new'
        path.write_text('unrelated')
        temp = self.target / 'staged'
        temp.write_text('new')
        with self.assertRaises(check.Refusal):
            transaction.publish_new(self.root, 'staged', 'new')
        self.assertEqual(path.read_text(), 'unrelated')
        transaction.publish_new(self.root, 'staged', 'published')
        self.assertFalse(temp.exists())
        self.assertEqual((self.target / 'published').stat().st_nlink, 1)

    def test_final_read_budget(self):
        elapsed = [0]
        real_revision = check.revision
        def slow(fd):
            elapsed[0] = 11
            return real_revision(fd)
        with mock.patch.object(check.time, 'monotonic', side_effect=lambda: elapsed[0]), \
                mock.patch.object(check, 'revision', slow), self.assertRaises(check.Refusal):
            check.inventory(self.root)
        self.assertFalse(self.args.receipt.exists())


    def test_wrong_branch(self):
        def changed(path='', payload=None):
            data = self.request(path, payload)
            if path == '/branches/trunk':
                data['name'] = 'other'
            return data
        with self.assertRaises(check.Refusal):
            self.manage(changed)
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
        with (mock.patch.object(check.time, 'monotonic', side_effect=[0, 11]),
              self.assertRaises(check.Refusal)):
            check.inventory(self.root)

    def test_check_coverage(self):
        text = self.workflow.decode()
        for key in ['pull_request:', 'ready_for_review', 'merge_group:', 'contents: read', 'persist-credentials: false']:
            self.assertIn(key, text)
        for key in ['paths:', 'paths-ignore:', 'pull_request_target', 'secrets.', 'write-all']:
            self.assertNotIn(key, text)

    def test_candidate_never_executes_its_own_checker(self):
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
                with mock.patch.object(project, 'MAX_FILES', 4), self.assertRaises(check.Refusal):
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
                opts.authorization = self.permit(opts.approve)
                original = transaction.write_one
                def stop(fd, path, before, content, *modes):
                    if path == '.playbook.json':
                        raise InterruptedError()
                    original(fd, path, before, content, *modes)
                with mock.patch.object(transaction, 'write_one', stop), self.assertRaises(InterruptedError):
                    project.local(opts, root, target, 'identity', inv)
                self.assertTrue(receipt.exists())
                report = transaction.recovery(root, target, receipt, 'resume', None, 'identity')
                self.assertEqual([c['path'] for c in report['changes']], ['.playbook.json'])
                transaction.recovery(root, target, receipt, 'resume', report['approval'], 'identity', self.permit(report['approval']))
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


class Individual(unittest.TestCase):
    """ADR-0007 Individual mode: the confirmed plan ID is the approval, receipts are automatic."""
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name).resolve()
        self.home = self.tmp / 'home'
        self.home.mkdir(mode=0o700)
        self.target = self.tmp / 'project'
        self.target.mkdir()

    def run_cli(self, command, *args, code=0):
        result = subprocess.run([CLI, command, self.target, '--json', *args], env=dict(os.environ, HOME=str(self.home)),
                                stdin=subprocess.DEVNULL, text=True, capture_output=True, timeout=10)
        self.assertEqual(result.returncode, code, result.stderr + result.stdout[:600])
        return json.loads(result.stdout)

    @unittest.skipIf(authority.managed(), 'This machine is provisioned for Managed mode')
    def test_install_rollback_without_keys(self):
        plan = self.run_cli('init', '--github')
        receipt = Path(plan['receipt'])
        self.assertTrue(receipt.is_relative_to(self.home / '.jpao' / 'receipts'))
        self.assertFalse((self.home / '.jpao').exists(), 'A preview creates nothing')
        self.run_cli('init', '--github', '--approve', 'f' * 64, code=2)
        self.assertFalse(list(self.target.iterdir()))
        done = self.run_cli('init', '--github', '--approve', plan['approval'])
        self.assertTrue(done['applied'])
        self.assertEqual(done['installation'], 'complete')
        self.assertEqual(stat.S_IMODE(receipt.stat().st_mode), 0o600)
        self.assertEqual(stat.S_IMODE(receipt.parent.stat().st_mode), 0o700)
        self.assertTrue((self.target / transaction.WORKFLOW).exists())
        undo = self.run_cli('rollback', '--receipt', receipt)
        self.assertTrue(undo['requiresClearance'])
        self.run_cli('rollback', '--receipt', receipt, '--approve', undo['approval'])
        self.assertFalse((self.target / transaction.WORKFLOW).exists())
        self.assertFalse((self.target / project.CHECK).exists())

    @unittest.skipIf(authority.managed(), 'This machine is provisioned for Managed mode')
    def test_shared_receipt_folder_refused(self):
        (self.home / '.jpao').mkdir(mode=0o755)
        plan = self.run_cli('init')
        self.run_cli('init', '--approve', plan['approval'], code=2)
        self.assertFalse(list(self.target.iterdir()))
