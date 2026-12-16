"""CLI used by both the offline bundle and the source launcher."""
import argparse
import fcntl
import json
import os
import signal
import sys
from pathlib import Path

from check import DIR_FLAGS, NAMES, RULES, Refusal, inventory, timeout
from project import local
from transaction import outside, recovery

COMMANDS = ('discover', 'recommend', 'init', 'check', 'status', 'doctor', 'reassess', 'promote',
            'upgrade', 'resume', 'rollback', 'host', 'host-rollback')


def arguments():
    p = argparse.ArgumentParser(prog='jpao', description='Preview first. Only an exact approval applies changes.',
                                allow_abbrev=False)
    p.add_argument('command', choices=COMMANDS)
    p.add_argument('target', type=Path, nargs='?', default=Path.cwd())
    p.add_argument('--description', default='', help='Project purpose, never credentials')
    p.add_argument('--fact', choices=RULES.keys(), action='append', default=[])
    p.add_argument('--tier', type=str.lower, choices=[n.lower() for n in NAMES])
    p.add_argument('--show-files', action='store_true', help='Include generated file contents in the preview')
    p.add_argument('--stack', default='auto', help='Assert a detected stack, or use auto for discovery')
    p.add_argument('--github', action='store_true', help='Include a local GitHub Actions workflow')
    p.add_argument('--repo', help='Explicit GitHub owner/repository for host operations only')
    p.add_argument('--receipt', help='Private path outside target for undo and recovery')
    p.add_argument('--environment', default='production')
    p.add_argument('--proof', help='External owner attestation for status or host')
    p.add_argument('--supplier', help='Owner-signed approval for GitHub API contact')
    p.add_argument('--proof-sha256')
    p.add_argument('--authorization', help='Owner-signed plan authorization (detached .sig alongside)')
    p.add_argument('--scan', help='Independently signed scan report for this candidate')
    p.add_argument('--release-authorization', help='Separate signed release decision for status')
    p.add_argument('--json', action='store_true')
    opts = p.add_mutually_exclusive_group()
    opts.add_argument('--approve', metavar='ID')
    opts.add_argument('--dry-run', action='store_true')
    args = p.parse_args()
    if args.approve and args.command not in ('init', 'upgrade', 'promote', 'resume', 'rollback', 'host', 'host-rollback'):
        p.error('This command is read-only')
    if args.command in ('check','status','doctor') and (args.github or args.description or args.fact or args.tier):
        p.error('Use reassess for hypothetical facts. Status reads only the installed record.')
    if args.repo and not args.command.startswith('host'):
        p.error('Only host operations accept --repo')
    return args


def run(args):
    target = Path(os.path.abspath(args.target))
    if target != args.target.resolve() or not target.is_dir():
        raise Refusal('Choose an existing directory without symlink components')
    root = os.open(target, DIR_FLAGS)
    try:
        if args.approve:
            try:
                fcntl.flock(root, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError as exc:
                raise Refusal('Another operation holds the target lock') from exc
        st = os.fstat(root)
        identity = f'{st.st_dev}:{st.st_ino}'
        if args.command in ('resume', 'rollback'):
            # Undo only touches the receipt's captured paths. It must work even after
            # a target has grown larger than the normal discovery budget.
            return recovery(root, target, outside(args.receipt, target), args.command, args.approve,
                            identity, args.authorization, args.proof)
        inv = inventory(root)
        if args.command.startswith('host'):
            from host import manage
            return manage(args, root, target, identity, inv)
        return local(args, root, target, identity, inv)
    finally:
        os.close(root)


def display(report, structured):
    if structured:
        print(json.dumps(report, indent=2, sort_keys=True))
        return
    for key in ('target', 'recommended', 'selected', 'current', 'confidence', 'installation', 'release',
                'authority', 'host', 'reasons', 'questions', 'errors', 'limits', 'sensitive', 'conflicts',
                'declared', 'components', 'stackHint', 'obligations', 'deferred', 'checks', 'preview', 'kept', 'changes', 'completed', 'controls', 'rollback',
                'policy', 'bundle', 'version', 'revision', 'snapshot', 'receipt', 'environment', 'candidate',
                'repo', 'branch', 'producer', 'proofDigest', 'settings', 'state', 'applied', 'next', 'approval', 'releasePlan', 'audit', 'requiresClearance'):
        value = report.get(key)
        if value is None or value == []:
            continue
        print(key.capitalize())
        for entry in value if isinstance(value, list) else [value]:
            print('  ' + json.dumps(entry, sort_keys=True))


if __name__ == '__main__':
    args = arguments()
    signal.signal(signal.SIGALRM, timeout)
    signal.alarm(45)
    try:
        result = run(args)
        display(result, args.json)
        if (args.command == 'check' or result.get('applied')) and result.get('errors'):
            sys.exit(1)
    except (Refusal, OSError, ValueError, KeyError, TypeError, AttributeError, RecursionError) as exc:
        message = str(exc) if isinstance(exc, Refusal) else 'Invalid configuration, unsafe path or inaccessible input.'
        display({'errors': [message], 'release': 'blocked',
                 'next': 'Inspect any private receipt before retrying. Preview resume for interrupted local writes.'}, args.json)
        sys.exit(2)
