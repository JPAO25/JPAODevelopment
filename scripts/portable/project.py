"""One plan for manual, agent and offline invocation."""
import json
import re
from pathlib import Path

from authority import authorize, signed
from check import (
    IDS,
    MAX_BYTES,
    MAX_FILE,
    MAX_FILES,
    NAMES,
    POLICY,
    RISK_HEADER,
    Refusal,
    assess,
    digest,
    encode,
    facts,
    read,
    validate,
)
from policy import catalog, status
from transaction import RECORD, WORKFLOW, apply, bind, changes, outside, receipt_path

BASE = '.playbook/base/'
ASSESSMENT = '.playbook/assessment.json'
CHECK = '.playbook/check.py'


def resource(name):
    if hasattr(__loader__, 'archive'):
        return __loader__.get_data(__loader__.archive + '/' + name)
    if name == 'VERSION':
        return (Path(__file__).resolve().parents[2] / 'skills/project-playbook/VERSION').read_bytes()
    return Path(__file__).with_name(name).read_bytes()


VERSION = resource('VERSION').decode().strip()
BUNDLE = digest(encode({name: digest(resource(name)) for name in
                        ['VERSION', 'check.py', 'project.py', 'policy.py', 'transaction.py', 'authority.py',
                         '__main__.py', 'host.py', 'workflow.yml']}))


def templates(level, github, declared):
    files = {}

    def add(path, data, mode='seed'):
        if path in files:
            raise Refusal('Multiple providers for one path')
        files[path] = (data if isinstance(data, bytes) else data.encode(), mode)

    add(CHECK, resource('check.py'), 'sync')
    add(ASSESSMENT, encode({'policy': POLICY, 'declared': declared}), 'sync')
    add('.playbook/controls.md', catalog(level), 'sync')
    add('AGENTS.md', """# Working here

Read .playbook.json and .playbook/controls.md. Keep project-specific choices here.
Run python3 -I .playbook/check.py and the project's reviewed tests before proposing a change.
Use a branch and a draft PR. Let the owner merge, approve hard-to-reverse decisions and release.
Never infer authority from a profile. Ask before security changes, deletions or production work.
Record evidence, report missing checks and reassess when capabilities change.

## This project
""")
    add('SECURITY.md', '# Security\n\nReport suspected exposures privately to the owner. Never post credentials.\n')
    if github:
        add(WORKFLOW, resource('workflow.yml'), 'sync')
        add('.github/pull_request_template.md',
            '## Goal and risk\n\n## Checks and evidence\n\n## Owner decisions and rollback\n')
    if level >= 1:
        add('.playbook/requirements.md', '# Acceptance\n\n| Requirement | Criterion | Test | Evidence |\n|---|---|---|---|\n')
        add('.playbook/risk.md', RISK_HEADER)
        add('.playbook/operations.md', '# Operations\n\n## Verification before release\n\n## Rollback\n\n## Health and escalation\n')
    if level == 2:
        add('.playbook/ownership.md', '# Accountability\n\n| Path | Responsible | Accountable | Consulted | Informed |\n|---|---|---|---|---|\n')
        add('.playbook/reviews.md', '# Independent evidence\n\n## Threats\n\n## Recovery drills\n\n## Review per merge\n\n## Cost and budgets\n')
    return files


def parse_record(root):
    raw = read(root, RECORD)
    if raw is None:
        return {}
    record = json.loads(raw)
    if record.get('values', {}).get('PORTABLE') != '1':
        raise Refusal('Legacy or unknown record preserved. Use the original adapter drift workflow for upgrades.')
    if (record['profile'] not in IDS or record['adapters']['stack'] != 'universal'
            or record['adapters']['ci'] not in ('local', 'github-actions')
            or record.get('pending') or not re.fullmatch(r'\d+\.\d+\.\d+', record['playbook'])):
        raise Refusal('Resolve the unsupported or pending project record before applying changes')
    if tuple(map(int, record['playbook'].split('.'))) > tuple(map(int, VERSION.split('.'))):
        raise Refusal('Refusing version downgrade')
    return record


def plan_files(root, record, level, github, declared):
    manifest = dict(record)
    manifest.update(playbook=VERSION, profile=IDS[level], values={**record.get('values', {}), 'PORTABLE': '1'},
                    adapters=dict(stack='universal', ci='github-actions' if github else 'local', ai='generic'))
    manifest.setdefault('exceptions', [])
    owned = dict(record.get('files', {}))
    files, kept, conflicts = {}, [], []
    for path, (content, mode) in templates(level, github, declared).items():
        actual = read(root, path)
        prior = owned.get(path)
        if mode == 'seed' and (prior or actual is not None):
            kept.append(path)
            continue
        if mode == 'sync':
            base = read(root, BASE + path)
            if prior:
                if (prior['mode'] != mode or base is None or digest(base) != prior['base']
                        or actual not in (None, base, content)):
                    conflicts.append(path)
                    continue
            elif actual is not None or base is not None:
                conflicts.append(path)
                continue
            files[BASE + path] = content
        files[path] = content
        owned[path] = dict(mode=mode, base=digest(content), src=path)
    manifest['files'] = owned
    files[RECORD] = encode(manifest)
    if any(len(data) > MAX_FILE for data in files.values()):
        raise Refusal('Generated file exceeds the per-file recovery limit')
    return files, kept, conflicts


