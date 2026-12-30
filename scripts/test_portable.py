"""The jpao command, as a black box, and the project-side checker it installs.

Runs `./jpao` (the Rust engine, ADR-0006) unless JPAO_CLI names another build, such
as a release binary. All targets are temporary, no hosted requests: GitHub behaviour
is tested in the engine's own unit tests with a fake GitHub.
"""
import datetime
import fcntl
import json
import os
import shutil
import stat
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
TEMPLATES = ROOT / 'engine/templates'
sys.path.insert(0, str(TEMPLATES))
import check  # the project-side checker, .playbook/check.py

CLI = Path(os.environ.get('JPAO_CLI', ROOT / 'jpao'))
RECORD = '.playbook.json'
WORKFLOW = '.github/workflows/playbook.yml'
CHECK = '.playbook/check.py'
BASE = '.playbook/base/'


class Portable(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name).resolve()
        self.target = self.tmp / "project"
        self.target.mkdir()
        self.receipt = self.tmp / "receipt"

    def run_cli(self, command, *args, code=0):
        home = self.tmp / 'home'
        home.mkdir(mode=0o700, exist_ok=True)
        env = dict(os.environ, HOME=str(home))
        result = subprocess.run([CLI, command, self.target, '--json', *args], env=env,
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

    def test_policy_languages(self):
        """REQ-005 AC-4: the report's examples, said in another language, get the same tier for the same reasons, or a question."""
        examples = {
            'offline reference manual': ['manual de referencia sin conexión', 'manuel de référence hors ligne', 'manual de referência offline', 'Referenzhandbuch: ein Handbuch ohne Netz', 'manuale di riferimento offline'],
            'UI prototype': ['prototipo de interfaz', "prototype d'interface", 'protótipo de interface', 'Prototyp einer Oberfläche', 'prototipo di interfaccia'],
            'public service storing account details': ['servicio público que guarda datos de cuentas', 'service public qui stocke le détail des comptes', 'serviço público que guarda dados de contas', 'öffentlicher Dienst, der Benutzerkonten speichert', 'servizio pubblico che conserva i dettagli degli account'],
            'authentication for real users': ['autenticación para usuarios reales', 'authentification pour des utilisateurs réels', 'autenticação para usuários reais', 'Authentifizierung für echte Nutzer', 'autenticazione per utenti reali'],
            'personal information': ['información personal', 'informations personnelles', 'informações pessoais', 'persönliche Informationen', 'informazioni personali'],
            'moves funds': ['mueve fondos', 'transfère des fonds', 'movimenta fundos', 'bewegt Geld', 'trasferisce fondi'],
            'sensitive financial records': ['registros financieros sensibles', 'données financières sensibles', 'registros financeiros sensíveis', 'sensible Finanzdaten', 'documenti finanziari sensibili'],
            'health records': ['historiales médicos', 'dossiers médicaux', 'registros de saúde', 'Gesundheitsakten', 'cartelle cliniche'],
            'privileged scheduling agent': ['agente privilegiado que programa tareas', 'agent privilégié de planification', 'agente privilegiado de agendamento', 'privilegierter Agent für Termine', 'agente privilegiato di pianificazione'],
            'multi-agent build': ['desarrollo con varios agentes', 'développement avec plusieurs agents', 'desenvolvimento com vários agentes', 'Entwicklung mit mehreren Agenten', 'sviluppo con più agenti'],
            'figures people act on': ['cifras con las que la gente actúa', 'chiffres sur lesquels les gens agissent', 'números com base nos quais as pessoas agem', 'Zahlen, nach denen Menschen handeln', 'numeri in base ai quali le persone agiscono'],
            'security tooling': ['herramientas de seguridad', 'outils de sécurité', 'ferramentas de segurança', 'Sicherheitswerkzeuge', 'strumenti di sicurezza'],
            'card payments': ['pagos con tarjeta', 'paiements par carte', 'pagamentos com cartão', 'Kartenzahlungen', 'pagamenti con carta']}
        for english, others in examples.items():
            want = self.run_cli('recommend', '--description', english)
            for goal in others:
                with self.subTest(goal=goal):
                    got = self.run_cli('recommend', '--description', goal)
                    self.assertEqual(got['recommended'], want['recommended'])
                    if want['recommended'] != 'Foundation':   # there it may ask: only English words settle on low risk
                        self.assertEqual([got[k] for k in ('reasons', 'questions', 'confidence')],
                                         [want[k] for k in ('reasons', 'questions', 'confidence')])
        for goal, profile in [
                ('Banküberweisungen', 'Advanced'), ('Zahlungsabwicklung', 'Advanced'), ('Kreditkarten', 'Advanced'),
                ('cobros con tarjeta de crédito', 'Advanced'), ("transferts d'argent", 'Advanced'),
                ('trasferimenti di denaro', 'Advanced'), ('cartão de crédito', 'Advanced'),
                ('historial clínico', 'Advanced'), ('cartella clinica', 'Advanced'), ('informação de saúde', 'Advanced'),
                ('Nutzerkonten', 'Moderate'), ('données à caractère personnel', 'Moderate'),
                ('dados do usuário', 'Moderate'), ('base de datos en producción', 'Moderate')]:
            with self.subTest(goal=goal):
                self.assertEqual(self.run_cli('recommend', '--description', goal)['recommended'], profile)
        # Ordinary sentences, and languages it doesn't know: no tier raised, and it still asks.
        for goal in (
                'Eine Erzählung für Kinder', 'Markdown-Aufzählung formatieren', 'Zählung der Vögel im Garten',
                'Anmeldung zum Sommerfest', 'bezahlbar wohnen', 'Una función que cuenta palabras',
                'Tener en cuenta el formato', 'Este projeto conta a história', 'Transferência de arquivos entre pastas',
                'transferencia de calor', 'El módulo es autónomo', 'Le module est autonome, sans dépendances',
                'connexion des modules', 'ser paciente con el compilador', 'mapa de servicios públicos',
                'Prototyp einer Oberfläche', 'betalingen met een kaart', 'Prototyp för kortbetalningar',
                'カード決済', 'оплата картой'):
            with self.subTest(goal=goal):
                got = self.run_cli('recommend', '--description', goal)
                self.assertEqual((got['recommended'], got['confidence']), ('Foundation', 'low'))
                self.assertTrue(got['questions'])
        # Project files are read in English only: a name or a link to a translation changes nothing.
        (self.target / 'README.md').write_text('[Dokumentation](docs/de) por Manuel Ruiz. Transferencias bancarias.')
        got = self.run_cli('recommend')
        self.assertEqual(got['recommended'], 'Foundation')
        self.assertTrue(got['questions'])

    def test_stale_plan(self):
        args = ['--receipt', self.receipt]
        token = self.run_cli('init', *args)['approval']
        (self.target / 'README.md').write_text('Changed')
        result = self.run_cli('init', *args, '--approve', token, code=2)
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
        result = self.run_cli('init', '--receipt', self.receipt, '--approve', plan['approval'], code=2)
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
        result = self.run_cli('rollback', *args, '--approve', rollback['approval'], code=2)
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
        self.run_cli('rollback', *opts, '--approve', rollback)
        resume = self.run_cli('resume', *opts)['approval']
        self.run_cli('resume', *opts, '--approve', resume)
        result = self.run_cli('rollback', *opts, '--approve', rollback, code=2)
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

    def test_evidence(self):
        self.install('--description', 'offline reference manual with database')
        current = self.run_cli('status')
        owner = next(r for r in current['controls'] if r['id'] == 'owner-release')
        self.assertEqual(owner['source'], 'github-environment')
        evidence = self.tmp / 'evidence.json'
        record = dict(candidate=current['candidate'], owner='owner', environment='production',
                      date=datetime.datetime.now(datetime.UTC).date().isoformat(), controls=[])

        def submit(code=0):
            evidence.write_text(json.dumps(record))
            return self.run_cli('status', '--evidence', evidence, code=code)
        for row in current['controls']:
            if row['id'] not in ('one-check', 'owner-release'):
                record['controls'].append(dict(scope=row['scope'], id=row['id'], reference='CI run 42',
                                               state='verified', registerReviewed=True, noOpenHighOrCritical=True))
        self.assertEqual(submit()['release'], 'blocked')
        next(r for r in record['controls'] if r['id'] == 'host-protection')['state'] = 'absent'
        migration = next(r for r in record['controls'] if r['id'] == 'migration-proof')
        migration.update(matchesSource=True, grantsVerified=True, behaviorVerified=True)
        report = submit()
        self.assertEqual(report['release'], 'verified')
        self.assertIn('production environment', report['next'])
        host_gate = next(r for r in record['controls'] if r['id'] == 'host-protection')
        host_gate.update(state='verified', workflowProtection='reviewed rule')
        self.assertEqual(submit()['release'], 'pending_review')
        host_gate.update(docsPr='run-1', readyPr='run-2', rulesVerified=True)
        self.assertEqual(submit()['release'], 'verified')
        record['controls'].append(dict(scope='@repo', id='owner-release', reference='x', state='verified'))
        submit(code=2)
        record['controls'].pop()
        record['candidate'] = 'other'
        submit(code=2)
        record['candidate'] = current['candidate']
        (self.target / 'migration.sql').write_text('new migration')
        submit(code=2)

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
            result = self.run_cli('init', *opts, '--approve', plan, code=2)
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
        self.run_cli('rollback', *opts, '--approve', plan['approval'], code=2)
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
        for asset in ('dist/*.skill', 'dist/jpao-*', 'dist/jpao.sha256'):
            self.assertIn(asset, flow.split('subject-path: |')[1].split('      - name:')[0].split())
        # Every job is the owner's, from main, with the word typed.
        self.assertEqual(flow.count('github.triggering_actor == github.repository_owner'), 3)
        for platform in ('linux-x86_64', 'linux-arm64', 'macos-arm64', 'macos-x86_64'):
            self.assertIn(f'name: {platform}', flow)
        # Native builds are proven before anything is published.
        self.assertLess(flow.index('JPAO_CLI="$PWD/jpao-$NAME"'), flow.index('\n  build:\n'))
        self.assertNotIn('id-token: write', (ROOT / '.github/workflows/check.yml').read_text())


    def test_rollback_flags_hosted_ci(self):
        self.install('--github')
        opts = ['--receipt', self.receipt]
        plan = self.run_cli('rollback', *opts)
        self.assertTrue(plan['requiresClearance'])
        self.assertIn('GitHub rule', plan['next'])
        self.run_cli('rollback', *opts, '--approve', plan['approval'])
        self.assertFalse((self.target / WORKFLOW).exists())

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
        result = self.run_cli('resume', *opts, '--approve', plan['approval'], code=1)
        self.assertEqual(result['audit']['outcome'], 'incomplete')

    def test_trusted_first_workflow(self):
        self.install()
        base = self.tmp / 'base'
        shutil.copytree(self.target, base)
        self.receipt = self.tmp / 'second'
        self.install('--github', command='upgrade')
        def verdict():
            return subprocess.run([sys.executable, '-I', base / CHECK,
                                   '--candidate', self.target], capture_output=True, timeout=5)
        self.assertEqual(verdict().returncode, 0)
        for name in (WORKFLOW, CHECK):
            with self.subTest(control=name):
                original = (self.target / name).read_bytes()
                manifest = self.target / RECORD
                raw = manifest.read_bytes()
                record = json.loads(raw)
                altered = original + b'\n# inert revision\n'
                record['files'][name]['base'] = check.digest(altered)
                manifest.write_bytes(check.encode(record))
                for prefix in ('', BASE):
                    (self.target / (prefix + name)).write_bytes(altered)
                self.assertEqual(verdict().returncode, 1)
                for prefix in ('', BASE):
                    (self.target / (prefix + name)).write_bytes(original)
                manifest.write_bytes(raw)


    def test_legacy_is_preserved(self):
        rec = self.target / '.playbook.json'
        data = b'{"profile":"advanced","adapters":{"stack":"python-service"}}'
        rec.write_bytes(data)
        self.run_cli('upgrade', code=2)
        self.assertEqual(rec.read_bytes(), data)


class Checker(unittest.TestCase):
    """The project-side checker (.playbook/check.py), which projects and their CI run with Python."""
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name).resolve()
        self.target = self.tmp / 'target'
        self.target.mkdir()
        home = self.tmp / 'home'
        home.mkdir(mode=0o700)
        self.env = dict(os.environ, HOME=str(home))
        self.jpao('init', '--github', '--approve', self.jpao('init', '--github')['approval'])
        self.root = os.open(self.target, check.DIR_FLAGS)
        self.addCleanup(os.close, self.root)
        self.workflow = (TEMPLATES / 'workflow.yml').read_bytes()

    def jpao(self, *args):
        out = subprocess.run([CLI, args[0], self.target, '--json', *args[1:]], env=self.env,
                             capture_output=True, text=True, timeout=10)
        return json.loads(out.stdout)

    def record(self):
        return json.loads((self.target / RECORD).read_text())

    def test_installed_copies_match_templates(self):
        self.assertEqual((self.target / CHECK).read_bytes(), (TEMPLATES / 'check.py').read_bytes())
        self.assertEqual((self.target / WORKFLOW).read_bytes(), self.workflow)
        self.assertFalse(check.validate(self.record(), self.root, check.inventory(self.root)))

    def test_final_read_budget(self):
        elapsed = [0]
        real_revision = check.revision
        def slow(fd):
            elapsed[0] = 11
            return real_revision(fd)
        with mock.patch.object(check.time, 'monotonic', side_effect=lambda: elapsed[0]), \
                mock.patch.object(check, 'revision', slow), self.assertRaises(check.Refusal):
            check.inventory(self.root)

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
        (proposed / CHECK).write_text('raise SystemExit(0)')
        result = subprocess.run([sys.executable, '-I', self.target / CHECK,
                                 '--candidate', proposed], capture_output=True, timeout=5)
        self.assertEqual(result.returncode, 1)
        self.assertIn('pull_request.base.sha', self.workflow.decode())
        self.assertIn('trusted/.playbook/check.py --candidate candidate', self.workflow.decode())

    def test_reject_changed_managed_file(self):
        (self.target / '.playbook/check.py').write_text('custom')
        self.assertIn('.playbook/check.py', self.jpao('upgrade', '--tier', 'advanced')['conflicts'])
        self.assertTrue(check.validate(self.record(), self.root, check.inventory(self.root)))

    def test_tampered_and_expired_record(self):
        record = self.record()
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
            self.assertTrue(check.validate(self.record(), self.root, inventory))

    def test_projected_limits_stop_writes(self):
        empty = self.tmp / 'crowded'
        empty.mkdir()
        for i in range(11995):
            (empty / f'f{i}').touch()
        out = subprocess.run([CLI, 'init', empty, '--json'], env=self.env, capture_output=True, text=True, timeout=30)
        self.assertEqual(out.returncode, 2)
        self.assertIn('exceed discovery limits', out.stdout)


class AutomaticReceipt(unittest.TestCase):
    """ADR-0007: the confirmed plan ID is the approval and receipts are automatic."""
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

    def test_install_and_rollback(self):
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
        self.assertTrue((self.target / WORKFLOW).exists())
        undo = self.run_cli('rollback', '--receipt', receipt)
        self.assertTrue(undo['requiresClearance'])
        self.run_cli('rollback', '--receipt', receipt, '--approve', undo['approval'])
        self.assertFalse((self.target / WORKFLOW).exists())
        self.assertFalse((self.target / CHECK).exists())

    def test_shared_receipt_folder_refused(self):
        (self.home / '.jpao').mkdir(mode=0o755)
        plan = self.run_cli('init')
        self.run_cli('init', '--approve', plan['approval'], code=2)
        self.assertFalse(list(self.target.iterdir()))