def local(args, root, target, identity, inv):
    record = parse_record(root)
    old = IDS.index(record['profile']) if record else 0
    stored = json.loads(read(root, ASSESSMENT)) if record else {'policy': POLICY, 'declared': []}
    if stored['policy'] != POLICY:
        raise Refusal('Unsupported assessment format')
    declared = sorted(set(stored['declared']) | set(facts(args.description)) | set(args.fact))
    report = assess(inv, declared)
    if args.stack != 'auto':
        detected = {stack for component in inv['components'].values() for stack in component['stacks']}
        if detected and args.stack not in detected:
            raise Refusal('The requested stack conflicts with detected components. Review discovery first.')
        report['stackHint'] = args.stack
    suggested = NAMES.index(report['recommended'])
    chosen = max(old, suggested)
    if args.tier:
        requested = [s.lower() for s in NAMES].index(args.tier)
        if requested < chosen:
            raise Refusal('Cannot reduce the current profile or risk minimum')
        chosen = requested
    github = args.github or record.get('adapters', {}).get('ci') == 'github-actions'
    files, kept, conflicts = plan_files(root, record, chosen, github, declared)
    report.update(action=args.command, target=str(target), identity=identity, bundle=BUNDLE, version=VERSION,
                  ci='github-actions' if github else 'local',
                  policy=POLICY, selected=NAMES[chosen], current=NAMES[old] if record else None,
                  authority='T1 local files only', host='No external writes. Host settings require separate T3 approval.',
                  receipt=str(receipt_path(args.receipt, target, identity)),
                  changes=changes(root, files), kept=kept, conflicts=conflicts,
                  checks=['python3 -I .playbook/check.py', 'Run existing project checks separately in isolation'],
                  rollback='Restore host rules first. Preview rollback with this private receipt, then approve unchanged paths.',
                  next='Review the plan, then repeat with --approve ID to install. Managed mode also needs --authorization FILE.')
    additions = [c['path'] for c in report['changes'] if c['before'] is None]
    parents = {str(parent) for path in additions for parent in Path(path).parents if str(parent) != '.'}
    growth = sum(len(files[c['path']]) - len(read(root, c['path']) or b'') for c in report['changes'])
    if inv['entries'] + len(additions) + len(parents) > MAX_FILES or inv['bytesRead'] + growth > MAX_BYTES:
        raise Refusal('Planned installation would exceed discovery limits. Narrow the target.')
    if args.command in ('check', 'doctor', 'status'):
        errors = validate(record, root, inv) if record else ['Initialize first']
        if conflicts or report['changes']:
            errors.append('Review missing, changed or conflicting controls with an upgrade preview')
        proof = None
        if args.proof:
            path = outside(args.proof, target)
            proof = signed(path, 'evidence', args.proof_sha256)
        scan = signed(outside(args.scan, target), 'scan') if args.scan else None
        report.update(status(report, record, errors, proof, args.environment, scan))
        if args.release_authorization:
            if not report['releasePlan']:
                raise Refusal('Complete outstanding verification before authorizing release')
            decision = authorize(outside(args.release_authorization, target), report['releasePlan'], 'release')
            row = next(r for r in report['controls'] if r['id'] == 'owner-release')
            row.update(state='verified', evidence=decision)
            report.update(release='authorized')
        report['audit'] = dict(operation=report['candidate'], action=args.command, version=VERSION,
                               policy=POLICY, targetHash=digest(encode([str(target), identity, None])),
                               outcome=report['release'], count=len(report['controls']),
                               outstanding=sum(r['state'] not in ('verified', 'inapplicable') for r in report['controls']))
        report['next'] = {'verified': 'Review releasePlan and sign the separate release decision.',
                          'authorized': 'Authorization verified. No deployment performed.'}.get(
                              report['release'], 'Resolve failed or unverified controls before release.')
        return report
    proposed = status(report, record, ['Awaiting verification'], None, args.environment)
    report['deferred'] = [row['scope'] + '/' + row['id'] for row in proposed['controls']
                          if row['state'] == 'deferred']
    report['obligations'] = [row['scope'] + '/' + row['id'] for row in proposed['controls']
                             if row['state'] != 'deferred']
    if args.command == 'promote' and chosen <= old:
        raise Refusal('Specify a higher profile with --tier')
    if args.command in ('promote', 'upgrade') and not record:
        raise Refusal('Initialize this project first')
    if args.command not in ('init', 'promote', 'upgrade'):
        report['next'] = 'Read-only assessment. Use init or promote to preview installation.'
        return report
    bind(report)
    if not args.approve:
        if args.show_files:
            report['preview'] = {change['path']: files[change['path']].decode()
                                 for change in report['changes'] if not change['path'].startswith(BASE)
                                 and change['path'] != RECORD}
        return report
    if args.approve != report['approval'] or conflicts or inv['sensitive'] or inv['limits']:
        raise Refusal('Plan changed, conflict, incomplete scan or possible secret. Review a new preview.')
    if not report['changes']:
        return report
    if args.command == 'init' and record:
        raise Refusal('Already initialized. Preview promote or upgrade instead.')
    from check import inventory
    apply(root, report, files, receipt_path(args.receipt, target, identity, create=True), args.authorization,
          lambda: validate(parse_record(root), root, inventory(root)))
    errors = report['errors']
    report.update(applied=True, installation='incomplete' if errors else 'complete', errors=errors,
                  release='blocked', next=f"Run status. Review the diff. To undo: jpao rollback {target} --receipt {report['receipt']}")
    return report
